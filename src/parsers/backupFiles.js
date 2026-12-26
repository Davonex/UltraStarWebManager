// @ts-check
/**
 * Sauvegardes de l'outil : reconnaître un fichier d'après son chemin, et choisir celles qu'une
 * règle de nettoyage efface. FONCTIONS PURES (aucun accès disque).
 *
 * Formes reconnues (voir `fileWriter.js`, `playlistService.js`, `songDeleteService.js`) :
 * - `<dossier>/<nom>.<horodatage><extension>` : fichier d'une chanson ;
 * - `_playlists/<nom>.<horodatage>.upl` : playlist ;
 * - `deleted/<dossier>.<horodatage>/…` : dossier d'une chanson supprimée (un seul élément).
 * Tout le reste est inconnu : jamais effacé.
 *
 * @module parsers/backupFiles
 */
import { MEDIA_EXTENSIONS } from './mediaFiles.js';

/** @typedef {'txt' | 'playlists' | 'audio' | 'video' | 'image' | 'deleted'} BackupKind */

/**
 * @typedef {object} BackupRef
 * @property {string} path      Chemin relatif au dossier de sauvegardes (séparateur « / »).
 * @property {BackupKind} kind
 * @property {string} original  Fichier ou dossier d'origine, relatif à la bibliothèque (ou au
 *   dossier des playlists).
 * @property {number} date      Date de la sauvegarde (ms), lue dans l'horodatage.
 */

/**
 * @typedef {object} CleanRules
 * @property {number} minAgeDays           Âge minimal pour effacer (0 = pas de limite).
 * @property {number} keepVersions         Dernières versions gardées pour chaque fichier.
 * @property {BackupKind[]} kinds          Types à nettoyer.
 * @property {boolean} includeLastCopies   Effacer aussi les seules copies restantes.
 */

/** @typedef {{ count: number, size: number }} Tally */

/** Types, dans l'ordre d'affichage. */
export const BACKUP_FILE_KINDS = Object.freeze(
  /** @type {BackupKind[]} */ (['txt', 'playlists', 'audio', 'video', 'image', 'deleted']),
);

const DELETED_DIR = 'deleted';
const PLAYLISTS_DIR = '_playlists';
const MS_PER_DAY = 86_400_000;

/** Vidéos qu'un `.txt` peut citer et que l'outil convertit, en plus des formats lisibles. */
const OTHER_VIDEO_EXTENSIONS = [
  '.vob',
  '.ts',
  '.mts',
  '.m2ts',
  '.m2v',
  '.mpe',
  '.3gp',
  '.ogv',
  '.asf',
  '.rm',
  '.rmvb',
  '.f4v',
];

/** Extension → type. La vidéo passe après l'audio : `.mp4` et `.webm` sont des vidéos. */
const KIND_BY_EXTENSION = new Map(
  /** @type {[string, BackupKind][]} */ ([
    ['.txt', 'txt'],
    ...MEDIA_EXTENSIONS.image.map((ext) => [ext, 'image']),
    ...MEDIA_EXTENSIONS.audio.map((ext) => [ext, 'audio']),
    ...MEDIA_EXTENSIONS.video.map((ext) => [ext, 'video']),
    ...OTHER_VIDEO_EXTENSIONS.map((ext) => [ext, 'video']),
  ]),
);

/** Horodatage de `fileTimestamp()` : « 2026-11-21T10-30-00-123Z ». */
const STAMP = String.raw`(\d{4}-\d{2}-\d{2})T(\d{2})-(\d{2})-(\d{2})-(\d{3})Z`;
const STAMPED_FILE = new RegExp(String.raw`^(.+)\.${STAMP}(\.[^.]+)$`);
const STAMPED_FOLDER = new RegExp(String.raw`^(.+)\.${STAMP}$`);
const RENAME_JOURNAL = new RegExp(String.raw`^renames/${STAMP}-[0-9a-f]{8}\.json$`);

/**
 * Date d'un horodatage reconnu, ou null si elle n'existe pas (mois 13…).
 * @param {RegExpMatchArray} match  Groupes 2 à 6 : jour, heures, minutes, secondes, ms.
 * @returns {number | null}
 */
function stampDate([, , day, hours, minutes, seconds, ms]) {
  const date = Date.parse(`${day}T${hours}:${minutes}:${seconds}.${ms}Z`);
  return Number.isNaN(date) ? null : date;
}

