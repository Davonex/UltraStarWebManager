// @ts-check
/**
 * Logique pure de la vue « Paroles » (sans DOM, testée dans test/public/).
 * Les temps viennent de GET /api/songs/:id/lyrics (secondes depuis le début de l'audio).
 * Le décalage testé (ms) s'ajoute à #GAP : positif, les paroles arrivent plus tard.
 * @module lyricsCore
 */

/** @typedef {{ start: number, end: number }} Timed */

/**
 * Phrase en cours : la dernière commencée (elle reste affichée comme « en cours » jusqu'au
 * début de la suivante), ou -1 avant la première.
 * @param {readonly Timed[]} lines  Triées par début.
 * @param {number} time  Position de l'audio (s), décalage déjà retiré.
 * @returns {number}
 */
export function activeLineIndex(lines, time) {
  let low = 0;
  let high = lines.length - 1;
  let found = -1;
  while (low <= high) {
    const middle = (low + high) >> 1;
    if (lines[middle].start <= time) {
      found = middle;
      low = middle + 1;
    } else {
      high = middle - 1;
    }
  }
  return found;
}

/**
 * État d'une syllabe à l'instant donné.
 * @param {Timed} syllable
 * @param {number} time
 * @returns {'sung' | 'active' | 'upcoming'}
 */
export function syllableState(syllable, time) {
  if (time >= syllable.end) return 'sung';
  if (time >= syllable.start) return 'active';
  return 'upcoming';
}

/**
 * Nouveau #GAP après le décalage testé, arrondi à la milliseconde (jamais négatif).
 * @param {number} gap  ms
 * @param {number} offsetMs
 */
export function shiftedGap(gap, offsetMs) {
  return Math.max(0, Math.round(gap + offsetMs));
}

/**
 * « +50 ms », « −120 ms », « 0 ms ».
 * @param {number} offsetMs
 */
export function formatOffset(offsetMs) {
  if (offsetMs === 0) return '0 ms';
  return `${offsetMs > 0 ? '+' : '−'}${Math.abs(Math.round(offsetMs))} ms`;
}

/**
 * Nouveau #VIDEOGAP (s) après le décalage vidéo testé, arrondi à la milliseconde (peut être
 * négatif : la vidéo commence alors après la musique).
 * @param {number} videoGap  s
 * @param {number} offsetSeconds
 */
export function shiftedVideoGap(videoGap, offsetSeconds) {
  return Math.round((videoGap + offsetSeconds) * 1000) / 1000;
}

/**
 * « +0,4 s », « −1,5 s », « 0 s » (séparateur décimal de la langue).
 * @param {number} seconds
 * @param {string} locale
 */
export function formatSecondsOffset(seconds, locale) {
  const value = Math.round(Math.abs(seconds) * 1000) / 1000;
  if (value === 0) return '0 s';
  return `${seconds > 0 ? '+' : '−'}${value.toLocaleString(locale, { maximumFractionDigits: 3 })} s`;
}

/**
 * Piste à jouer : l'instrumentale si elle est demandée et présente, sinon l'audio complet.
 * @param {{ files: { instrumental?: string | null } }} song
 * @param {boolean} wantsInstrumental  Interrupteur « Instrumental » de la fenêtre.
 * @returns {'audio' | 'instrumental'}
 */
export function lyricsTrack(song, wantsInstrumental) {
  return wantsInstrumental && song.files.instrumental ? 'instrumental' : 'audio';
}
