// @ts-check
/**
 * Lecture du journal `Error.log` d'UltraStar Deluxe. FONCTION PURE.
 *
 * Format d'une ligne :
 *   2026-11-27 19:01:57.559 ERROR:  Audio/MP3 tag/file missing: C:\…\x.txt
 *   2026-11-27 19:01:57.765 STATUS: Load Language [Initialization]
 * Le journal est réécrit à chaque lancement d'UltraStar Deluxe : il ne décrit que la dernière session.
 *
 * @module parsers/usdxLog
 */

/** Niveaux retenus : les autres (STATUS, INFO, DEBUG) ne signalent pas de problème. */
const PROBLEM_LEVELS = new Set(['WARN', 'ERROR', 'CRITICAL']);

const LINE = /^(\d{4}-\d{2}-\d{2}) (\d{2}:\d{2}:\d{2})(?:\.\d+)?\s+([A-Z]+):\s+(.*)$/;
const CONTEXT = /\s\[([^\]]+)\]$/;
const VERSION = /UltraStar Deluxe .*?\b(v[\d.]+)\b.*Error Log/i;
/** Chemin Windows (C:\… ou \\serveur\…) d'un fichier chanson cité dans le message. */
const SONG_PATH = /((?:[A-Za-z]:\\|\\\\)[^"]*?\.txt)\b/i;
const PLAYLIST_MISS = /^Could not find Song in Playlist: (.+?\.upl), (.+?) : (.+)$/i;

/**
 * @typedef {object} UsdxLogEntry
 * @property {string} time         « AAAA-MM-JJ HH:MM:SS » (heure locale du PC).
 * @property {'WARN' | 'ERROR' | 'CRITICAL'} level
 * @property {string} message      Message, sans le contexte final « [Unité.Fonction] ».
 * @property {string | null} context
 * @property {string | null} songPath  Fichier .txt cité, tel qu'écrit dans le journal.
 * @property {{ file: string, artist: string, title: string } | null} playlistMiss
 *   Chanson d'une playlist qu'UltraStar Deluxe n'a pas trouvée.
 */

/**
 * @typedef {object} UsdxLog
 * @property {string | null} version   Version d'UltraStar Deluxe (ex. « v2026.11.0 »).
 * @property {string | null} startedAt Début de la session journalisée.
 * @property {UsdxLogEntry[]} entries  Avertissements et erreurs, dans l'ordre du fichier.
 */

/**
 * @param {string} text  Contenu de Error.log.
 * @returns {UsdxLog}
 */
export function parseUsdxLog(text) {
  /** @type {UsdxLog} */
  const log = { version: null, startedAt: null, entries: [] };
  for (const raw of text.replace(/^\uFEFF/, '').split(/\r?\n/)) {
    const line = LINE.exec(raw.trimEnd());
    if (!line) {
      const version = VERSION.exec(raw);
      if (version && !log.version) log.version = version[1];
      continue;
    }
    const [, date, clock, level, rest] = line;
    log.startedAt ??= `${date} ${clock}`;
    if (!log.version) log.version = VERSION.exec(rest)?.[1] ?? null;
    if (!PROBLEM_LEVELS.has(level)) continue;

    const context = CONTEXT.exec(rest);
    const message = context ? rest.slice(0, context.index) : rest;
    const miss = PLAYLIST_MISS.exec(message);
    log.entries.push({
      time: `${date} ${clock}`,
      level: /** @type {UsdxLogEntry['level']} */ (level),
      message,
      context: context?.[1] ?? null,
      songPath: SONG_PATH.exec(message)?.[1] ?? null,
      playlistMiss: miss ? { file: miss[1], artist: miss[2].trim(), title: miss[3].trim() } : null,
    });
  }
  return log;
}

/**
 * Clé de comparaison d'un chemin de chanson : séparateurs « / », casse et forme des accents
 * ignorées (comme Windows).
 * @param {string} filePath
 * @returns {string}
 */
export function songPathKey(filePath) {
  return filePath.replaceAll('\\', '/').normalize('NFC').toLowerCase();
}

/**
 * Retrouve la chanson d'un chemin cité dans le journal, par suffixe : le journal donne un
 * chemin absolu (C:\…\songs\French\A\A - T.txt), le catalogue un chemin relatif à SONG_DIR.
 * Le suffixe le plus long l'emporte, ce qui marche même si SONG_DIR est un autre chemin
 * vers le même dossier (lecteur réseau, chemin UNC).
 * @param {string} logPath
 * @param {Map<string, string>} index  songPathKey(« dossier/fichier.txt ») → id.
 * @returns {string | null}
 */
export function findSongByPath(logPath, index) {
  const parts = songPathKey(logPath).split('/');
  for (let start = 0; start < parts.length - 1; start++) {
    const id = index.get(parts.slice(start).join('/'));
    if (id) return id;
  }
  return null;
}
