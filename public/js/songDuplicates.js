// @ts-check
/**
 * Chansons en double dans la bibliothèque : même artiste et même titre, en comparaison
 * souple (casse, accents, ponctuation et espaces ignorés). Fonctions pures.
 *
 * Un duo et la version solo de la même chanson ne sont PAS des doublons : `isDuet` fait
 * partie de la clé, et la marque de duo du titre (« [DUET] », « (Duo) ») est ignorée.
 *
 * @module songDuplicates
 */
import { normalizeText } from './songFilters.js';

/** @typedef {import('./api.js').Song} Song */

/**
 * Clé de doublon d'une chanson, ou null sans artiste ni titre.
 * @param {Pick<Song, 'artist' | 'title' | 'isDuet'>} song
 * @returns {string | null}
 */
export function duplicateKey(song) {
  /** @param {string | null} text */
  const clean = (text) =>
    normalizeText(text)
      .replace(/[[(](?:duet|duo)[\])]/g, ' ')
      .replace(/[^\p{L}\p{N}]+/gu, ' ')
      .trim();
  const artist = clean(song.artist);
  const title = clean(song.title);
  if (!artist || !title) return null;
  return `${artist}\u0000${title}\u0000${song.isDuet ? 'duet' : 'solo'}`;
}

/**
 * Groupes de chansons en double, triés par artiste puis titre ; dans un groupe, les
 * chansons sont triées par dossier.
 * @template {Pick<Song, 'artist' | 'title' | 'isDuet' | 'folder'>} S
 * @param {readonly S[]} songs
 * @returns {S[][]}
 */
export function findDuplicateSongs(songs) {
  /** @type {Map<string, S[]>} */
  const groups = new Map();
  for (const song of songs) {
    const key = duplicateKey(song);
    if (key === null) continue;
    groups.set(key, [...(groups.get(key) ?? []), song]);
  }
  const collator = new Intl.Collator('fr', { sensitivity: 'base', numeric: true });
  return [...groups.values()]
    .filter((group) => group.length > 1)
    .map((group) => [...group].sort((a, b) => collator.compare(a.folder, b.folder)))
    .sort(
      (a, b) =>
        collator.compare(a[0].artist ?? '', b[0].artist ?? '') ||
        collator.compare(a[0].title ?? '', b[0].title ?? ''),
    );
}
