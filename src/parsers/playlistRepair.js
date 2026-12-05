// @ts-check
/**
 * Réparation des playlists : chansons suggérées pour une ligne qui ne correspond plus à rien
 * (artiste ou titre renommé, faute de frappe, chanson supprimée). FONCTIONS PURES.
 *
 * Deux niveaux de rapprochement, du plus sûr au plus large :
 * 1. clé « floue » identique : sans accents ni ponctuation, sans parenthèses, sans marque de
 *    duo ni mots de liaison (« feat. », « & », « et »…) → 100 % ;
 * 2. ressemblance des clés floues (coefficient de Dice sur les paires de lettres), artiste et
 *    titre pondérés (le titre compte davantage) → pourcentage, gardé au-dessus d'un seuil.
 *
 * @module parsers/playlistRepair
 */

import { looseKey } from '../utils/text.js';
import { duetMarkOf } from './naming.js';

/** Mots ignorés dans la clé floue. */
const IGNORED_WORDS = new Set([
  'feat',
  'ft',
  'featuring',
  'et',
  'and',
  'avec',
  'with',
  'the',
  'vs',
]);
/** Score minimal d'une suggestion (0–100). */
export const MIN_SCORE = 60;
/** Nombre maximal de suggestions par ligne. */
const MAX_SUGGESTIONS = 3;

/**
 * Clé floue d'un texte : « Jean-Jacques Goldman & Michael Jones- » → « jean jacques goldman
 * michael jones ».
 * @param {string} text
 * @returns {string}
 */
export function fuzzyKey(text) {
  return looseKey(text)
    .replace(/\[(?:duet|duo)\]/g, ' ')
    .replace(/\([^)]*\)/g, ' ')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .split(' ')
    .filter((word) => word && !IGNORED_WORDS.has(word))
    .join(' ');
}

/**
 * Ressemblance de deux textes, de 0 à 1 (coefficient de Dice sur les paires de caractères).
 * @param {string} a
 * @param {string} b
 * @returns {number}
 */
export function similarity(a, b) {
  if (a === b) return 1;
  if (a.length < 2 || b.length < 2) return 0;
  /** @type {Map<string, number>} */
  const pairs = new Map();
  for (let i = 0; i < a.length - 1; i++) {
    const pair = a.slice(i, i + 2);
    pairs.set(pair, (pairs.get(pair) ?? 0) + 1);
  }
  let common = 0;
  for (let i = 0; i < b.length - 1; i++) {
    const pair = b.slice(i, i + 2);
    const count = pairs.get(pair) ?? 0;
    if (count > 0) {
      pairs.set(pair, count - 1);
      common += 1;
    }
  }
  return (2 * common) / (a.length + b.length - 2);
}

/**
 * @typedef {object} SongSuggestion  Chanson proposée pour une ligne de playlist.
 * @property {string} id
 * @property {string} artist
 * @property {string} title
 * @property {number} score        0–100.
 * @property {number} modifiedAt   Date du .txt (pour corriger la chanson).
 * @property {boolean} canFixSong  La chanson peut prendre l'écriture de la playlist sans
 *   perdre sa marque de duo (même marque des deux côtés).
 */

/**
 * Chansons les plus proches d'une ligne de playlist, de la plus proche à la moins proche.
 * @param {{ artist: string, title: string }} entry
 * @param {readonly { id: string, artist: string | null, title: string | null, modifiedAt: number }[]} songs
 * @returns {SongSuggestion[]}
 */
export function suggestSongs(entry, songs) {
  const artist = fuzzyKey(entry.artist);
  const title = fuzzyKey(entry.title);
  /** @type {SongSuggestion[]} */
  const scored = [];
  for (const song of songs) {
    if (!song.artist || !song.title) continue;
    const songArtist = fuzzyKey(song.artist);
    const songTitle = fuzzyKey(song.title);
    const score =
      songArtist === artist && songTitle === title
        ? 100
        : Math.round(
            100 * (0.4 * similarity(artist, songArtist) + 0.6 * similarity(title, songTitle)),
          );
    if (score < MIN_SCORE) continue;
    scored.push({
      id: song.id,
      artist: song.artist,
      title: song.title,
      score,
      modifiedAt: song.modifiedAt,
      canFixSong: duetMarkOf(song.title) === duetMarkOf(entry.title),
    });
  }
  return scored.sort((a, b) => b.score - a.score).slice(0, MAX_SUGGESTIONS);
}

