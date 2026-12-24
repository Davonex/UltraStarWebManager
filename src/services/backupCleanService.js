// @ts-check
/**
 * Évaluation et nettoyage du dossier de sauvegardes (niveau admin). C'est le seul module qui
 * efface des sauvegardes, et l'effacement est définitif. Garde-fous :
 * - seuls les chemins reconnus par `parseBackupPath` sont effacés, un lien n'est jamais suivi ;
 * - rien n'est fait si `BACKUP_DIR` recouvre la bibliothèque ou les playlists ;
 * - chaque élément est revérifié juste avant : inchangé depuis la simulation, et pas devenu
 *   entre-temps la seule copie restante ;
 * - un échec n'arrête pas les autres effacements.
 *
 * @module services/backupCleanService
 */
import { createHash } from 'node:crypto';
import { lstat, readdir, readFile, realpath, rmdir, stat } from 'node:fs/promises';
import path from 'node:path';
import {
  addTo,
  BACKUP_FILE_KINDS,
  isRenameJournal,
  parseBackupPath,
  selectBackups,
  versionKey,
} from '../parsers/backupFiles.js';
import { mapWithConcurrency } from '../utils/concurrency.js';
import { resolveInside } from '../utils/safePath.js';
import { LOCKED_FILE_CODES, removeWithRetry } from './fileWriter.js';
import { SongEditError } from './songEditService.js';

/** @typedef {import('../parsers/backupFiles.js').BackupRef} BackupRef */
/** @typedef {import('../parsers/backupFiles.js').BackupKind} BackupKind */
/** @typedef {import('../parsers/backupFiles.js').CleanRules} CleanRules */
/** @typedef {import('../parsers/backupFiles.js').Tally} Tally */
/** @typedef {{ path: string, size: number, modifiedAt: number, isLink: boolean }} DiskFile */
/** @typedef {'songDir' | 'playlistDir' | 'usdxPlaylistDir' | 'categoryCoversDir' | 'ultrastarDir'} ProtectedDir */

/**
 * @typedef {BackupRef & {
 *   size: number,
 *   files: number,
 *   isLastCopy: boolean,
 *   isUsedByUndo: boolean,
 *   expected: string,
 * }} BackupItem
 *   `files` : nombre de fichiers (dossier supprimé) ; `isLastCopy` : le fichier n'est plus dans la
 *   bibliothèque sous ce nom et c'est sa sauvegarde la plus récente ; `isUsedByUndo` : sert à
 *   annuler un renommage ; `expected` : empreinte à renvoyer pour effacer.
 */

/**
 * @typedef {object} BackupReport
 * @property {ProtectedDir | null} blocked  Dossier que `BACKUP_DIR` recouvre : nettoyage refusé.
 * @property {boolean} isLibraryMissing     `SONG_DIR` absent : les seules copies sont surestimées.
 * @property {number} count
 * @property {number} size
 * @property {number | null} oldest
 * @property {number | null} newest
 * @property {({ kind: BackupKind } & Tally)[]} kinds
 * @property {Tally} lastCopies
 * @property {Tally} unknown  Fichiers que l'outil n'a pas créés (jamais effacés).
 */

/** @typedef {{ path: string, expected: string, isLastCopy: boolean }} CleanRequest */

/**
 * @typedef {object} CleanResult
 * @property {string} path
 * @property {'deleted' | 'skipped' | 'error'} status
 * @property {string} [code]
 * @property {number} freed  Octets libérés.
 */

/** Lectures simultanées sur le disque. */
const DISK_CONCURRENCY = 16;

/** @param {string} code @param {string} message */
const skip = (code, message) => new SongEditError(code, message, 409);

/** @param {unknown} error */
const codeOf = (error) => /** @type {NodeJS.ErrnoException} */ (error).code ?? '';

/** @param {string} file */
const isDirectory = (file) =>
  stat(file).then(
    (info) => info.isDirectory(),
    () => false,
  );

/**
 * Empreinte du contenu d'une sauvegarde (détecte tout changement depuis la simulation).
 * @param {DiskFile[]} files
 */
function fingerprint(files) {
  const lines = files.map((f) => `${f.path}|${f.size}|${f.modifiedAt}`).sort();
  return createHash('sha1').update(lines.join('\n')).digest('hex').slice(0, 16);
}

