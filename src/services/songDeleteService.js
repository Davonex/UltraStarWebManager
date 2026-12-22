// @ts-check
/**
 * Suppression d'une chanson (niveau admin) : soit son seul `.txt`, soit tout son dossier.
 *
 * Rien n'est effacé sans copie : le `.txt` est sauvegardé (`fileWriter.js`), le dossier est
 * déplacé dans `BACKUP_DIR/deleted/`. Pour restaurer, il suffit de l'en ressortir.
 *
 * @module services/songDeleteService
 */
import { createHash, randomUUID } from 'node:crypto';
import { cp, mkdir, readdir, rm, stat } from 'node:fs/promises';
import path from 'node:path';
import { resolveInside } from '../utils/safePath.js';
import { deleteFileWithBackup, fileTimestamp, renameWithRetry } from './fileWriter.js';
import { SongEditError } from './songEditService.js';

/** Sous-dossier des dossiers supprimés, dans le dossier de sauvegardes. */
const DELETED_DIR = 'deleted';

/** @typedef {import('./catalogService.js').Song} Song */
/** @typedef {'song' | 'folder'} DeleteScope  Le `.txt` seul, ou tout le dossier. */
/** @typedef {{ name: string, size: number, modifiedAt: number }} FolderFile */

/**
 * @typedef {object} DeletePlan Simulation : ce qui serait supprimé.
 * @property {string} folder
 * @property {string} txtFile
 * @property {{ name: string, size: number }[]} files  Tous les fichiers du dossier.
 * @property {{ txtFile: string, artist: string | null, title: string | null }[]} otherSongs
 *   Autres chansons du même dossier (duo, version instrumentale…).
 * @property {'LIBRARY_ROOT' | 'NESTED_SONGS' | null} folderBlocked
 *   Raison pour laquelle le dossier entier ne peut pas être supprimé.
 * @property {string} expected  Empreinte du dossier, à renvoyer pour appliquer.
 */

/**
 * Fichiers d'un dossier, sous-dossiers compris (noms relatifs, séparateur « / »).
 * @param {string} dir
 * @returns {Promise<FolderFile[]>}
 */
