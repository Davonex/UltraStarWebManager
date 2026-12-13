// @ts-check
/**
 * Logique pure du Juke box (sans DOM, testée dans test/public/) : file d'attente, volume
 * ReplayGain, choix du fond et des paroles de l'écran « Soirée ».
 * @module jukeboxCore
 */
import { activeLineIndex } from './lyricsCore.js';
import { videoMimeType } from './previewCore.js';

/** Marge de volume (dB) : laisse de la place pour remonter les chansons trop douces. */
export const REPLAYGAIN_HEADROOM_DB = 6;
/** Au-delà de ce temps de lecture (s), « précédent » revient au début de la chanson. */
export const RESTART_THRESHOLD_S = 3;
/** Durée d'affichage de la carte (pochette, titre…) au début d'une chanson avec vidéo (s). */
export const CARD_DURATION_S = 6;

/** @typedef {import('./api.js').Song} Song */
/** @typedef {import('./api.js').ReplayGain} ReplayGain */

/**
 * Phrase de paroles, telle que renvoyée par GET /api/songs/:id/lyrics.
 * @typedef {object} LyricLine
 * @property {0 | 1 | 2} player  0 : solo ; 1 / 2 : chanteur du duo.
 * @property {number} start  s
 * @property {number} end    s
 * @property {{ start: number, end: number, text: string }[]} syllables
 */

/**
 * File d'attente du Juke box.
 * @typedef {object} JukeboxQueue
 * @property {() => string | null} current  Chanson en cours (null en fin de file).
 * @property {() => { index: number, total: number }} position  index à partir de 0.
 * @property {() => string | null} advance  Passe à la suivante (null en fin de file).
 * @property {() => string | null} back     Revient à la précédente (reste sur la première).
 * @property {() => void} noteFailure  La chanson en cours n'a pas pu être lue.
 * @property {() => void} notePlaying  Une chanson a été lue jusqu'au bout : on repart de zéro.
 * @property {() => boolean} allFailed  Chaque chanson distincte a échoué depuis la dernière lue.
 */

/**
 * Copie mélangée d'une liste (Fisher-Yates) ; l'original n'est pas modifié.
 * @template T
 * @param {readonly T[]} items
 * @param {() => number} [random]  Tirage entre 0 (inclus) et 1 (exclu).
 * @returns {T[]}
 */
export function shuffled(items, random = Math.random) {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

/**
 * Crée la file d'attente : ordre donné ou mélangé, avec ou sans retour au début.
 * @param {readonly string[]} songIds
 * @param {{ shuffle: boolean, loop: boolean, random?: () => number }} options
 * @returns {JukeboxQueue}
 */
export function createJukeboxQueue(songIds, { shuffle, loop, random = Math.random }) {
  const arrange = () => (shuffle ? shuffled(songIds, random) : [...songIds]);
  let order = arrange();
  let index = 0;
  let isFinished = order.length === 0;
  /** Chansons en échec : un ensemble, pour qu'une même chanson ne compte qu'une fois. */
  const failed = new Set();
  const distinctCount = new Set(songIds).size;

  const current = () => (isFinished ? null : order[index]);

  return {
    current,
    position: () => ({ index: isFinished ? 0 : index, total: order.length }),
    advance() {
      if (isFinished) return null;
      if (index < order.length - 1) {
        index++;
      } else if (loop) {
        order = arrange();
        index = 0;
      } else {
        isFinished = true;
      }
      return current();
    },
    back() {
      if (isFinished) return null;
      index = Math.max(0, index - 1);
      return current();
    },
    noteFailure() {
      const id = current();
      if (id !== null) failed.add(id);
    },
    notePlaying() {
      failed.clear();
    },
    allFailed: () => distinctCount > 0 && failed.size >= distinctCount,
  };
}

/**
 * Coefficient de volume (0 à 1) d'après le ReplayGain de la piste. Le navigateur ne peut pas
 * amplifier : toutes les chansons sont lues avec une marge, que les plus douces rattrapent.
 * @param {Pick<ReplayGain, 'trackGain'> | null | undefined} replayGain
 * @returns {number}
 */
export function replayGainFactor(replayGain) {
  const gain = replayGain?.trackGain;
  // Sans tag : traitée comme une chanson à 0 dB, sinon elle sonnerait plus fort que les autres.
  const trackGain = typeof gain === 'number' && Number.isFinite(gain) ? gain : 0;
  return Math.min(1, 10 ** ((trackGain - REPLAYGAIN_HEADROOM_DB) / 20));
}

/**
 * Effet du bouton « précédent » : revenir au début de la chanson en cours, ou à la précédente.
 * @param {number} index        Position dans la file (à partir de 0).
 * @param {number} currentTime  Temps écoulé dans la chanson en cours (s).
 * @returns {'restart' | 'previous'}
 */
export function previousAction(index, currentTime) {
  return index === 0 || currentTime > RESTART_THRESHOLD_S ? 'restart' : 'previous';
}

/**
 * Affichage de la carte : en grand au début d'une chanson avec vidéo, puis rappel discret ;
 * toujours en grand sans vidéo (rien d'autre à regarder).
 * @param {number} elapsed  Temps depuis le début de la chanson (s).
 * @param {boolean} hasVideo
 * @returns {'card' | 'recall'}
 */
export function cardPhase(elapsed, hasVideo) {
  return hasVideo && elapsed >= CARD_DURATION_S ? 'recall' : 'card';
}

/**
 * Ce qui remplit l'écran : la vidéo si le navigateur sait la lire, sinon l'image de fond,
 * sinon la pochette, sinon rien.
 * @param {Song} song
 * @param {{ isVideoBroken?: boolean }} [options]  isVideoBroken : le décodage de la vidéo a échoué.
 * @returns {'video' | 'background' | 'cover' | 'none'}
 */
export function backdropKind(song, { isVideoBroken = false } = {}) {
  if (!isVideoBroken && videoMimeType(song.files.video)) return 'video';
  if (song.files.background) return 'background';
  if (song.files.cover) return 'cover';
  return 'none';
}

/**
 * Informations de la carte, telles qu'elles sont dans le fichier : année, genres, langues.
 * @param {Song} song
 * @returns {string[]}
 */
export function metaParts(song) {
  const parts = [
    song.year === null ? '' : String(song.year),
    song.genres.join(', '),
    song.languages.join(', '),
  ];
  return parts.filter((part) => part !== '');
}

/**
 * Lignes du bandeau : la phrase en cours et la suivante.
 * @param {readonly LyricLine[]} lines  Triées par début.
 * @param {number} time  Position de l'audio (s).
 * @returns {{ current: LyricLine | null, next: LyricLine | null }}
 */
export function bandLines(lines, time) {
  const index = activeLineIndex(lines, time);
  return {
    current: index >= 0 ? lines[index] : null,
    next: lines[index + 1] ?? null,
  };
}
