// @ts-check
/**
 * Lecture des playlists UltraStar Deluxe (.upl) : fonctions pures, sans accès disque.
 *
 * Format (une chanson par ligne, « Artiste : Titre ») :
 * ```
 * ######################################
 * #Ultrastar Deluxe Playlist Format v1.0
 * #Name: Top FR 80-90
 * #Songs:
 * Desireless : Voyage Voyage
 * ```
 * Les lignes commençant par « # » sont des en-têtes ou des commentaires.
 *
 * @module parsers/ultrastarPlaylist
 */

/** Séparateur entre l'artiste et le titre (le titre peut lui-même contenir « : »). */
const ENTRY_SEPARATOR = ' : ';
/** En-tête du nom affiché de la playlist. */
const NAME_HEADER = /^#\s*name\s*:(.*)$/i;

/**
 * @typedef {object} PlaylistEntry
 * @property {string} artist
 * @property {string} title
 */

/**
 * @typedef {object} ParsedPlaylist
 * @property {string | null} name   Valeur de « #Name: » (null si absente ou vide).
 * @property {PlaylistEntry[]} entries  Chansons, dans l'ordre du fichier.
 */

/**
 * Analyse le texte d'une playlist .upl.
 * Les lignes vides et les lignes sans séparateur « : » sont ignorées.
 *
 * @param {string} text
 * @returns {ParsedPlaylist}
 */
export function parseUltrastarPlaylist(text) {
  /** @type {string | null} */
  let name = null;
  /** @type {PlaylistEntry[]} */
  const entries = [];

  for (const rawLine of text.replace(/^\uFEFF/, '').split(/\r?\n/)) {
    const line = rawLine.trim();
    if (line === '') continue;
    if (line.startsWith('#')) {
      const match = NAME_HEADER.exec(line);
      if (match && match[1].trim() !== '') name ??= match[1].trim();
      continue;
    }
    const entry = parseEntry(line);
    if (entry) entries.push(entry);
  }
  return { name, entries };
}

/**
 * « Artiste : Titre » → { artist, title }, ou null si la ligne n'est pas une chanson.
 * @param {string} line
 * @returns {PlaylistEntry | null}
 */
function parseEntry(line) {
  const index = line.indexOf(ENTRY_SEPARATOR);
  if (index === -1) return null;
  const artist = line.slice(0, index).trim();
  const title = line.slice(index + ENTRY_SEPARATOR.length).trim();
  if (artist === '' || title === '') return null;
  return { artist, title };
}

/**
 * Ligne d'une chanson dans une playlist (« Artiste : Titre »).
 * @param {PlaylistEntry} entry
 * @returns {string}
 */
export function formatPlaylistEntry({ artist, title }) {
  return `${artist.trim()}${ENTRY_SEPARATOR}${title.trim()}`;
}

/**
 * Ajoute une chanson à la fin d'une playlist, sauf si elle y est déjà.
 * Les fins de ligne du fichier (CRLF ou LF) sont conservées.
 *
 * @param {string} text  Contenu décodé du .upl.
 * @param {PlaylistEntry} entry
 * @param {(a: PlaylistEntry, b: PlaylistEntry) => boolean} same  Comparaison de deux chansons.
 * @returns {{ text: string, changed: boolean }}
 */
export function addPlaylistEntry(text, entry, same) {
  const exists = text.split(/\r?\n/).some((line) => {
    const current = parseEntry(line.trim());
    return current !== null && same(current, entry);
  });
  if (exists) return { text, changed: false };
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  const base = text === '' || text.endsWith('\n') ? text : `${text}${eol}`;
  return { text: `${base}${formatPlaylistEntry(entry)}${eol}`, changed: true };
}

/**
 * Retire d'une playlist toutes les lignes d'une chanson (les autres lignes restent intactes).
 *
 * @param {string} text  Contenu décodé du .upl.
 * @param {PlaylistEntry} entry
 * @param {(a: PlaylistEntry, b: PlaylistEntry) => boolean} same  Comparaison de deux chansons.
 * @returns {{ text: string, removed: number }}
 */
export function removePlaylistEntry(text, entry, same) {
  // split en gardant les fins de ligne : chaque morceau = une ligne et son séparateur.
  const lines = text.match(/[^\n]*\n|[^\n]+$/g) ?? [];
  let removed = 0;
  const kept = lines.filter((line) => {
    const current = parseEntry(line.trim());
    if (current !== null && same(current, entry)) {
      removed += 1;
      return false;
    }
    return true;
  });
  return { text: kept.join(''), removed };
}

/**
 * Remplace dans une playlist les lignes d'une chanson par son nouveau nom (artiste ou titre
 * modifié). Les autres lignes et les fins de ligne sont conservées.
 *
 * @param {string} text  Contenu décodé du .upl.
 * @param {PlaylistEntry} from  Ancien nom.
 * @param {PlaylistEntry} to    Nouveau nom.
 * @param {(a: PlaylistEntry, b: PlaylistEntry) => boolean} same  Comparaison de deux chansons.
 * @returns {{ text: string, replaced: number }}
 */
