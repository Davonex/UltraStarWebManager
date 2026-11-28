// @ts-check
/**
 * Données d'UltraStar Deluxe (ULTRASTAR_DIR), en LECTURE SEULE :
 *   - Ultrastar.db : nombre de fois où chaque chanson a été chantée, et scores ;
 *   - Error.log    : avertissements et erreurs de la dernière session d'UltraStar Deluxe.
 *
 * UltraStar Deluxe repère une chanson par son couple artiste / titre (pas par son chemin) :
 * on la retrouve dans le catalogue avec la même clé souple que les playlists. Conséquence :
 * renommer l'artiste ou le titre d'une chanson « détache » son historique dans Ultrastar.db.
 *
 * La base est lue avec le module intégré `node:sqlite` (Node ≥ 22.13, encore expérimental :
 * Node affiche un avertissement au premier usage). Pas de dépendance npm. Sans ce module,
 * les scores sont simplement indisponibles.
 *
 * @module services/usdxService
 */
import { readFile, stat } from 'node:fs/promises';
import { findSongByPath, parseUsdxLog, songPathKey } from '../parsers/usdxLog.js';
import { songMatchKey } from './playlistService.js';

/** Niveaux de difficulté d'UltraStar Deluxe (colonne Difficulty). */
const DIFFICULTIES = Object.freeze(['easy', 'medium', 'hard']);
/** Scores détaillés par chanson (les meilleurs). */
const MAX_SCORES = 10;

/**
 * @typedef {'NOT_CONFIGURED' | 'NOT_FOUND' | 'SQLITE_UNAVAILABLE' | 'UNREADABLE'} UsdxUnavailable
 */

/**
 * @typedef {object} UsdxScore
 * @property {number} score       Sur 10 000.
 * @property {string} player
 * @property {'easy' | 'medium' | 'hard' | null} difficulty
 * @property {string | null} date Date ISO.
 */

/**
 * @typedef {object} UsdxSongStats
 * @property {number} timesPlayed
 * @property {UsdxScore[]} scores  Meilleurs scores, du plus haut au plus bas.
 */

/**
 * @typedef {object} UsdxStats
 * @property {boolean} available
 * @property {UsdxUnavailable | null} reason
 * @property {Record<string, UsdxSongStats>} songs  Par id de chanson du catalogue.
 * @property {{ artist: string, title: string, timesPlayed: number }[]} unmatched
 *   Chansons de la base introuvables dans le catalogue (renommées, supprimées…).
 */

/**
 * @typedef {import('../parsers/usdxLog.js').UsdxLogEntry & { songId: string | null }} UsdxLogLine
 */

/**
 * @typedef {object} UsdxLogView
 * @property {boolean} available
 * @property {UsdxUnavailable | null} reason
 * @property {string | null} version
 * @property {string | null} startedAt
 * @property {UsdxLogLine[]} entries
 */

/**
 * @typedef {object} DbRows Lignes brutes lues dans Ultrastar.db.
 * @property {{ ID: number, Artist: string, Title: string, TimesPlayed: number }[]} songs
 * @property {{ SongID: number, Difficulty: number, Player: string, Score: number,
 *   Date: number | null }[]} scores
 */

/**
 * Charge `node:sqlite` à la demande (null si ce Node ne l'a pas).
 * @returns {Promise<typeof import('node:sqlite') | null>}
 */
async function loadNodeSqlite() {
  try {
    return await import('node:sqlite');
  } catch {
    return null;
  }
}

/**
 * @param {object} deps
 * @param {string | null} deps.database  Chemin d'Ultrastar.db.
 * @param {string | null} deps.errorLog  Chemin d'Error.log.
 * @param {Pick<import('./catalogService.js').Catalog, 'getSongs'>} deps.catalog
 * @param {() => Promise<typeof import('node:sqlite') | null>} [deps.loadSqlite]  Remplaçable en test.
 */
