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
/** Apostrophes droites, typographiques, accents graves ou aigus utilisés comme apostrophe. */
const APOSTROPHES = /['’‘`´ʼ]/g;
/** Format Discogs d'un disque pirate. */
const UNOFFICIAL_FORMAT = 'Unofficial Release';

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
 * /database/search). Le service passe à la suivante tant qu'il n'a trouvé aucun disque
 * officiel.
 *
 * Le paramètre `track` est comparé à des titres indexés SANS apostrophe : « L'aventurier »
 * ne trouve que des pirates, « Laventurier » trouve le single. On retire donc les
 * apostrophes de la piste ; le texte libre (`q`) garde le titre d'origine.
 * @param {string} artist
 * @param {string} title
 * @returns {Record<string, string>[]}
 */
export function buildDiscogsSearches(artist, title) {
  const cleanTitle = titleWithoutDuetMark(title).trim();
  const track = cleanTitle.replace(APOSTROPHES, '');
  const words = artistWords(artist).join(' ');
  /** @type {Record<string, string>[]} */
  const searches = [
    { type: 'master', artist, track },
    { type: 'master', artist: words, track },
    { type: 'release', artist: words, track },
    { type: 'master', q: `${words} ${cleanTitle}` },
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
 * La réponse de /database/search contient-elle au moins un disque officiel (master ou
 * édition qui n'est pas un pirate) ? Sinon, le service essaie la recherche suivante.
 * @param {any} json
 * @returns {boolean}
 */
export function hasOfficialDisc(json) {
  const results = Array.isArray(json?.results) ? json.results : [];
  return results.some(
    (/** @type {any} */ r) =>
      (r?.type === 'master' || r?.type === 'release') &&
      !(Array.isArray(r.format) && r.format.includes(UNOFFICIAL_FORMAT)),
  );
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
 * Disque d'un résultat de recherche, avant tri : « Artiste - Disque » coupé au premier « - ».
 * @param {any} result
 */
function readSearchResult(result) {
  const full = String(result.title ?? '');
  const sep = full.indexOf(' - ');
  const formats = Array.isArray(result.format) ? [...new Set(result.format)] : [];
  return {
    type: String(result.type),
    id: `${result.type}:${result.id}`,
    masterKey: result.master_id ? `master:${result.master_id}` : null,
    artist: cleanArtistName(sep > 0 ? full.slice(0, sep) : ''),
    title: sep > 0 ? full.slice(sep + 3) : full,
    year: yearOf(result.year),
    formats,
    country: result.country,
  };
}

/**
 * La chanson est-elle LE titre du disque (single « Cocaine », face A / face B
 * « Wonderful Tonight / Cocaine ») plutôt qu'une piste parmi d'autres ?
 * @param {string} discTitle
 * @param {string} wanted  Titre cherché, déjà passé par looseKey ('' = pas de préférence).
 */
function discIsTheSong(discTitle, wanted) {
  if (!wanted) return false;
  return discTitle.split(' / ').some((part) => looseKey(part) === wanted);
}

/**
 * Résultats de /database/search, triés du plus utile au moins utile.
 *
 * Discogs renvoie des DISQUES contenant la piste, dans un ordre qui lui est propre :
 * pirates (« Unofficial Release »), compilations promo, lives… On les trie donc :
 * 1. disques dont le titre est la chanson (single, face A / B) ;
 * 2. éditions officielles avant les pirates ;
 * 3. masters (année de première sortie) avant les éditions ;
 * 4. les plus anciens d'abord (année inconnue en dernier).
 *
 * @param {any} json
 * @param {string} [songTitle]  Titre cherché (#TITLE), pour le critère 1.
 * @returns {DiscogsCandidate[]}
 */
export function parseDiscogsSearch(json, songTitle = '') {
  const results = Array.isArray(json?.results) ? json.results : [];
  const wanted = looseKey(titleWithoutDuetMark(songTitle));
  const discs = results
    .filter((r) => (r?.type === 'master' || r?.type === 'release') && r.id)
    .map(readSearchResult);

  /** Clé de tri : plus petit = mieux classé. */
  const rank = (/** @type {ReturnType<typeof readSearchResult>} */ disc) => [
    discIsTheSong(disc.title, wanted) ? 0 : 1,
    disc.formats.includes(UNOFFICIAL_FORMAT) ? 1 : 0,
    disc.type === 'master' ? 0 : 1,
    disc.year ?? 9999,
  ];
  discs.sort((a, b) => {
    const ra = rank(a);
    const rb = rank(b);
    for (let i = 0; i < ra.length; i++) if (ra[i] !== rb[i]) return ra[i] - rb[i];
    return 0; // tri stable : l'ordre de Discogs départage
  });

  /** @type {DiscogsCandidate[]} */
  const candidates = [];
  const seen = new Set();
  for (const disc of discs) {
    // Une édition d'un master déjà listé : on garde le master (année d'origine).
    if (seen.has(disc.id) || (disc.masterKey && seen.has(disc.masterKey))) continue;
    seen.add(disc.id);
    if (disc.masterKey) seen.add(disc.masterKey);
    candidates.push({
      id: disc.id,
      artist: disc.artist,
      title: disc.title,
      year: disc.year,
      album: [disc.formats.join(', '), disc.country].filter(Boolean).join(' · ') || null,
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
