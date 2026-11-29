// @ts-check
/**
 * Réponses de l'API Discogs (https://www.discogs.com/developers), format JSON.
 * FONCTIONS PURES : paramètres de recherche et lecture des réponses, sans accès réseau.
 *
 * Discogs décrit des DISQUES, pas des titres :
 * - un « master » regroupe toutes les éditions d'un disque (single, album, rééditions) et
 *   porte l'année de PREMIÈRE sortie : c'est la bonne année pour #YEAR ;
 * - on cherche donc les masters dont la liste des titres contient la chanson, puis, à défaut,
 *   les éditions (« release ») ;
 * - genres larges (« Pop ») et styles plus fins (« Chanson ») : proposés ensemble ;
 * - pas de langue : Discogs ne la renseigne pas (MusicBrainz reste utile pour #LANGUAGE).
 *
 * @module parsers/discogs
 */

import { looseKey } from '../utils/text.js';
import { discogsCover } from './coverImage.js';
import { artistWords } from './musicBrainz.js';
import { titleWithoutDuetMark } from './naming.js';

/** Identifiant d'un résultat : « master:123 » ou « release:456 ». */
export const DISCOGS_ID_PATTERN = /^(master|release):\d{1,12}$/;
/** Nombre maximal de genres + styles proposés. */
const MAX_GENRES = 8;

/**
 * @typedef {object} DiscogsCandidate  Disque trouvé par la recherche (même forme que MbCandidate).
 * @property {string} id            « master:123 » ou « release:456 ».
 * @property {string} title         Titre du disque.
 * @property {string} artist
 * @property {number | null} year   Année du master (première sortie) ou de l'édition.
 * @property {string | null} album  Formats et pays (« Vinyl, 7", Single · France »).
 */

/**
 * Recherches à essayer, de la plus précise à la plus large (paramètres de
 * /database/search). Le service passe à la suivante tant qu'il n'a rien trouvé.
 * @param {string} artist
 * @param {string} title
 * @returns {Record<string, string>[]}
 */
export function buildDiscogsSearches(artist, title) {
  const track = titleWithoutDuetMark(title).trim();
  const words = artistWords(artist).join(' ');
  /** @type {Record<string, string>[]} */
  const searches = [
    { type: 'master', artist, track },
    { type: 'master', artist: words, track },
    { type: 'release', artist: words, track },
    { type: 'master', q: `${words} ${track}` },
  ];
  // Sans doublon (artiste sans mot de liaison identique à l'original…).
  const seen = new Set();
  return searches.filter((search) => {
    const key = JSON.stringify(search);
    if (seen.has(key) || Object.values(search).some((v) => v.trim() === '')) return false;
    seen.add(key);
    return true;
  });
}

/**
 * Nom d'artiste sans le numéro d'homonyme de Discogs : « Sloane (2) » → « Sloane ».
 * @param {string} name
 * @returns {string}
 */
export function cleanArtistName(name) {
  return name.replace(/\s\(\d+\)$/, '').trim();
}

/**
 * Artistes crédités d'un disque, avec leurs liaisons : « Peter & Sloane ».
 * Le nom tel qu'écrit sur le disque (`anv`) passe avant le nom de référence.
 * @param {{ name?: string, anv?: string, join?: string }[] | undefined} artists
 * @returns {string | null}
 */
export function artistCredit(artists) {
  if (!Array.isArray(artists) || artists.length === 0) return null;
  let text = '';
  for (const [index, artist] of artists.entries()) {
    text += cleanArtistName(artist.anv || artist.name || '');
    const join = (artist.join ?? '').trim();
    if (index < artists.length - 1) text += join === ',' ? ', ' : ` ${join || '&'} `;
  }
  return text.trim() || null;
}

/**
 * @param {unknown} value
 * @returns {number | null}  Année plausible, sinon null (Discogs met 0 quand elle est inconnue).
 */
function yearOf(value) {
  const year = Number(value);
  return Number.isInteger(year) && year >= 1900 && year <= 2100 ? year : null;
}

/**
 * Résultats de /database/search.
 * @param {any} json
 * @returns {DiscogsCandidate[]}
 */
export function parseDiscogsSearch(json) {
  const results = Array.isArray(json?.results) ? json.results : [];
  /** @type {DiscogsCandidate[]} */
  const candidates = [];
  const seen = new Set();
  for (const result of results) {
    if ((result?.type !== 'master' && result?.type !== 'release') || !result.id) continue;
    // Une édition d'un master déjà listé : on garde le master (année d'origine).
    const id = `${result.type}:${result.id}`;
    const masterKey = result.master_id ? `master:${result.master_id}` : null;
    if (seen.has(id) || (masterKey && seen.has(masterKey))) continue;
    seen.add(id);
    if (masterKey) seen.add(masterKey);
    // Titre « Artiste - Disque » : coupé au premier « - ».
    const full = String(result.title ?? '');
    const sep = full.indexOf(' - ');
    const formats = Array.isArray(result.format) ? [...new Set(result.format)].join(', ') : '';
    candidates.push({
      id,
      artist: cleanArtistName(sep > 0 ? full.slice(0, sep) : ''),
      title: sep > 0 ? full.slice(sep + 3) : full,
      year: yearOf(result.year),
      album: [formats, result.country].filter(Boolean).join(' · ') || null,
    });
  }
  return candidates;
}

/**
 * Valeurs proposées à partir d'un master ou d'une édition (/masters/:id, /releases/:id).
 * Le titre est celui de la piste qui correspond à la chanson (écriture exacte de Discogs),
 * sinon null. L'année d'une édition est remplacée par celle de son master s'il est fourni.
 *
 * @param {any} data       Master ou édition.
 * @param {string} songTitle  Titre actuel de la chanson (#TITLE).
 * @param {any} [master]   Master de l'édition (pour son année), facultatif.
 * @returns {import('./musicBrainz.js').MbSuggestion}
 */
export function buildDiscogsSuggestion(data, songTitle, master = null) {
  const wanted = looseKey(titleWithoutDuetMark(songTitle));
  const tracks = Array.isArray(data?.tracklist) ? data.tracklist : [];
  const track = tracks.find(
    (/** @type {any} */ t) =>
      (t.type_ ?? 'track') === 'track' && looseKey(t.title ?? '') === wanted,
  );
  // Artistes de la piste (compilation) sinon du disque.
  const artist = artistCredit(track?.artists) ?? artistCredit(data?.artists);

  /** @type {string[]} */
  const genres = [];
  for (const value of [...(data?.styles ?? []), ...(data?.genres ?? [])]) {
    if (typeof value === 'string' && value.trim() && !genres.includes(value.trim())) {
      genres.push(value.trim());
    }
  }
  return {
    artist,
    title: track?.title?.trim() || null,
    year: yearOf(master?.year) ?? yearOf(data?.year),
    languages: [],
    genres: genres.slice(0, MAX_GENRES),
    // Pochette du disque choisi, sinon celle de son master.
    cover: discogsCover(data) ?? discogsCover(master),
  };
}