async function listFiles(dir) {
  const entries = await readdir(dir, { withFileTypes: true, recursive: true });
  const files = await Promise.all(
    entries
      .filter((entry) => !entry.isDirectory())
      .map(async (entry) => {
        const file = path.join(entry.parentPath, entry.name);
        const info = await stat(file);
        const name = path.relative(dir, file).split(path.sep).join('/');
        return { name, size: info.size, modifiedAt: info.mtimeMs };
      }),
  );
  return files.sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * Empreinte du contenu d'un dossier (détecte tout changement depuis la simulation).
 * @param {FolderFile[]} files
 */
function fingerprint(files) {
  const lines = files.map((f) => `${f.name}|${f.size}|${f.modifiedAt}`);
  return createHash('sha1').update(lines.join('\n')).digest('hex').slice(0, 16);
}

/**
 * @param {object} deps
 * @param {import('./catalogService.js').Catalog} deps.catalog
 * @param {string} deps.backupDir
 * @param {Pick<Console, 'info' | 'warn'>} [deps.logger]
 * @param {typeof renameWithRetry} [deps.move]  Remplaçable dans les tests.
 */
export function createSongDeleter({
  catalog,
  backupDir,
  logger = console,
  move = renameWithRetry,
}) {
  /**
   * @param {Song} song
   * @returns {DeletePlan['folderBlocked']}
   */
  function folderBlock(song) {
    if (!song.folder) return 'LIBRARY_ROOT';
    const prefix = `${song.folder}/`;
    return catalog.getSongs().some((s) => s.folder.startsWith(prefix)) ? 'NESTED_SONGS' : null;
  }

  /** @param {string} id */
  async function load(id) {
    const song = catalog.getSong(id);
    const dir = song ? catalog.resolveSongFolder(song) : null;
    if (!song || !dir) throw new SongEditError('SONG_NOT_FOUND', 'Song not found', 404);
    const folderBlocked = folderBlock(song);
    const all = await listFiles(dir).catch((error) => {
      if (error.code === 'ENOENT') {
        throw new SongEditError('FOLDER_CHANGED', 'The folder changed or is missing', 409);
      }
      throw error;
    });
    // Dossier non supprimable (racine de la bibliothèque…) : seul le .txt est concerné.
    const files = folderBlocked ? all.filter((f) => f.name === song.txtFile) : all;
    return { song, dir, files, folderBlocked, expected: fingerprint(files) };
  }

  /**
   * Déplace un dossier vers un autre disque : il est d'abord écarté sous un nom caché (échoue
   * sans rien changer s'il est verrouillé), copié, puis effacé une fois la copie complète.
   * @param {string} dir
   * @param {string} target
   */
  async function moveAcrossDisks(dir, target) {
    const aside = path.join(path.dirname(dir), `.usm-delete-${randomUUID().slice(0, 8)}`);
    await move(dir, aside);
    try {
      await cp(aside, target, {
        recursive: true,
        errorOnExist: true,
        force: false,
        preserveTimestamps: true,
      });
      const sizes = async (/** @type {string} */ d) =>
        (await listFiles(d)).map((f) => `${f.name}|${f.size}`).join('\n');
      if ((await sizes(aside)) !== (await sizes(target))) throw new Error('Incomplete backup copy');
    } catch (error) {
      await move(aside, dir); // le dossier reprend sa place
      await rm(target, { recursive: true, force: true }).catch(() => {});
      throw error;
    }
    // Copie complète : un reste impossible à effacer est caché, donc ignoré par le catalogue.
    await rm(aside, { recursive: true, force: true, maxRetries: 5 }).catch((error) => {
      logger.warn(`Cannot remove ${aside} (already backed up): ${error}`);
    });
  }

  /**
   * Déplace le dossier dans `BACKUP_DIR/deleted/<dossier>.<horodatage>`.
   * @param {Song} song
   * @param {string} dir
   * @returns {Promise<string>} Sauvegarde, relative au dossier de sauvegardes.
   */
  async function deleteFolder(song, dir) {
    const relative = path.join(DELETED_DIR, `${song.folder}.${fileTimestamp(new Date())}`);
    const target = resolveInside(backupDir, relative);
    if (!target) throw new Error(`Backup path outside of the backup folder: ${relative}`);
    await mkdir(path.dirname(target), { recursive: true });
    try {
      await move(dir, target);
    } catch (error) {
      if (/** @type {NodeJS.ErrnoException} */ (error).code !== 'EXDEV') throw error;
      await moveAcrossDisks(dir, target);
    }
    catalog.removeFolder(song.folder);
    return relative.split(path.sep).join('/');
  }

  /**
   * Sauvegarde puis efface le `.txt` seul ; les autres fichiers du dossier restent.
   * @param {Song} song
   * @param {string} dir
   * @returns {Promise<string>}
   */
  async function deleteTxt(song, dir) {
    const backup = await deleteFileWithBackup({
      file: path.join(dir, song.txtFile),
      relativePath: path.join(song.folder, song.txtFile),
      backupDir,
    });
    // Fichier déjà effacé : un échec de relecture ne doit pas faire croire à un échec.
    await catalog.replaceFolder(song.folder, song.folder).catch((error) => {
      logger.warn(`Cannot rescan ${song.folder} after delete: ${error}`);
    });
    return backup;
  }

  return {
    /**
     * Simulation : rien n'est supprimé.
     * @param {string} id
     * @returns {Promise<DeletePlan>}
     */
    async preview(id) {
      const { song, files, folderBlocked, expected } = await load(id);
      return {
        folder: song.folder,
        txtFile: song.txtFile,
        files: files.map(({ name, size }) => ({ name, size })),
        otherSongs: catalog
          .getSongs()
          .filter((s) => s.folder === song.folder && s.id !== song.id)
          .map(({ txtFile, artist, title }) => ({ txtFile, artist, title })),
        folderBlocked,
        expected,
      };
    },

    /**
     * Supprime la chanson, si le dossier n'a pas changé depuis la simulation.
     * @param {string} id
     * @param {{ scope: DeleteScope, expected: string }} request
     * @returns {Promise<{ backup: string }>}
     * @throws {SongEditError} SONG_NOT_FOUND, FOLDER_CHANGED, FOLDER_DELETE_REFUSED
     */
    async apply(id, { scope, expected }) {
      const loaded = await load(id);
      const { song, dir } = loaded;
      if (scope === 'folder' && loaded.folderBlocked) {
        throw new SongEditError(
          'FOLDER_DELETE_REFUSED',
          `Cannot delete this folder: ${loaded.folderBlocked}`,
          409,
        );
      }
      if (loaded.expected !== expected) {
        throw new SongEditError('FOLDER_CHANGED', 'The folder changed since the simulation', 409);
      }
      const backup =
        scope === 'folder' ? await deleteFolder(song, dir) : await deleteTxt(song, dir);
      logger.info(`Deleted ${scope} ${song.folder}/${song.txtFile} (backup: ${backup})`);
      return { backup };
    },
  };
}

/** @typedef {ReturnType<typeof createSongDeleter>} SongDeleter */