/**
 * @param {object} options
 * @param {string} options.backupDir
 * @param {string | null} options.songDir
 * @param {string | null} options.playlistDir
 * @param {string | null} [options.usdxPlaylistDir]
 * @param {string | null} [options.categoryCoversDir]
 * @param {string | null} [options.ultrastarDir]
 * @param {Pick<Console, 'info' | 'warn'>} [options.logger]
 * @param {() => Date} [options.now]
 * @param {(file: string) => Promise<void>} [options.removeFile]  Remplaçable dans les tests.
 */
export function createBackupCleaner({
  backupDir,
  songDir,
  playlistDir,
  usdxPlaylistDir = null,
  categoryCoversDir = null,
  ultrastarDir = null,
  logger = console,
  now = () => new Date(),
  removeFile = removeWithRetry,
}) {
  /** Chemin réel (liens résolus), ou chemin absolu si le dossier n'existe pas. */
  const realDir = (/** @type {string} */ dir) => realpath(dir).catch(() => path.resolve(dir));

  /**
   * Dossier protégé que `BACKUP_DIR` recouvre. Des sauvegardes rangées dans le dossier
   * d'UltraStar sont acceptées, pas dans un dossier de chansons, de playlists ou de pochettes.
   * @param {string} root
   * @returns {Promise<ProtectedDir | null>}
   */
  async function findOverlap(root) {
    /** @type {[ProtectedDir, string | null, boolean][]} */
    const folders = [
      ['songDir', songDir, true],
      ['playlistDir', playlistDir, true],
      ['usdxPlaylistDir', usdxPlaylistDir, true],
      ['categoryCoversDir', categoryCoversDir, true],
      ['ultrastarDir', ultrastarDir, false],
    ];
    for (const [name, folder, isRefusedInside] of folders) {
      if (!folder) continue;
      const dir = await realDir(folder);
      if (resolveInside(root, dir) || (isRefusedInside && resolveInside(dir, root))) return name;
    }
    return null;
  }

  /** Dossier de sauvegardes, ou erreur s'il est mal placé. */
  async function safeRoot() {
    const root = await realDir(backupDir);
    const overlap = await findOverlap(root);
    if (overlap) {
      throw new SongEditError('BACKUP_DIR_UNSAFE', `BACKUP_DIR overlaps ${overlap}`, 409);
    }
    return root;
  }

  /**
   * Fichiers d'un dossier, sous-dossiers compris, sans suivre les liens.
   * @param {string} root
   * @param {string} [relative]  Dossier à parcourir, relatif à `root` (« / »).
   * @returns {Promise<DiskFile[]>}
   */
  async function listFiles(root, relative = '') {
    const entries = await readdir(path.join(root, relative), { withFileTypes: true }).catch(
      (error) => {
        if (codeOf(error) !== 'ENOENT') logger.warn(`Cannot read backups/${relative}: ${error}`);
        return [];
      },
    );
    const files = await mapWithConcurrency(entries, DISK_CONCURRENCY, async (entry) => {
      const name = relative ? `${relative}/${entry.name}` : entry.name;
      if (entry.isDirectory()) return listFiles(root, name);
      const info = await lstat(path.join(root, name)).catch(() => null);
      if (!info) return []; // disparu entre-temps
      const isLink = !info.isFile();
      return [{ path: name, size: isLink ? 0 : info.size, modifiedAt: info.mtimeMs, isLink }];
    });
    return files.flat();
  }

  /**
   * L'original est-il encore à sa place ? Un doute (disque injoignable…) compte comme « non ».
   * @param {BackupRef} ref
   */
  async function hasOriginal({ kind, original }) {
    const folder = kind === 'playlists' ? playlistDir : songDir;
    const file = folder ? resolveInside(folder, original) : null;
    const info = file ? await stat(file).catch(() => null) : null;
    return kind === 'deleted' ? Boolean(info?.isDirectory()) : Boolean(info?.isFile());
  }

  /**
   * Sauvegardes que les journaux de renommage non annulés utiliseraient.
   * @param {string} root
   * @param {DiskFile[]} files
   */
  async function findUndoBackups(root, files) {
    /** @type {Set<string>} */
    const used = new Set();
    const journals = files.filter((f) => !f.isLink && isRenameJournal(f.path));
    await mapWithConcurrency(journals, DISK_CONCURRENCY, async (file) => {
      try {
        const journal = JSON.parse(await readFile(path.join(root, file.path), 'utf8'));
        if (!journal.undoneAt) for (const txt of journal.txts) used.add(txt.backup);
      } catch (error) {
        logger.warn(`Unreadable rename journal ${file.path} (${error})`);
      }
    });
    return used;
  }

  /**
   * Répartit les fichiers : sauvegardes reconnues (dossiers supprimés regroupés) et inconnus.
   * @param {DiskFile[]} files
   */
  function classify(files) {
    /** @type {Map<string, { ref: BackupRef, files: DiskFile[] }>} */
    const groups = new Map();
    /** @type {DiskFile[]} */
    const unknown = [];
    for (const file of files) {
      const ref = parseBackupPath(file.path);
      const isRecognized = ref && (ref.kind === 'deleted' ? ref.path !== file.path : !file.isLink);
      if (isRecognized) {
        const group = groups.get(ref.path) ?? { ref, files: [] };
        group.files.push(file);
        groups.set(ref.path, group);
      } else if (file.isLink || !isRenameJournal(file.path)) {
        unknown.push(file);
      }
    }
    // Un lien dans un dossier supprimé : l'outil n'en crée pas, on ne touche pas au dossier.
    for (const [key, group] of groups) {
      if (!group.files.some((f) => f.isLink)) continue;
      unknown.push(...group.files);
      groups.delete(key);
    }
    return { groups: [...groups.values()], unknown };
  }

  /** @param {string} root */
  async function scan(root) {
    const files = await listFiles(root);
    const { groups, unknown } = classify(files);
    const usedByUndo = await findUndoBackups(root, files);
    /** Version la plus récente de chaque fichier. @type {Map<string, BackupRef>} */
    const newest = new Map();
    for (const { ref } of groups) {
      const key = versionKey(ref);
      if (ref.date > (newest.get(key)?.date ?? Number.NEGATIVE_INFINITY)) newest.set(key, ref);
    }
    const lastCopies = new Set();
    await mapWithConcurrency([...newest.values()], DISK_CONCURRENCY, async (ref) => {
      if (!(await hasOriginal(ref))) lastCopies.add(ref.path);
    });
    /** @type {BackupItem[]} */
    const items = groups.map(({ ref, files: content }) => ({
      ...ref,
      size: content.reduce((sum, f) => sum + f.size, 0),
      files: content.length,
      isLastCopy: lastCopies.has(ref.path),
      isUsedByUndo: usedByUndo.has(ref.path),
      expected: fingerprint(content),
    }));
    return { items, unknown };
  }

  /**
   * Seule copie restante au moment d'effacer : original absent, aucune version plus récente.
   * @param {string} root
   * @param {BackupRef} ref
   */
  async function isLastCopyNow(root, ref) {
    if (await hasOriginal(ref)) return false;
    const parent = path.posix.dirname(ref.path);
    const names = await readdir(path.join(root, parent));
    return !names.some((name) => {
      const other = parseBackupPath(parent === '.' ? name : `${parent}/${name}`);
      return other && versionKey(other) === versionKey(ref) && other.date > ref.date;
    });
  }

  /**
   * Reconnaît l'élément demandé et vérifie qu'aucun lien n'est sur son chemin.
   * @param {string} root
   * @param {string} relative
   * @returns {Promise<BackupRef>}
   */
  async function resolveItem(root, relative) {
    const refused = skip('BACKUP_REFUSED', `Not a backup: ${relative}`);
    const target = resolveInside(root, relative);
    const ref = parseBackupPath(relative);
    const canonical = target ? path.relative(root, target).split(path.sep).join('/') : null;
    if (!ref || ref.path !== relative || canonical !== relative) throw refused;
    const segments = relative.split('/');
    for (let i = 1; i <= segments.length; i++) {
      const info = await lstat(path.join(root, ...segments.slice(0, i))).catch((error) => {
        if (codeOf(error) === 'ENOENT') throw skip('BACKUP_NOT_FOUND', `Missing: ${relative}`);
        throw error;
      });
      const isFolder = i < segments.length || ref.kind === 'deleted';
      if (isFolder ? !info.isDirectory() : !info.isFile()) throw refused;
    }
    return ref;
  }

  /**
   * Retire un dossier et ses parents s'ils sont vides (jamais la racine des sauvegardes).
   * @param {string} root
   * @param {string} relative
   */
  async function removeEmptyFolders(root, relative) {
    for (let dir = relative; dir !== '.'; dir = path.posix.dirname(dir)) {
      try {
        await rmdir(path.join(root, dir)); // échoue si le dossier n'est pas vide
      } catch {
        return;
      }
    }
  }

  /**
   * @param {string} root
   * @param {CleanRequest} request
   * @returns {Promise<CleanResult>}
   */
  async function removeItem(root, request) {
    let freed = 0;
    let removed = 0;
    try {
      const ref = await resolveItem(root, request.path);
      const files =
        ref.kind === 'deleted'
          ? await listFiles(root, ref.path)
          : await lstat(path.join(root, ref.path)).then((info) => [
              { path: ref.path, size: info.size, modifiedAt: info.mtimeMs, isLink: false },
            ]);
      if (files.some((f) => f.isLink)) throw skip('BACKUP_REFUSED', `Link in ${ref.path}`);
      if (fingerprint(files) !== request.expected) {
        throw skip('BACKUP_CHANGED', `Changed since the simulation: ${ref.path}`);
      }
      if (!request.isLastCopy && (await isLastCopyNow(root, ref))) {
        throw skip('BACKUP_NOW_LAST_COPY', `Now the only copy: ${ref.path}`);
      }
      for (const file of files) {
        await removeFile(path.join(root, file.path));
        freed += file.size;
        removed += 1;
      }
      // Dossiers vidés, les plus profonds d'abord
      const folders = [...new Set(files.map((f) => path.posix.dirname(f.path)))];
      for (const dir of folders.sort((a, b) => b.length - a.length)) {
        await removeEmptyFolders(root, dir);
      }
      return { path: ref.path, status: 'deleted', freed };
    } catch (error) {
      if (error instanceof SongEditError) {
        return { path: request.path, status: 'skipped', code: error.code, freed };
      }
      logger.warn(`Cannot delete backup ${request.path}: ${error}`);
      const cause = LOCKED_FILE_CODES.has(codeOf(error)) ? 'FILE_LOCKED' : 'INTERNAL_ERROR';
      const code = removed > 0 ? 'BACKUP_PARTLY_DELETED' : cause;
      return { path: request.path, status: 'error', code, freed };
    }
  }

  return {
    /**
     * Évaluation : nombre, place et répartition.
     * @returns {Promise<BackupReport>}
     */
    async report() {
      const root = await realDir(backupDir);
      const blocked = await findOverlap(root);
      const { items, unknown } = blocked ? { items: [], unknown: [] } : await scan(root);
      /** @type {BackupReport} */
      const report = {
        blocked,
        isLibraryMissing: !songDir || !(await isDirectory(songDir)),
        count: 0,
        size: 0,
        oldest: null,
        newest: null,
        kinds: BACKUP_FILE_KINDS.map((kind) => ({ kind, count: 0, size: 0 })),
        lastCopies: { count: 0, size: 0 },
        unknown: { count: 0, size: 0 },
      };
      for (const item of items) {
        addTo(report, item);
        addTo(/** @type {Tally} */ (report.kinds.find((k) => k.kind === item.kind)), item);
        if (item.isLastCopy) addTo(report.lastCopies, item);
        report.oldest = Math.min(report.oldest ?? item.date, item.date);
        report.newest = Math.max(report.newest ?? item.date, item.date);
      }
      for (const file of unknown) addTo(report.unknown, file);
      return report;
    },

    /**
     * Simulation : ce que la règle effacerait, et ce qu'elle conserve. Rien n'est effacé.
     * @param {CleanRules} rules
     * @returns {Promise<ReturnType<typeof selectBackups<BackupItem>>>}
     * @throws {SongEditError} BACKUP_DIR_UNSAFE
     */
    async preview(rules) {
      const { items } = await scan(await safeRoot());
      return selectBackups(items, rules, now().getTime());
    },

    /**
     * Efface définitivement les éléments demandés, s'ils n'ont pas changé depuis la simulation.
     * @param {CleanRequest[]} requests
     * @returns {Promise<CleanResult[]>} De la sauvegarde la plus ancienne à la plus récente.
     * @throws {SongEditError} BACKUP_DIR_UNSAFE
     */
    async apply(requests) {
      const root = await safeRoot();
      // La plus récente en dernier : tant qu'elle est là, les autres ne sont pas « seule copie ».
      const dateOf = (/** @type {CleanRequest} */ r) => parseBackupPath(r.path)?.date ?? 0;
      const ordered = [...requests].sort((a, b) => dateOf(a) - dateOf(b));
      /** @type {CleanResult[]} */
      const results = [];
      for (const request of ordered) results.push(await removeItem(root, request));
      const deleted = results.filter((r) => r.status === 'deleted').length;
      logger.info(`Backups cleaned: ${deleted} deleted, ${results.length - deleted} not deleted`);
      return results;
    },
  };
}

/** @typedef {ReturnType<typeof createBackupCleaner>} BackupCleaner */
