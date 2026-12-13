// @ts-check
/**
 * Fusion des `.txt` instrumentaux (correction en masse, niveau admin) : le `.txt` normal reçoit
 * `#INSTRUMENTAL:<piste instru>`, puis le `.txt` instru est sauvegardé et effacé. Les notes
 * doivent être identiques (voir parsers/instrumentalMerge.js) ; le MP3 instru n'est jamais
 * touché.
 *
 * Ordre volontaire : l'en-tête est ajouté avant l'effacement. Si l'effacement échoue, une
 * nouvelle simulation propose « effacer seulement » : l'opération peut être rejouée.
 *
 * @module services/instrumentalMergeService
 */
import { readdir, readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { isInstrumentalTxt, planInstrumentalMerges } from '../parsers/instrumentalMerge.js';
import { decodeSongBuffer } from '../parsers/ultrastarTxt.js';
import { deleteFileWithBackup } from './fileWriter.js';
import { MTIME_TOLERANCE_MS, SongEditError } from './songEditService.js';

/** @typedef {import('./catalogService.js').Song} Song */
/** @typedef {import('../parsers/instrumentalMerge.js').MergePlan} MergePlan */
/**
 * @typedef {Omit<MergePlan, 'blocked'> & { id: string, targetId: string | null, folder: string,
 *   modifiedAt: number, targetModifiedAt: number | null,
 *   blocked?: import('../parsers/instrumentalMerge.js').MergeBlock | 'READ_ERROR' }} MergeCandidate
 */

/**
 * La chanson du catalogue semble-t-elle être une version instrumentale ? (premier tri des
 * dossiers ; la vraie détection relit les fichiers.)
 * @param {Song} song
 */
function looksInstrumental(song) {
  const edition = song.editions.find((e) => e.trim().toLowerCase() === 'instrumental') ?? '';
  return isInstrumentalTxt(song.txtFile, { TITLE: song.title ?? '', EDITION: edition });
}

/**
 * @param {object} deps
 * @param {import('./catalogService.js').Catalog} deps.catalog
 * @param {ReturnType<typeof import('./songEditService.js').createSongEditor>} deps.editor
 * @param {string} deps.backupDir
 * @param {Pick<Console, 'info' | 'warn'>} [deps.logger]
 * @param {typeof deleteFileWithBackup} [deps.deleteFile]  Remplaçable dans les tests.
 */
export function createInstrumentalMerger({
  catalog,
  editor,
  backupDir,
  logger = console,
  deleteFile = deleteFileWithBackup,
}) {
  /**
   * Relit les `.txt` connus du catalogue dans un dossier.
   * @param {Song[]} songs  Chansons du dossier.
   */
  async function readFolder(songs) {
    const folderPath = catalog.resolveSongFolder(songs[0]);
    if (!folderPath) throw new SongEditError('SONG_NOT_FOUND', 'Song not found', 404);
    const entries = await readdir(folderPath, { withFileTypes: true }).catch(() => []);
    const fileNames = entries.filter((e) => e.isFile()).map((e) => e.name);
    /** @type {import('../parsers/instrumentalMerge.js').FolderTxt[]} */
    const txts = [];
    /** @type {Song[]} */
    const unreadable = [];
    for (const song of songs) {
      try {
        const { text } = decodeSongBuffer(await readFile(path.join(folderPath, song.txtFile)));
        txts.push({ name: song.txtFile, text });
      } catch (error) {
        logger.warn(`Cannot read ${song.folder}/${song.txtFile}: ${error}`);
        unreadable.push(song);
      }
    }
    return { folderPath, fileNames, txts, unreadable };
  }

  /**
   * Candidats d'un dossier : plans rattachés aux chansons du catalogue.
   * @param {Song[]} songs
   * @returns {Promise<MergeCandidate[]>}
   */
  async function folderCandidates(songs) {
    const { fileNames, txts, unreadable } = await readFolder(songs);
    const songOf = (/** @type {string | null} */ name) =>
      songs.find((s) => s.txtFile === name) ?? null;
    /** @type {MergeCandidate[]} */
    const candidates = planInstrumentalMerges(txts, fileNames).map((plan) => {
      const instru = /** @type {Song} */ (songOf(plan.instruFile));
      const target = songOf(plan.targetFile);
      return {
        ...plan,
        id: instru.id,
        targetId: target?.id ?? null,
        folder: instru.folder,
        modifiedAt: instru.modifiedAt,
        targetModifiedAt: target?.modifiedAt ?? null,
      };
    });
    for (const song of unreadable.filter(looksInstrumental)) {
      candidates.push({
        instruFile: song.txtFile,
        targetFile: null,
        audio: null,
        addsHeader: false,
        lyricDiffs: [],
        headerDiffs: [],
        id: song.id,
        targetId: null,
        folder: song.folder,
        modifiedAt: song.modifiedAt,
        targetModifiedAt: null,
        blocked: 'READ_ERROR',
      });
    }
    return candidates;
  }

  /**
   * Vérifie que le fichier d'une chanson n'a pas changé depuis son affichage.
   * @param {string} folderPath
   * @param {Song} song
   * @param {number} expectedModifiedAt
   */
  async function checkUnchanged(folderPath, song, expectedModifiedAt) {
    const info = await stat(path.join(folderPath, song.txtFile)).catch(() => null);
    if (info && Math.abs(info.mtimeMs - expectedModifiedAt) <= MTIME_TOLERANCE_MS) return;
    throw new SongEditError(
      'SONG_CHANGED',
      'The song file changed since it was displayed: refresh and try again',
      409,
    );
  }

  /**
   * Sauvegarde puis efface le `.txt` instru. Un échec (fichier verrouillé…) devient
   * DELETE_FAILED : #INSTRUMENTAL est peut-être déjà ajouté, la fusion reste rejouable.
   * @param {string} folderPath
   * @param {Song} instru
   * @returns {Promise<string>} Sauvegarde.
   */
  async function deleteInstrumental(folderPath, instru) {
    const relativePath = `${instru.folder}/${instru.txtFile}`;
    try {
      return await deleteFile({
        file: path.join(folderPath, instru.txtFile),
        relativePath,
        backupDir,
      });
    } catch (error) {
      logger.warn(`Cannot delete ${relativePath}: ${error}`);
      throw new SongEditError('DELETE_FAILED', 'The instrumental .txt could not be deleted', 409);
    }
  }

  return {
    /**
     * Simulation : une fusion possible (ou bloquée, avec sa raison) par `.txt` instru.
     * Seuls les dossiers contenant une version instrumentale sont relus.
     * @returns {Promise<MergeCandidate[]>}
     */
    async listCandidates() {
      /** @type {Map<string, Song[]>} */
      const folders = new Map();
      for (const song of catalog.getSongs()) {
        folders.set(song.folder, [...(folders.get(song.folder) ?? []), song]);
      }
      const candidates = [];
      for (const songs of folders.values()) {
        if (songs.some(looksInstrumental)) candidates.push(...(await folderCandidates(songs)));
      }
      return candidates;
    },

    /**
     * Fusionne une paire : #INSTRUMENTAL dans la cible (si absent), puis sauvegarde et
     * effacement du `.txt` instru, puis relecture du dossier dans le catalogue.
     *
     * @param {{ id: string, expectedModifiedAt: number, targetId: string,
     *   targetExpectedModifiedAt: number }} request
     * @returns {Promise<{ backups: string[] }>}
     * @throws {SongEditError}  SONG_NOT_FOUND, SONG_CHANGED, TARGET_MISMATCH, code de blocage
     *   du plan recalculé, UNENCODABLE_CHARACTER
     */
    async merge({ id, expectedModifiedAt, targetId, targetExpectedModifiedAt }) {
      const instru = catalog.getSong(id);
      const target = catalog.getSong(targetId);
      if (!instru || !target) throw new SongEditError('SONG_NOT_FOUND', 'Song not found', 404);
      if (instru.folder !== target.folder) {
        throw new SongEditError('TARGET_MISMATCH', 'Songs are not in the same folder', 409);
      }
      const songs = catalog.getSongs().filter((s) => s.folder === instru.folder);
      const { folderPath, fileNames, txts } = await readFolder(songs);
      await checkUnchanged(folderPath, instru, expectedModifiedAt);
      await checkUnchanged(folderPath, target, targetExpectedModifiedAt);
      const plan = planInstrumentalMerges(txts, fileNames).find(
        (p) => p.instruFile === instru.txtFile,
      );
      if (plan?.blocked)
        throw new SongEditError(plan.blocked, `Cannot merge: ${plan.blocked}`, 409);
      if (!plan || plan.targetFile !== target.txtFile || !plan.audio) {
        throw new SongEditError('TARGET_MISMATCH', 'The merge target changed', 409);
      }

      const backups = [];
      if (plan.addsHeader) {
        const { backup } = await editor.setInstrumentalFile(target.id, {
          instrumental: plan.audio,
          expectedModifiedAt: targetExpectedModifiedAt,
        });
        if (backup) backups.push(backup);
      }
      backups.push(await deleteInstrumental(folderPath, instru));
      // Fichiers déjà modifiés : un échec de relecture ne doit pas faire croire à un échec.
      await catalog.replaceFolder(instru.folder, instru.folder).catch((error) => {
        logger.warn(`Cannot rescan ${instru.folder} after merge: ${error}`);
      });
      logger.info(
        `Merged ${instru.folder}/${instru.txtFile} into ${target.txtFile} (#INSTRUMENTAL: ${plan.audio})`,
      );
      return { backups };
    },
  };
}