export function createUsdx({ database, errorLog, catalog, loadSqlite = loadNodeSqlite }) {
  /** Lecture de la base mise en cache tant que le fichier ne change pas. */
  /** @type {{ mtimeMs: number, rows: DbRows } | null} */
  let cache = null;

  /**
   * @returns {Promise<{ rows: DbRows } | { reason: UsdxUnavailable }>}
   */
  async function readDatabase() {
    if (!database) return { reason: 'NOT_CONFIGURED' };
    const info = await stat(database).catch(() => null);
    if (!info?.isFile()) return { reason: 'NOT_FOUND' };
    if (cache?.mtimeMs === info.mtimeMs) return { rows: cache.rows };

    const sqlite = await loadSqlite();
    if (!sqlite) return { reason: 'SQLITE_UNAVAILABLE' };
    /** @type {import('node:sqlite').DatabaseSync | null} */
    let db = null;
    try {
      // readOnly : on ne touche jamais à la base d'UltraStar Deluxe.
      db = new sqlite.DatabaseSync(database, { readOnly: true });
      const rows = /** @type {DbRows} */ ({
        songs: db.prepare('SELECT ID, Artist, Title, TimesPlayed FROM us_songs').all(),
        scores: db
          .prepare(
            'SELECT SongID, Difficulty, Player, Score, Date FROM us_scores ORDER BY Score DESC',
          )
          .all(),
      });
      cache = { mtimeMs: info.mtimeMs, rows };
      return { rows };
    } catch {
      return { reason: 'UNREADABLE' };
    } finally {
      db?.close();
    }
  }

  /** Index clé artiste/titre → ids du catalogue (une chanson solo et son duo peuvent partager). */
  function indexByIdentity() {
    /** @type {Map<string, string[]>} */
    const index = new Map();
    for (const song of catalog.getSongs()) {
      const key = songMatchKey(song.artist, song.title);
      index.set(key, [...(index.get(key) ?? []), song.id]);
    }
    return index;
  }

  return {
    /**
     * Nombre de passages et meilleurs scores, par chanson du catalogue.
     * @returns {Promise<UsdxStats>}
     */
    async getStats() {
      const result = await readDatabase();
      if ('reason' in result) {
        return { available: false, reason: result.reason, songs: {}, unmatched: [] };
      }
      const { rows } = result;

      /** @type {Map<number, UsdxScore[]>} */
      const scoresBySong = new Map();
      for (const row of rows.scores) {
        const list = scoresBySong.get(row.SongID) ?? [];
        if (list.length < MAX_SCORES) {
          list.push({
            score: row.Score,
            player: row.Player,
            difficulty: /** @type {UsdxScore['difficulty']} */ (
              DIFFICULTIES[row.Difficulty] ?? null
            ),
            date: row.Date ? new Date(row.Date * 1000).toISOString() : null,
          });
        }
        scoresBySong.set(row.SongID, list);
      }

      const index = indexByIdentity();
      /** @type {UsdxStats} */
      const stats = { available: true, reason: null, songs: {}, unmatched: [] };
      for (const row of rows.songs) {
        const scores = scoresBySong.get(row.ID) ?? [];
        if (row.TimesPlayed === 0 && scores.length === 0) continue;
        const ids = index.get(songMatchKey(row.Artist, row.Title));
        if (!ids) {
          stats.unmatched.push({
            artist: row.Artist,
            title: row.Title,
            timesPlayed: row.TimesPlayed,
          });
          continue;
        }
        for (const id of ids) {
          // Deux lignes de la base peuvent viser la même chanson (casse différente) : on cumule.
          const current = stats.songs[id];
          stats.songs[id] = current
            ? {
                timesPlayed: current.timesPlayed + row.TimesPlayed,
                scores: [...current.scores, ...scores]
                  .sort((a, b) => b.score - a.score)
                  .slice(0, MAX_SCORES),
              }
            : { timesPlayed: row.TimesPlayed, scores };
        }
      }
      stats.unmatched.sort((a, b) => b.timesPlayed - a.timesPlayed);
      return stats;
    },

    /**
     * Problèmes de la dernière session d'UltraStar Deluxe, reliés aux chansons du catalogue.
     * @returns {Promise<UsdxLogView>}
     */
    async getLog() {
      const empty = { version: null, startedAt: null, entries: [] };
      if (!errorLog) return { available: false, reason: 'NOT_CONFIGURED', ...empty };
      const text = await readFile(errorLog, 'utf8').catch(() => null);
      if (text === null) return { available: false, reason: 'NOT_FOUND', ...empty };

      const log = parseUsdxLog(text);
      const songs = catalog.getSongs();
      const byPath = new Map(songs.map((s) => [songPathKey(`${s.folder}/${s.txtFile}`), s.id]));
      const byIdentity = indexByIdentity();
      return {
        available: true,
        reason: null,
        version: log.version,
        startedAt: log.startedAt,
        entries: log.entries.map((entry) => {
          let songId = entry.songPath ? findSongByPath(entry.songPath, byPath) : null;
          if (!songId && entry.playlistMiss) {
            const { artist, title } = entry.playlistMiss;
            songId = byIdentity.get(songMatchKey(artist, title))?.[0] ?? null;
          }
          return { ...entry, songId };
        }),
      };
    },
  };
}

/** @typedef {ReturnType<typeof createUsdx>} Usdx */