export function renamePlaylistEntry(text, from, to, same) {
  const lines = text.match(/[^\n]*\n|[^\n]+$/g) ?? [];
  let replaced = 0;
  const updated = lines.map((line) => {
    const current = parseEntry(line.trim());
    if (current === null || !same(current, from)) return line;
    const next = formatPlaylistEntry(to);
    if (line.trim() === next) return line;
    replaced += 1;
    const eol = /\r?\n$/.exec(line)?.[0] ?? '';
    return `${next}${eol}`;
  });
  return { text: updated.join(''), replaced };
}

/**
 * Clé de comparaison « comme UltraStar Deluxe » : la casse est ignorée, mais pas les accents
 * ni la ponctuation (« La Boheme » ≠ « La Bohème » : UltraStar ne trouve pas la chanson).
 * @param {PlaylistEntry} entry
 * @returns {string}
 */
export function exactEntryKey({ artist, title }) {
  return `${artist.trim().normalize('NFC').toLowerCase()}\u0000${title.trim().normalize('NFC').toLowerCase()}`;
}

/** Commentaire d'UltraStar Deluxe : « #Playlist "Nom" with 42 Songs. ». */
const COUNT_COMMENT = /^(#\s*Playlist\s+".*"\s+with\s+)\d+(\s+Songs?\.?\s*)$/i;

/**
 * Réécrit les chansons d'une playlist (éditeur de playlist). L'en-tête (lignes avant la
 * première chanson) est conservé ; « #Name: » prend le nouveau nom et le nombre de chansons
 * du commentaire « #Playlist "…" with N Songs. » est mis à jour. Les fins de ligne du fichier
 * sont conservées ; un commentaire placé entre deux chansons n'est pas repris.
 *
 * @param {string} text  Contenu décodé du .upl.
 * @param {{ name: string, entries: PlaylistEntry[] }} playlist
 * @returns {string}
 */
export function writePlaylistEntries(text, { name, entries }) {
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  const lines = text.replace(/^﻿/, '').split(/\r?\n/);
  const firstEntry = lines.findIndex(
    (line) => !line.trim().startsWith('#') && parseEntry(line.trim()),
  );
  const header = (firstEntry === -1 ? lines : lines.slice(0, firstEntry)).filter(
    (line, index, all) => !(index === all.length - 1 && line.trim() === ''),
  );
  let hasName = false;
  const updated = header.map((line) => {
    if (NAME_HEADER.test(line.trim())) {
      hasName = true;
      return `#Name: ${name.trim()}`;
    }
    const count = COUNT_COMMENT.exec(line.trim());
    return count ? `${count[1]}${entries.length}${count[2]}` : line;
  });
  if (!hasName && name.trim()) updated.push(`#Name: ${name.trim()}`);
  const body = entries.map((entry) => formatPlaylistEntry(entry));
  return `${[...updated, ...body].join(eol)}${eol}`;
}

/**
 * Ligne de playlist valide pour l'éditeur : artiste et titre non vides, sur une ligne, et
 * l'artiste sans « : » entouré d'espaces (séparateur artiste / titre).
 * @param {unknown} entry
 * @returns {entry is PlaylistEntry}
 */
export function isValidPlaylistEntry(entry) {
  if (entry === null || typeof entry !== 'object') return false;
  const { artist, title } = /** @type {Record<string, unknown>} */ (entry);
  if (typeof artist !== 'string' || typeof title !== 'string') return false;
  const a = artist.trim();
  const t = title.trim();
  return (
    a !== '' &&
    t !== '' &&
    a.length <= 300 &&
    t.length <= 300 &&
    !/[\r\n]/.test(a + t) &&
    !a.startsWith('#') &&
    !a.includes(ENTRY_SEPARATOR)
  );
}

/**
 * Corrige des lignes précises d'une playlist : chaque ligne écrite EXACTEMENT comme `from`
 * (mêmes caractères, espaces autour ignorés) est remplacée par `to`, ou retirée (`to: null`).
 * Comparaison exacte, et non souple : « La Boheme » à corriger ne doit pas toucher la ligne
 * « La Bohème » déjà correcte. Les autres lignes et les fins de ligne restent identiques.
 *
 * @param {string} text
 * @param {{ from: PlaylistEntry, to: PlaylistEntry | null }[]} changes
 * @returns {{ text: string, replaced: number, removed: number }}
 */
export function repairPlaylistLines(text, changes) {
  const lines = text.match(/[^\n]*\n|[^\n]+$/g) ?? [];
  const byLine = new Map(changes.map((c) => [formatPlaylistEntry(c.from), c.to]));
  let replaced = 0;
  let removed = 0;
  const kept = [];
  for (const line of lines) {
    const entry = parseEntry(line.trim());
    const key = entry ? formatPlaylistEntry(entry) : null;
    if (key === null || !byLine.has(key)) {
      kept.push(line);
      continue;
    }
    const to = byLine.get(key);
    if (to === null || to === undefined) {
      removed += 1;
      continue;
    }
    const eol = /\r?\n$/.exec(line)?.[0] ?? '';
    const next = formatPlaylistEntry(to);
    if (next !== line.trim()) replaced += 1;
    kept.push(`${next}${eol}`);
  }
  return { text: kept.join(''), replaced, removed };
}