/**
 * Dossier d'une chanson supprimée : premier dossier daté sous `deleted/`.
 * @param {string[]} segments
 * @returns {BackupRef | null}
 */
function parseDeletedFolder(segments) {
  for (let i = 1; i < segments.length; i++) {
    const match = segments[i].match(STAMPED_FOLDER);
    const date = match && stampDate(match);
    if (!match || date === null) continue;
    return {
      path: segments.slice(0, i + 1).join('/'),
      kind: 'deleted',
      original: [...segments.slice(1, i), match[1]].join('/'),
      date: /** @type {number} */ (date),
    };
  }
  return null;
}

/**
 * Reconnaît une sauvegarde de l'outil. Pour un fichier d'une chanson supprimée, renvoie le
 * dossier entier (`path` est alors plus court que le chemin donné).
 * @param {string} path  Chemin relatif au dossier de sauvegardes, séparateur « / ».
 * @returns {BackupRef | null}
 */
export function parseBackupPath(path) {
  const segments = path.split('/');
  if (segments[0].toLowerCase() === DELETED_DIR) {
    const folder = parseDeletedFolder(segments);
    if (folder) return folder;
  }
  const match = segments[segments.length - 1].match(STAMPED_FILE);
  const date = match && stampDate(match);
  if (!match || date === null) return null;
  const extension = match[7];
  const name = `${match[1]}${extension}`;
  const ref = { path, date: /** @type {number} */ (date) };
  if (segments.length === 2 && segments[0] === PLAYLISTS_DIR && /^\.upl$/i.test(extension)) {
    return { ...ref, kind: 'playlists', original: name };
  }
  const kind = KIND_BY_EXTENSION.get(extension.toLowerCase());
  if (!kind) return null;
  return { ...ref, kind, original: [...segments.slice(0, -1), name].join('/') };
}

/**
 * Journal de renommage (`renameService.js`) : sert à annuler, toujours conservé.
 * @param {string} path
 */
export function isRenameJournal(path) {
  return RENAME_JOURNAL.test(path);
}

/**
 * Clé commune à toutes les versions d'un même fichier (Windows : casse ignorée).
 * @param {Pick<BackupRef, 'kind' | 'original'>} ref
 */
export function versionKey({ kind, original }) {
  const area = kind === 'playlists' || kind === 'deleted' ? kind : 'library';
  return `${area}|${original.toLowerCase()}`;
}

/** @param {Tally} tally @param {{ size: number }} item */
export function addTo(tally, { size }) {
  tally.count += 1;
  tally.size += size;
}

/**
 * Applique la règle de nettoyage. `kept` compte ce que la règle conserve parmi les types
 * choisis, avec la première raison rencontrée.
 *
 * @template {BackupRef & { size: number, isLastCopy: boolean }} T
 * @param {readonly T[]} backups
 * @param {CleanRules} rules
 * @param {number} now
 * @returns {{ items: T[], kept: { recent: Tally, versions: Tally, lastCopies: Tally } }}
 */
export function selectBackups(backups, rules, now) {
  const kept = {
    recent: { count: 0, size: 0 },
    versions: { count: 0, size: 0 },
    lastCopies: { count: 0, size: 0 },
  };
  /** Versions déjà vues par fichier, de la plus récente à la plus ancienne. */
  const seen = /** @type {Map<string, number>} */ (new Map());
  /** @type {T[]} */
  const items = [];
  for (const backup of [...backups].sort((a, b) => b.date - a.date)) {
    if (!rules.kinds.includes(backup.kind)) continue;
    const key = versionKey(backup);
    const rank = seen.get(key) ?? 0;
    seen.set(key, rank + 1);
    const isRecent = rules.minAgeDays > 0 && now - backup.date < rules.minAgeDays * MS_PER_DAY;
    if (isRecent) addTo(kept.recent, backup);
    // Un dossier supprimé est une chanson entière, pas une version d'un fichier.
    else if (backup.kind !== 'deleted' && rank < rules.keepVersions) addTo(kept.versions, backup);
    else if (backup.isLastCopy && !rules.includeLastCopies) addTo(kept.lastCopies, backup);
    else items.push(backup);
  }
  return { items: items.reverse(), kept };
}
