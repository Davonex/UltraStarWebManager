// @ts-check
/**
 * Profil de difficulté d'une chanson, sur cinq axes (comme le radar de Yass), calculé à
 * partir des notes du .txt. FONCTION PURE.
 *
 * Valeurs brutes, indépendantes du #BPM choisi par l'auteur (tout est mesuré en secondes ou
 * en demi-tons) ; l'interface les situe ensuite par rapport au reste de la bibliothèque.
 *
 * - speed     : notes par seconde chantée (durée des phrases, de la 1re à la dernière note) ;
 * - holds     : part du temps chanté passée sur des notes tenues d'au moins une seconde (0 à 1) ;
 * - jumps     : écart moyen de hauteur entre deux notes qui se suivent dans une phrase
 *               (demi-tons ; freestyle et rap exclus, leur hauteur ne compte pas) ;
 * - irregular : irrégularité du rythme : coefficient de variation des écarts entre deux débuts
 *               de notes d'une même phrase (0 = parfaitement régulier) ;
 * - range     : étendue de la mélodie, du 5e au 95e centile des hauteurs (demi-tons : les notes
 *               isolées très graves ou très aiguës ne la faussent pas).
 *
 * @module parsers/songDifficulty
 */

/** En dessous, pas de profil : trop peu de notes pour être significatif. */
const MIN_NOTES = 10;
/** Durée à partir de laquelle une note est « tenue » (s). */
const HOLD_SECONDS = 1;
/** Types de notes dont la hauteur compte. */
const PITCHED = new Set(['normal', 'golden']);

/**
 * @typedef {object} SongDifficulty
 * @property {number} speed
 * @property {number} holds
 * @property {number} jumps
 * @property {number} irregular
 * @property {number} range
 */

/** @param {number} value @param {number} [digits] */
const round = (value, digits = 2) => Math.round(value * 10 ** digits) / 10 ** digits;

/**
 * Centile d'une liste triée (interpolation linéaire).
 * @param {number[]} sorted
 * @param {number} fraction  0 à 1
 */
function quantile(sorted, fraction) {
  const position = (sorted.length - 1) * fraction;
  const low = Math.floor(position);
  const high = Math.ceil(position);
  return sorted[low] + (sorted[high] - sorted[low]) * (position - low);
}

/**
 * @param {Pick<import('./ultrastarLyrics.js').Lyrics, 'lines'>} lyrics
 * @returns {SongDifficulty | null}  null : trop peu de notes.
 */
export function songDifficulty({ lines }) {
  const notes = lines.flatMap((line) => line.syllables);
  if (notes.length < MIN_NOTES) return null;

  const sungSeconds = lines.reduce((total, line) => total + (line.end - line.start), 0);
  const noteSeconds = notes.reduce((total, note) => total + (note.end - note.start), 0);
  const heldSeconds = notes
    .filter((note) => note.end - note.start >= HOLD_SECONDS)
    .reduce((total, note) => total + (note.end - note.start), 0);

  /** @type {number[]} */
  const intervals = [];
  /** @type {number[]} */
  const onsets = [];
  for (const { syllables } of lines) {
    for (let i = 1; i < syllables.length; i++) {
      const [before, after] = [syllables[i - 1], syllables[i]];
      onsets.push(after.start - before.start);
      if (PITCHED.has(before.type) && PITCHED.has(after.type)) {
        intervals.push(Math.abs(after.pitch - before.pitch));
      }
    }
  }
  const mean = (/** @type {number[]} */ list) =>
    list.length === 0 ? 0 : list.reduce((a, b) => a + b, 0) / list.length;
  const onsetMean = mean(onsets);
  const onsetSpread = Math.sqrt(mean(onsets.map((value) => (value - onsetMean) ** 2)));
  const pitches = notes
    .filter((note) => PITCHED.has(note.type))
    .map((note) => note.pitch)
    .sort((a, b) => a - b);

  return {
    speed: round(sungSeconds > 0 ? notes.length / sungSeconds : 0),
    holds: round(noteSeconds > 0 ? heldSeconds / noteSeconds : 0),
    jumps: round(mean(intervals)),
    irregular: round(onsetMean > 0 ? onsetSpread / onsetMean : 0),
    range: pitches.length > 0 ? round(quantile(pitches, 0.95) - quantile(pitches, 0.05), 1) : 0,
  };
}
