// @ts-check
/**
 * Playlists UltraStar (.upl) du dossier PLAYLIST_DIR, reliées aux chansons du catalogue.
 * Écriture (ajout / retrait d'une chanson) : sauvegarde datée dans BACKUP_DIR/_playlists, puis
 * écriture atomique ; encodage et fins de ligne conservés ; refus si le fichier a changé.
 *
 * Une ligne « Artiste : Titre » correspond à une chanson si l'artiste et le titre sont
 * identiques, sans tenir compte de la casse, des accents ni des espaces superflus. UltraStar
 * Deluxe, lui, ne tolère que la casse : une ligne retrouvée seulement grâce aux accents ou aux
 * espaces (« La Boheme » pour « La Bohème ») est signalée « écriture différente » (`misspelled`).
 * Éditeur : lecture de toutes les lignes avec leur état, réécriture complète de la playlist.
 *
 * @module services/playlistService
 */
import { createHash } from 'node:crypto';
import { readdir, readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { suggestSongs } from '../parsers/playlistRepair.js';
import { comparePlaylistCopies } from '../parsers/playlistSync.js';
import { nameError } from '../parsers/renamePlan.js';
import { encodeSongText } from '../parsers/ultrastarEdit.js';
import {
  addPlaylistEntry,
  exactEntryKey,
  findDashLines,
  findRepeatedEntries,
  formatPlaylistEntry as formatEntry,
  newPlaylistText,
  parseUltrastarPlaylist,
  removePlaylistEntry,
  renamePlaylistEntry,
  repairPlaylistLines,
  writePlaylistEntries,
} from '../parsers/ultrastarPlaylist.js';
import { decodeSongBuffer } from '../parsers/ultrastarTxt.js';
import { resolveInside } from '../utils/safePath.js';
import { looseKey } from '../utils/text.js';
import { UnencodableCharacterError } from '../utils/windows1252.js';
import { backupFile, writeFileAtomic } from './fileWriter.js';
import { SongEditError } from './songEditService.js';

const PLAYLIST_EXTENSION = '.upl';
/** Playlist « toutes les chansons » (créée / mise à jour à la demande). */
export const ALL_PLAYLIST_FILE = 'all.upl';
const ALL_PLAYLIST_NAME = 'Toutes Les Chansons';

/**
 * @typedef {object} Playlist
 * @property {string} name      Nom affiché (#Name, sinon nom du fichier sans extension).
 * @property {string} file      Nom du fichier .upl.
 * @property {number} modifiedAt  Date de modification du fichier (contrôle avant écriture).
 * @property {string[]} songIds Chansons trouvées dans le catalogue, dans l'ordre de la playlist.
 * @property {import('../parsers/ultrastarPlaylist.js').PlaylistEntry[]} missing
 *   Lignes sans chanson correspondante dans la bibliothèque.
 * @property {(import('../parsers/ultrastarPlaylist.js').PlaylistEntry & { songId: string })[]} misspelled
 *   Lignes retrouvées seulement en ignorant accents ou espaces : UltraStar Deluxe ne les
 *   trouve pas.
 */

/**
 * Clé de rapprochement d'une chanson : artiste + titre, comparaison souple.
 * @param {string | null} artist
 * @param {string | null} title
 * @returns {string}
 */
export function songMatchKey(artist, title) {
  return `${looseKey(artist ?? '')}\u0000${looseKey(title ?? '')}`;
}

/**
 * Index « artiste + titre » → identifiants (plusieurs versions possibles d'une chanson).
 * @param {readonly import('./catalogService.js').Song[]} songs
 * @returns {Map<string, string[]>}
 */
export function indexSongs(songs) {
  /** @type {Map<string, string[]>} */
  const index = new Map();
  for (const song of songs) {
    const key = songMatchKey(song.artist, song.title);
    index.set(key, [...(index.get(key) ?? []), song.id]);
  }
  return index;
}

/**
 * Écritures exactes des chansons (clé « comme UltraStar Deluxe » : casse ignorée seulement).
 * @param {readonly import('./catalogService.js').Song[]} songs
 * @returns {Set<string>}
 */
export function exactSongKeys(songs) {
  return new Set(
    songs
      .filter((s) => s.artist && s.title)
      .map((s) => exactEntryKey({ artist: s.artist ?? '', title: s.title ?? '' })),
  );
}

/**
 * Relie les lignes d'une playlist aux chansons (fonction pure).
 * @param {import('../parsers/ultrastarPlaylist.js').PlaylistEntry[]} entries
 * @param {Map<string, string[]>} index
 * @param {Set<string> | null} [exactKeys]  Écritures exactes (exactSongKeys) : sans elles,
 *   aucune ligne n'est signalée « écriture différente ».
 * @returns {Pick<Playlist, 'songIds' | 'missing' | 'misspelled'>}
 */
export function matchEntries(entries, index, exactKeys = null) {
  /** @type {Set<string>} */
  const songIds = new Set();
  /** @type {Playlist['missing']} */
  const missing = [];
  /** @type {Playlist['misspelled']} */
  const misspelled = [];
  for (const entry of entries) {
    const ids = index.get(songMatchKey(entry.artist, entry.title));
    if (!ids) {
      missing.push(entry);
      continue;
    }
    for (const id of ids) songIds.add(id);
    if (exactKeys && !exactKeys.has(exactEntryKey(entry))) {
      misspelled.push({ ...entry, songId: ids[0] });
    }
  }
  return { songIds: [...songIds], missing, misspelled };
}

/**
 * @param {object} options
 * @param {string | null} options.playlistDir  Dossier des .upl (null = non configuré).
 * @param {import('./catalogService.js').Catalog} options.catalog
 * @param {string | null} [options.backupDir]  Sauvegardes avant écriture (null = écriture refusée).
 * @param {string | null} [options.usdxPlaylistDir]  Dossier playlists d'UltraStar Deluxe
 *   (ULTRASTAR_DIR/playlists), LU SEULEMENT, pour vérifier que sa copie est à jour. Ignoré
 *   s'il s'agit de PLAYLIST_DIR lui-même.
 * @param {Pick<Console, 'warn' | 'info'>} [options.logger]
 */
export function createPlaylists({
  playlistDir,
  catalog,
  backupDir = null,
  usdxPlaylistDir = null,
  logger = console,
}) {
  // Même dossier (casse ignorée, comme Windows) : rien à comparer.
  const usdxDir =
    usdxPlaylistDir &&
    playlistDir &&
    path.resolve(usdxPlaylistDir).toLowerCase() !== path.resolve(playlistDir).toLowerCase()
      ? usdxPlaylistDir
      : null;

  /**
   * Noms des fichiers .upl du dossier (vide si absent ou illisible).
   * @param {string | null} [dir]  PLAYLIST_DIR par défaut.
   * @returns {Promise<string[]>}
   */
  async function listFiles(dir = playlistDir) {
    if (!dir) return [];
    try {
      const entries = await readdir(dir, { withFileTypes: true });
      return entries
        .filter((e) => e.isFile() && path.extname(e.name).toLowerCase() === PLAYLIST_EXTENSION)
        .map((e) => e.name);
    } catch (error) {
      logger.warn(`Playlist folder unreadable: ${/** @type {Error} */ (error).message}`);
      return [];
    }
  }

  /** Sous-dossier des sauvegardes de playlists (séparé des dossiers de chansons). */
  const BACKUP_FOLDER = '_playlists';

  /**
   * Chemin absolu d'une playlist désignée par le navigateur : un simple nom de fichier .upl,
   * à l'intérieur de PLAYLIST_DIR (sinon null).
   * @param {string} file
   * @returns {string | null}
   */
  function resolvePlaylist(file) {
    if (!playlistDir || typeof file !== 'string' || path.basename(file) !== file) return null;
    if (path.extname(file).toLowerCase() !== PLAYLIST_EXTENSION) return null;
    return resolveInside(playlistDir, file);
  }

  /**
   * Ajoute ou retire une chanson dans une playlist.
   * @param {'add' | 'remove'} action
   * @param {string} file
   * @param {string} songId
   * @param {number} expectedModifiedAt
   * @returns {Promise<{ changed: boolean, backup: string | null }>}
   * @throws {SongEditError}
   */
  async function changeSong(action, file, songId, expectedModifiedAt) {
    const fullPath = resolvePlaylist(file);
    if (!fullPath) throw new SongEditError('PLAYLIST_NOT_FOUND', 'Playlist not found', 404);
    const song = catalog.getSong(songId);
    if (!song?.artist || !song.title) {
      throw new SongEditError('SONG_NOT_FOUND', 'Song not found (artist and title needed)', 404);
    }
    if (!backupDir) throw new SongEditError('PLAYLIST_READ_ONLY', 'No backup folder', 500);
    /** @type {Buffer} */
    let buffer;
    /** @type {number} */
    let mtimeMs;
    try {
      [buffer, { mtimeMs }] = await Promise.all([readFile(fullPath), stat(fullPath)]);
    } catch {
      throw new SongEditError('PLAYLIST_NOT_FOUND', 'Playlist not found', 404);
    }
    if (Math.abs(mtimeMs - expectedModifiedAt) > 1) {
      throw new SongEditError(
        'PLAYLIST_CHANGED',
        'The playlist changed since it was displayed',
        409,
      );
    }

    const { text, encoding } = decodeSongBuffer(buffer);
    const entry = { artist: song.artist, title: song.title };
    /** @param {{ artist: string, title: string }} a @param {{ artist: string, title: string }} b */
    const same = (a, b) => songMatchKey(a.artist, a.title) === songMatchKey(b.artist, b.title);
    const result =
      action === 'add'
        ? addPlaylistEntry(text, entry, same)
        : removePlaylistEntry(text, entry, same);
    const changed = 'changed' in result ? result.changed : result.removed > 0;
    if (!changed) return { changed: false, backup: null };

    let data;
    try {
      data = encodeSongText(result.text, encoding);
    } catch (error) {
      if (!(error instanceof UnencodableCharacterError)) throw error;
      throw new SongEditError(
        'UNENCODABLE_CHARACTER',
        `"${error.character}" cannot be saved in this ${encoding} file`,
        422,
        { character: error.character, encoding },
      );
    }
    const backup = await backupFile({
      file: fullPath,
      relativePath: `${BACKUP_FOLDER}/${file}`,
      backupDir,
    });
    await writeFileAtomic(fullPath, data);
    logger.info(
      `Playlist ${file}: ${action} "${entry.artist} : ${entry.title}" (backup: ${backup})`,
    );
    return { changed: true, backup };
  }

  /**
   * Lit une playlist ; null si le fichier est illisible (journalisé, ignoré).
   * @param {string} file
   * @returns {Promise<(import('../parsers/ultrastarPlaylist.js').ParsedPlaylist & { modifiedAt: number }) | null>}
   */
  async function readPlaylist(file) {
    try {
      const fullPath = path.join(/** @type {string} */ (playlistDir), file);
      const [buffer, info] = await Promise.all([readFile(fullPath), stat(fullPath)]);
      const { text } = decodeSongBuffer(buffer);
      return { ...parseUltrastarPlaylist(text), text, modifiedAt: info.mtimeMs };
    } catch (error) {
      logger.warn(`Playlist skipped (${file}): ${/** @type {Error} */ (error).message}`);
      return null;
    }
  }

  /**
   * Empreinte et date des playlists d'un dossier (fichiers illisibles ignorés).
   * @param {string} dir
   * @returns {Promise<import('../parsers/playlistSync.js').PlaylistCopyInfo[]>}
   */
  async function fingerprints(dir) {
    const result = [];
    for (const file of await listFiles(dir)) {
      try {
        const fullPath = path.join(dir, file);
        const [buffer, info] = await Promise.all([readFile(fullPath), stat(fullPath)]);
        const hash = createHash('sha1').update(buffer).digest('hex');
        result.push({ file, modifiedAt: info.mtimeMs, hash });
      } catch (error) {
        logger.warn(`Playlist skipped (${file}): ${/** @type {Error} */ (error).message}`);
      }
    }
    return result;
  }

  return {
    /**
     * Crée une playlist vide (en-tête UltraStar Deluxe, UTF-8, fins de ligne Windows).
     * @param {string} name  Nom affiché (#Name).
     * @param {string} [file]  Nom du fichier, « .upl » facultatif ; par défaut le nom affiché.
     *   Caractères interdits par Windows refusés.
     * @returns {Promise<Playlist>}
     * @throws {SongEditError}  INVALID_PLAYLIST_NAME, INVALID_PLAYLIST_FILE, PLAYLIST_EXISTS,
     *   PLAYLIST_NOT_CONFIGURED.
     */
    async create(name, file) {
      if (!playlistDir) {
        throw new SongEditError('PLAYLIST_NOT_CONFIGURED', 'No playlist folder', 503);
      }
      /** @param {unknown} value */
      const tidy = (value) => (typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : '');
      const cleanName = tidy(name);
      if (!cleanName || cleanName.length > 100 || cleanName.startsWith('#')) {
        throw new SongEditError('INVALID_PLAYLIST_NAME', 'Invalid playlist name', 400);
      }
      const base = tidy(file || cleanName)
        .replace(/\.upl$/i, '')
        .trim();
      const fileName = `${base}${PLAYLIST_EXTENSION}`;
      if (!base || base.length > 100 || nameError(fileName)) {
        throw new SongEditError('INVALID_PLAYLIST_FILE', 'Invalid playlist file name', 400);
      }
      const existing = (await listFiles()).map((f) => f.toLowerCase());
      const fullPath = resolvePlaylist(fileName);
      if (!fullPath || existing.includes(fileName.toLowerCase())) {
        throw new SongEditError('PLAYLIST_EXISTS', 'This playlist file already exists', 409, {
          name: fileName,
        });
      }
      await writeFileAtomic(fullPath, Buffer.from(newPlaylistText(cleanName), 'utf8'));
      logger.info(`Playlist ${fileName} created ("${cleanName}")`);
      const created = await this.get(fileName);
      if (!created) throw new SongEditError('PLAYLIST_NOT_FOUND', 'Playlist not found', 404);
      return created;
    },

    /**
     * Copies des playlists dans le dossier d'UltraStar Deluxe : écarts avec PLAYLIST_DIR
     * (contenu différent, absentes, seulement chez UltraStar). Lecture seule.
     * @returns {Promise<{ configured: boolean,
     *   items: { file: string, name: string,
     *     status: import('../parsers/playlistSync.js').PlaylistCopyStatus }[] }>}
     */
    async compareWithUsdx() {
      if (!usdxDir) return { configured: false, items: [] };
      const [sources, copies] = await Promise.all([
        fingerprints(/** @type {string} */ (playlistDir)),
        fingerprints(usdxDir),
      ]);
      const names = new Map((await this.list()).map((p) => [p.file.toLowerCase(), p.name]));
      return {
        configured: true,
        items: comparePlaylistCopies(sources, copies).map((item) => ({
          ...item,
          name: names.get(item.file.toLowerCase()) ?? path.basename(item.file, PLAYLIST_EXTENSION),
        })),
      };
    },

    /**
     * Lignes à réparer de chaque playlist (rien n'est écrit) : introuvables (chansons
     * suggérées) ou d'écriture différente (`spelling`, la chanson connue ; `duplicate` si sa
     * bonne écriture est déjà dans la playlist) ou répétées (`repeated` : nombre de fois où
     * la ligne apparaît ; on garde la première).
     * @returns {Promise<{ file: string, name: string, modifiedAt: number,
     *   missing: { artist: string, title: string, spelling: boolean, duplicate: boolean,
     *     repeated: number,
     *     suggestions: import('../parsers/playlistRepair.js').SongSuggestion[] }[] }[]>}
     */
    async planRepairs() {
      const songs = catalog.getSongs();
      const index = indexSongs(songs);
      const result = [];
      for (const { file, name, modifiedAt, missing, misspelled } of await this.list()) {
        const parsed = await readPlaylist(file);
        const present = new Set((parsed?.entries ?? []).map(exactEntryKey));
        // Lignes répétées, sauf celles déjà proposées à la correction (le choix fait pour la
        // ligne s'applique à toutes ses occurrences).
        const broken = new Set([...missing, ...misspelled].map(formatEntry));
        const repeated = findRepeatedEntries(parsed?.entries ?? []).filter(
          (entry) => !broken.has(formatEntry(entry)),
        );
        // « Artiste - Titre » : séparateur à corriger (la chanson est souvent retrouvée).
        const dashLines = findDashLines(parsed?.text ?? '');
        if (
          missing.length === 0 &&
          misspelled.length === 0 &&
          repeated.length === 0 &&
          dashLines.length === 0
        ) {
          continue;
        }
        result.push({
          file,
          name,
          modifiedAt,
          missing: [
            // Écriture différente : la chanson est connue, il suffit de reprendre son écriture.
            ...misspelled.flatMap((entry) => {
              const song = catalog.getSong(entry.songId);
              if (!song?.artist || !song.title) return [];
              const correct = { artist: song.artist, title: song.title };
              return [
                {
                  artist: entry.artist,
                  title: entry.title,
                  spelling: true,
                  // La bonne écriture est déjà dans la playlist : retirer plutôt que remplacer.
                  duplicate: present.has(exactEntryKey(correct)),
                  repeated: 0,
                  suggestions: [
                    {
                      id: song.id,
                      ...correct,
                      score: 100,
                      modifiedAt: song.modifiedAt,
                      canFixSong: false,
                    },
                  ],
                },
              ];
            }),
            ...missing.map((entry) => ({
              ...entry,
              spelling: false,
              duplicate: false,
              repeated: 0,
              suggestions: suggestSongs(entry, songs),
            })),
            ...dashLines.map(({ artist, title, line }) => {
              const song = catalog.getSong(index.get(songMatchKey(artist, title))?.[0] ?? '');
              return {
                artist,
                title,
                line,
                spelling: false,
                duplicate: false,
                repeated: 0,
                separator: true,
                suggestions:
                  song?.artist && song.title
                    ? [
                        {
                          id: song.id,
                          artist: song.artist,
                          title: song.title,
                          score: 100,
                          modifiedAt: song.modifiedAt,
                          canFixSong: false,
                        },
                      ]
                    : suggestSongs({ artist, title }, songs),
              };
            }),
            ...repeated.map(({ artist, title, count }) => ({
              artist,
              title,
              spelling: false,
              duplicate: false,
              repeated: count,
              suggestions: [],
            })),
          ],
        });
      }
      return result;
    },

    /**
     * Corrige des lignes introuvables d'une playlist, en une seule écriture : chaque ligne
     * prend le nom actuel de la chanson choisie (`songId`), ou est retirée (`songId: null`).
     * Sauvegarde datée avant ; refus si la playlist a changé depuis la simulation.
     *
     * @param {string} file
     * @param {{ expectedModifiedAt: number,
     *   changes: { artist: string, title: string, songId: string | null,
     *     keepFirst?: boolean, line?: string }[] }} request  `keepFirst` : retire seulement
     *   les répétitions ; `line` : ligne mal formée désignée par son texte exact.
     * @returns {Promise<{ replaced: number, removed: number, backup: string | null }>}
     * @throws {SongEditError}
     */
    async repair(file, { expectedModifiedAt, changes }) {
      const fullPath = resolvePlaylist(file);
      if (!fullPath) throw new SongEditError('PLAYLIST_NOT_FOUND', 'Playlist not found', 404);
      if (!backupDir) throw new SongEditError('PLAYLIST_READ_ONLY', 'No backup folder', 500);
      /** @type {Buffer} */
      let buffer;
      /** @type {number} */
      let mtimeMs;
      try {
        [buffer, { mtimeMs }] = await Promise.all([readFile(fullPath), stat(fullPath)]);
      } catch {
        throw new SongEditError('PLAYLIST_NOT_FOUND', 'Playlist not found', 404);
      }
      if (Math.abs(mtimeMs - expectedModifiedAt) > 1) {
        throw new SongEditError(
          'PLAYLIST_CHANGED',
          'The playlist changed since it was displayed',
          409,
        );
      }

      const { text, encoding } = decodeSongBuffer(buffer);
      // Comparaison exacte de chaque ligne : corriger « La Boheme » ne touche pas la ligne
      // « La Bohème » déjà correcte.
      const lineChanges = changes.map(({ artist, title, songId, keepFirst, line }) => {
        // Ligne mal formée (« Artiste - Titre ») : désignée par son texte exact.
        const fromLine = line ? { fromLine: line } : {};
        if (keepFirst) return { from: { artist, title }, to: null, keepFirst: true };
        if (songId === null) return { from: { artist, title }, to: null, ...fromLine };
        const song = catalog.getSong(songId);
        if (!song?.artist || !song.title) {
          throw new SongEditError(
            'SONG_NOT_FOUND',
            'Song not found (artist and title needed)',
            404,
          );
        }
        return {
          from: { artist, title },
          to: { artist: song.artist, title: song.title },
          ...fromLine,
        };
      });
      const { text: next, replaced, removed } = repairPlaylistLines(text, lineChanges);
      if (next === text) return { replaced: 0, removed: 0, backup: null };

      let data;
      try {
        data = encodeSongText(next, encoding);
      } catch (error) {
        if (!(error instanceof UnencodableCharacterError)) throw error;
        throw new SongEditError(
          'UNENCODABLE_CHARACTER',
          `"${error.character}" cannot be saved in this ${encoding} file`,
          422,
          { character: error.character, encoding },
        );
      }
      const backup = await backupFile({
        file: fullPath,
        relativePath: `${BACKUP_FOLDER}/${file}`,
        backupDir,
      });
      await writeFileAtomic(fullPath, data);
      logger.info(
        `Playlist ${file}: ${replaced} line(s) fixed, ${removed} removed (backup: ${backup})`,
      );
      return { replaced, removed, backup };
    },

    /**
     * Éditeur : toutes les lignes d'une playlist, dans l'ordre, avec leur état :
     * `ok` (UltraStar Deluxe la trouve), `spelling` (chanson connue, écriture différente :
     * `expected` donne la bonne) ou `missing` (aucune chanson).
     * @param {string} file
     * @returns {Promise<{ file: string, name: string, modifiedAt: number,
     *   entries: { artist: string, title: string, status: 'ok' | 'spelling' | 'missing',
     *     songId: string | null, expected: { artist: string, title: string } | null }[] }>}
     * @throws {SongEditError} PLAYLIST_NOT_FOUND
     */
    async getEntries(file) {
      const fullPath = resolvePlaylist(file);
      const parsed = fullPath ? await readPlaylist(file) : null;
      if (!parsed) throw new SongEditError('PLAYLIST_NOT_FOUND', 'Playlist not found', 404);
      const songs = catalog.getSongs();
      const index = indexSongs(songs);
      const exactKeys = exactSongKeys(songs);
      return {
        file,
        name: parsed.name ?? path.basename(file, path.extname(file)),
        modifiedAt: parsed.modifiedAt,
        entries: parsed.entries.map((entry) => {
          const ids = index.get(songMatchKey(entry.artist, entry.title));
          const song = ids ? catalog.getSong(ids[0]) : null;
          if (!song) return { ...entry, status: 'missing', songId: null, expected: null };
          const ok = exactKeys.has(exactEntryKey(entry));
          return {
            ...entry,
            status: ok ? 'ok' : 'spelling',
            songId: song.id,
            expected: ok ? null : { artist: song.artist ?? '', title: song.title ?? '' },
          };
        }),
      };
    },

    /**
     * Éditeur : réécrit le nom et toutes les lignes d'une playlist (ordre compris). En-tête
     * conservé, encodage et fins de ligne aussi ; sauvegarde datée avant ; refus si le fichier
     * a changé. `dryRun` : seulement le bilan des changements.
     * @param {string} file
     * @param {{ expectedModifiedAt: number, name: string,
     *   entries: import('../parsers/ultrastarPlaylist.js').PlaylistEntry[], dryRun?: boolean }} request
     * @returns {Promise<{ added: number, removed: number, moved: boolean, renamed: boolean,
     *   backup: string | null }>}
     * @throws {SongEditError}
     */
    async saveEntries(file, { expectedModifiedAt, name, entries, dryRun = false }) {
      const fullPath = resolvePlaylist(file);
      if (!fullPath) throw new SongEditError('PLAYLIST_NOT_FOUND', 'Playlist not found', 404);
      if (!backupDir) throw new SongEditError('PLAYLIST_READ_ONLY', 'No backup folder', 500);
      /** @type {Buffer} */
      let buffer;
      /** @type {number} */
      let mtimeMs;
      try {
        [buffer, { mtimeMs }] = await Promise.all([readFile(fullPath), stat(fullPath)]);
      } catch {
        throw new SongEditError('PLAYLIST_NOT_FOUND', 'Playlist not found', 404);
      }
      if (Math.abs(mtimeMs - expectedModifiedAt) > 1) {
        throw new SongEditError(
          'PLAYLIST_CHANGED',
          'The playlist changed since it was displayed',
          409,
        );
      }
      const { text, encoding } = decodeSongBuffer(buffer);
      const before = parseUltrastarPlaylist(text);
      const clean = entries.map((e) => ({ artist: e.artist.trim(), title: e.title.trim() }));

      // Bilan : lignes ajoutées / retirées (en tenant compte des doublons), ordre, nom.
      /** @param {{ artist: string, title: string }[]} list */
      const counts = (list) => {
        /** @type {Map<string, number>} */
        const map = new Map();
        for (const e of list) {
          const key = formatEntry(e);
          map.set(key, (map.get(key) ?? 0) + 1);
        }
        return map;
      };
      const oldCounts = counts(before.entries);
      const newCounts = counts(clean);
      let added = 0;
      let removed = 0;
      for (const [key, n] of newCounts) added += Math.max(0, n - (oldCounts.get(key) ?? 0));
      for (const [key, n] of oldCounts) removed += Math.max(0, n - (newCounts.get(key) ?? 0));
      const moved =
        added === 0 &&
        removed === 0 &&
        before.entries.some((e, i) => formatEntry(e) !== formatEntry(clean[i]));
      const renamed = (before.name ?? '') !== name.trim();
      const summary = { added, removed, moved, renamed, backup: null };
      if (dryRun || (added === 0 && removed === 0 && !moved && !renamed)) return summary;

      let data;
      try {
        data = encodeSongText(writePlaylistEntries(text, { name, entries: clean }), encoding);
      } catch (error) {
        if (!(error instanceof UnencodableCharacterError)) throw error;
        throw new SongEditError(
          'UNENCODABLE_CHARACTER',
          `"${error.character}" cannot be saved in this ${encoding} file`,
          422,
          { character: error.character, encoding },
        );
      }
      const backup = await backupFile({
        file: fullPath,
        relativePath: `${BACKUP_FOLDER}/${file}`,
        backupDir,
      });
      await writeFileAtomic(fullPath, data);
      logger.info(
        `Playlist ${file} edited: +${added} −${removed}${moved ? ', reordered' : ''}${renamed ? ', renamed' : ''} (backup: ${backup})`,
      );
      return { ...summary, backup };
    },

    /**
     * Crée ou met à jour la playlist de toutes les chansons (all.upl) : une ligne par chanson
     * (artiste et titre exacts, sans doublon), triées par artiste puis titre. Fichier existant :
     * même écriture que l'éditeur (en-tête et nom gardés, sauvegarde avant). Nouveau fichier :
     * en-tête UltraStar Deluxe, UTF-8, fins de ligne Windows.
     * @param {{ dryRun?: boolean }} [options]
     * @returns {Promise<{ file: string, created: boolean, added: number, removed: number,
     *   moved: boolean, renamed: boolean, backup: string | null }>}
     * @throws {SongEditError}
     */
    async syncAllPlaylist({ dryRun = false } = {}) {
      const fullPath = resolvePlaylist(ALL_PLAYLIST_FILE);
      if (!fullPath) throw new SongEditError('PLAYLIST_NOT_CONFIGURED', 'No playlist folder', 503);
      if (!backupDir) throw new SongEditError('PLAYLIST_READ_ONLY', 'No backup folder', 500);
      const collator = new Intl.Collator('fr', { sensitivity: 'base', numeric: true });
      /** @type {Map<string, { artist: string, title: string }>} */
      const unique = new Map();
      for (const song of catalog.getSongs()) {
        if (!song.artist || !song.title) continue;
        const entry = { artist: song.artist.trim(), title: song.title.trim() };
        const key = exactEntryKey(entry);
        if (!unique.has(key)) unique.set(key, entry);
      }
      const entries = [...unique.values()].sort(
        (a, b) => collator.compare(a.artist, b.artist) || collator.compare(a.title, b.title),
      );
      const info = await stat(fullPath).catch(() => null);
      if (info) {
        const parsed = await readPlaylist(ALL_PLAYLIST_FILE);
        const result = await this.saveEntries(ALL_PLAYLIST_FILE, {
          expectedModifiedAt: info.mtimeMs,
          name: parsed?.name ?? ALL_PLAYLIST_NAME,
          entries,
          dryRun,
        });
        return { file: ALL_PLAYLIST_FILE, created: false, ...result };
      }
      const summary = {
        file: ALL_PLAYLIST_FILE,
        created: true,
        added: entries.length,
        removed: 0,
        moved: false,
        renamed: false,
        backup: null,
      };
      if (dryRun) return summary;
      const header = [
        '######################################',
        '#Ultrastar Deluxe Playlist Format v1.0',
        `#Playlist "${ALL_PLAYLIST_NAME}" with ${entries.length} Songs.`,
        '######################################',
        `#Name: ${ALL_PLAYLIST_NAME}`,
        '#Songs:',
        '',
      ].join('\r\n');
      const text = writePlaylistEntries(header, { name: ALL_PLAYLIST_NAME, entries });
      await writeFileAtomic(fullPath, Buffer.from(text, 'utf8'));
      logger.info(`Playlist ${ALL_PLAYLIST_FILE} created: ${entries.length} song(s)`);
      return summary;
    },

    /** @returns {boolean} true si PLAYLIST_DIR est configuré. */
    isConfigured() {
      return playlistDir !== null;
    },

    /**
     * Toutes les playlists, relues à chaque appel (le dossier change hors de l'application),
     * triées par nom. Deux playlists de même nom sont distinguées par leur fichier.
     * @returns {Promise<Playlist[]>}
     */
    async list() {
      const songs = catalog.getSongs();
      const index = indexSongs(songs);
      const exactKeys = exactSongKeys(songs);
      const collator = new Intl.Collator(undefined, { sensitivity: 'base', numeric: true });
      const files = (await listFiles()).sort(collator.compare);
      /** @type {Playlist[]} */
      const playlists = [];
      /** @type {Set<string>} */
      const usedNames = new Set();
      for (const file of files) {
        const parsed = await readPlaylist(file);
        if (!parsed) continue;
        const baseName = parsed.name ?? path.basename(file, path.extname(file));
        const name = usedNames.has(looseKey(baseName)) ? `${baseName} (${file})` : baseName;
        usedNames.add(looseKey(name));
        playlists.push({
          name,
          file,
          modifiedAt: parsed.modifiedAt,
          ...matchEntries(parsed.entries, index, exactKeys),
        });
      }
      return playlists.sort((a, b) => collator.compare(a.name, b.name));
    },

    /**
     * Ajoute la chanson à la fin de la playlist (rien si elle y est déjà).
     * @param {string} file  Nom du fichier .upl.
     * @param {string} songId
     * @param {number} expectedModifiedAt  Date du .upl vue par l'utilisateur.
     */
    addSong: (file, songId, expectedModifiedAt) =>
      changeSong('add', file, songId, expectedModifiedAt),

    /**
     * Retire la chanson de la playlist (toutes ses lignes).
     * @param {string} file
     * @param {string} songId
     * @param {number} expectedModifiedAt
     */
    removeSong: (file, songId, expectedModifiedAt) =>
      changeSong('remove', file, songId, expectedModifiedAt),

    /**
     * Met à jour le nom des chansons dans toutes les playlists, après la modification de
     * l'artiste ou du titre (« Ancien artiste : Ancien titre » → nouveau nom). Chaque playlist
     * modifiée est sauvegardée avant ; une playlist impossible à écrire est signalée.
     *
     * @param {{ from: { artist: string, title: string }, to: { artist: string, title: string } }[]} renames
     * @returns {Promise<{ updated: { file: string, backup: string }[], failed: { file: string, code: string }[] }>}
     */
    async renameSongEntries(renames) {
      /** @type {{ file: string, backup: string }[]} */
      const updated = [];
      /** @type {{ file: string, code: string }[]} */
      const failed = [];
      if (!backupDir || renames.length === 0) return { updated, failed };
      /** @param {{ artist: string, title: string }} a @param {{ artist: string, title: string }} b */
      const same = (a, b) => songMatchKey(a.artist, a.title) === songMatchKey(b.artist, b.title);
      for (const file of await listFiles()) {
        const fullPath = path.join(/** @type {string} */ (playlistDir), file);
        try {
          const { text, encoding } = decodeSongBuffer(await readFile(fullPath));
          let next = text;
          let replaced = 0;
          for (const { from, to } of renames) {
            const result = renamePlaylistEntry(next, from, to, same);
            next = result.text;
            replaced += result.replaced;
          }
          if (replaced === 0) continue;
          const data = encodeSongText(next, encoding);
          const backup = await backupFile({
            file: fullPath,
            relativePath: `${BACKUP_FOLDER}/${file}`,
            backupDir,
          });
          await writeFileAtomic(fullPath, data);
          logger.info(`Playlist ${file}: ${replaced} song name(s) updated (backup: ${backup})`);
          updated.push({ file, backup });
        } catch (error) {
          const code =
            error instanceof UnencodableCharacterError
              ? 'UNENCODABLE_CHARACTER'
              : 'PLAYLIST_WRITE_FAILED';
          logger.warn(`Playlist ${file} not updated: ${/** @type {Error} */ (error).message}`);
          failed.push({ file, code });
        }
      }
      return { updated, failed };
    },

    /**
     * Une playlist relue après modification (null si introuvable).
     * @param {string} file
     * @returns {Promise<Playlist | null>}
     */
    async get(file) {
      return (await this.list()).find((p) => p.file === file) ?? null;
    },
  };
}

/** @typedef {ReturnType<typeof createPlaylists>} Playlists */
