// @ts-check
/**
 * Paroles d'une chanson UltraStar avec le moment de chaque syllabe. FONCTION PURE.
 *
 * Corps du fichier (spec 1.1.0, https://usdx.eu/format/) :
 *   `: 12 4 5 Dis`  note (type, début en beats, durée en beats, hauteur, texte) ;
 *                   types : « : » normale, « * » dorée, « F » / « R » / « G » freestyle, rap ;
 *   `- 40`          fin de phrase (saut de ligne à l'écran) ;
 *   `P1`, `P2`      chanteur d'un duo (les notes qui suivent sont à lui) ;
 *   `E`             fin (la suite est ignorée).
 * Le texte commence après UNE espace suivant la hauteur, et garde ses espaces : c'est ainsi
 * que les syllabes se collent (« Dis » + « -le ») ou forment des mots (« Dis » + « le »). « ~ »
 * prolonge la syllabe précédente sur une autre note.
 *
 * Temps : un beat dure 60 / (BPM × 4) s, compté à partir de #GAP (ms) — comme UltraStar.
 * Ancien mode #RELATIVE:YES : les beats repartent de zéro à chaque phrase (« - a b » : la
 * phrase suivante commence b beats plus loin, ou a s'il n'y a qu'un nombre).
 * Changements de tempo en cours de chanson (ligne « B ») : non gérés (rares), signalés.
 *
 * @module parsers/ultrastarLyrics
 */
import { beatToSeconds, parseNumber } from './ultrastarTxt.js';

const NOTE = /^([:*FRG])\s+(-?\d+)\s+(\d+)\s+(-?\d+)(?: (.*))?$/;
const BREAK = /^-\s*(-?\d+)(?:\s+(-?\d+))?/;
const PLAYER = /^P\s*([123])\s*$/;

/**
 * @typedef {object} LyricSyllable
 * @property {number} start  Début (s depuis le début de l'audio).
 * @property {number} end    Fin (s).
 * @property {string} text   Texte tel qu'écrit (espaces compris).
 * @property {number} pitch  Hauteur (demi-tons, 0 = do médian ; sans objet en freestyle / rap).
 * @property {'normal' | 'golden' | 'freestyle' | 'rap' | 'goldenRap'} type
 */

/**
 * @typedef {object} LyricLine
 * @property {0 | 1 | 2} player  0 : chanson solo ; 1 / 2 : chanteur du duo (3 = les deux → 0).
 * @property {number} start
 * @property {number} end
 * @property {LyricSyllable[]} syllables
 */

/**
 * @typedef {object} Lyrics
 * @property {number | null} bpm
 * @property {number} gap    ms
 * @property {boolean} relative
 * @property {boolean} tempoChanges  Le fichier change de tempo (ligne « B ») : temps approximatifs.
 * @property {LyricLine[]} lines  Triées par début (les deux chanteurs d'un duo mêlés).
 */

/** @type {Record<string, LyricSyllable['type']>} */
const TYPES = { ':': 'normal', '*': 'golden', F: 'freestyle', R: 'rap', G: 'goldenRap' };

/**
 * @param {string} text  Contenu décodé du .txt.
 * @param {Record<string, string>} headers  En-têtes bruts (clés en majuscules).
 * @returns {Lyrics}
 */
export function parseLyrics(text, headers) {
  const bpm = parseNumber(headers.BPM);
  const gap = parseNumber(headers.GAP) ?? 0;
  const relative = /^(yes|true|1)$/i.test((headers.RELATIVE ?? '').trim());
  /** @type {Lyrics} */
  const lyrics = { bpm, gap, relative, tempoChanges: false, lines: [] };
  if (bpm === null || !(bpm > 0)) return lyrics;

  /** @param {number} beat */
  const seconds = (beat) => /** @type {number} */ (beatToSeconds(beat, bpm, gap));
  /** @type {0 | 1 | 2} */
  let player = 0;
  /** Début de la phrase en cours, en mode relatif (beats). */
  let offset = 0;
  /** @type {LyricSyllable[]} */
  let syllables = [];

  const closeLine = () => {
    if (syllables.length === 0) return;
    lyrics.lines.push({
      player,
      start: syllables[0].start,
      end: syllables[syllables.length - 1].end,
      syllables,
    });
    syllables = [];
  };

  for (const raw of text.split(/\r\n|\r|\n/)) {
    const line = raw.replace(/^﻿/, '');
    const first = line.trimStart()[0];
    if (first === undefined || first === '#') continue;
    if (first === 'E' && line.trim() === 'E') break;

    const note = NOTE.exec(line.trimStart());
    if (note) {
      const beat = Number(note[2]) + (relative ? offset : 0);
      const length = Number(note[3]);
      syllables.push({
        start: seconds(beat),
        end: seconds(beat + length),
        text: note[5] ?? '',
        type: TYPES[note[1]],
        pitch: Number(note[4]),
      });
      continue;
    }
    const lineBreak = BREAK.exec(line.trim());
    if (lineBreak) {
      closeLine();
      if (relative) offset += Number(lineBreak[2] ?? lineBreak[1]);
      continue;
    }
    const singer = PLAYER.exec(line.trim());
    if (singer) {
      closeLine();
      const n = Number(singer[1]);
      player = n === 1 || n === 2 ? n : 0;
      offset = 0;
      continue;
    }
    if (first === 'B') lyrics.tempoChanges = true;
  }
  closeLine();
  // Duo : les phrases des deux chanteurs, dans l'ordre où elles se chantent.
  lyrics.lines.sort((a, b) => a.start - b.start);
  return lyrics;
}