/**
 * @typedef {object} UsdxRejectedLine  Ligne de playlist qu'UltraStar Deluxe n'a pas chargée
 *   (journal), alors que la chanson existe dans la bibliothèque.
 * @property {string} file    Fichier .upl.
 * @property {string} name    Nom de la playlist.
 * @property {string} artist
 * @property {string} title
 * @property {string} songId  Chanson de la bibliothèque correspondante.
 */

/**
 * Croise la réparation des playlists avec le journal d'UltraStar Deluxe (« Could not find
 * Song in Playlist ») :
 * - une ligne déjà introuvable pour l'outil est marquée `fromLog` (confirmée par UltraStar) ;
 * - une ligne que l'outil retrouve, mais qu'UltraStar Deluxe n'a pas chargée, va dans
 *   `usdxRejected` : la chanson existe, c'est elle qui pose problème (fichier audio
 *   introuvable, en-tête refusé…) et il faut l'ouvrir.
 * Les lignes d'une playlist absente du dossier (autre installation) sont ignorées.
 * Une ligne d'une playlist dont la copie lue par UltraStar Deluxe n'est PAS celle du dossier
 * (`staleFiles`, voir parsers/playlistSync.js) n'accuse pas la chanson : UltraStar a lu une
 * autre version de la playlist. Elle va dans `usdxStale`.
 *
 * @template {{ file: string, missing: { artist: string, title: string }[] }} P
 * @param {P[]} plan  Playlists à réparer (planRepairs).
 * @param {{ file: string, name: string }[]} playlists  Toutes les playlists du dossier.
 * @param {{ playlistMiss: { file: string, artist: string, title: string } | null,
 *   songId: string | null }[]} logEntries  Journal d'UltraStar Deluxe.
 * @param {Iterable<string>} [staleFiles]  Playlists dont la copie d'UltraStar Deluxe diffère.
 * @returns {{ items: (Omit<P, 'missing'> & { missing: (P['missing'][number] & { fromLog: boolean })[] })[],
 *   usdxRejected: UsdxRejectedLine[], usdxStale: Omit<UsdxRejectedLine, 'songId'>[] }}
 */
export function mergeUsdxMisses(plan, playlists, logEntries, staleFiles = []) {
  const fileKey = (/** @type {string} */ file) => file.toLowerCase();
  const lineKey = (
    /** @type {string} */ file,
    /** @type {{ artist: string, title: string }} */ e,
  ) => `${fileKey(file)}\u0000${looseKey(e.artist)}\u0000${looseKey(e.title)}`;

  /** @type {Map<string, { file: string, artist: string, title: string, songId: string | null }>} */
  const misses = new Map();
  for (const entry of logEntries) {
    if (entry.playlistMiss) {
      misses.set(lineKey(entry.playlistMiss.file, entry.playlistMiss), {
        ...entry.playlistMiss,
        songId: entry.songId,
      });
    }
  }
  const items = plan.map((playlist) => ({
    ...playlist,
    missing: playlist.missing.map((line) => {
      const key = lineKey(playlist.file, line);
      const fromLog = misses.has(key);
      misses.delete(key);
      return { ...line, fromLog };
    }),
  }));
  const byFile = new Map(playlists.map((p) => [fileKey(p.file), p]));
  const stale = new Set([...staleFiles].map(fileKey));
  /** @type {UsdxRejectedLine[]} */
  const usdxRejected = [];
  /** @type {Omit<UsdxRejectedLine, 'songId'>[]} */
  const usdxStale = [];
  for (const miss of misses.values()) {
    const playlist = byFile.get(fileKey(miss.file));
    if (!playlist) continue;
    if (stale.has(fileKey(miss.file))) {
      const { file, name } = playlist;
      usdxStale.push({ file, name, artist: miss.artist, title: miss.title });
      continue;
    }
    if (!miss.songId) continue;
    usdxRejected.push({
      file: playlist.file,
      name: playlist.name,
      artist: miss.artist,
      title: miss.title,
      songId: miss.songId,
    });
  }
  return { items, usdxRejected, usdxStale };
}
