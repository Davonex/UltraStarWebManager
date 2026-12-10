// @ts-check
/**
 * Difficulté d'une chanson par rapport au reste de la bibliothèque (radar de la fenêtre Info).
 * Fonctions pures, testées dans test/public/.
 *
 * Chaque axe est exprimé en rang : 0 à 100, la part des chansons de la bibliothèque qui sont
 * moins exigeantes sur ce point (80 = plus rapide que 80 % des chansons, pour la vitesse).
 * Les valeurs brutes viennent du serveur (src/parsers/songDifficulty.js).
 *
 * @module difficulty
 */

/** Axes, dans l'ordre du radar (sens des aiguilles d'une montre, en partant du haut). */
export const DIFFICULTY_AXES = /** @type {const} */ ([
  'speed',
  'holds',
  'jumps',
  'irregular',
  'range',
]);

/** @typedef {(typeof DIFFICULTY_AXES)[number]} DifficultyAxis */
/** @typedef {Record<DifficultyAxis, number>} DifficultyRanks */
/** @typedef {{ difficulty?: Record<DifficultyAxis, number> | null }} WithDifficulty */

/**
 * Valeurs triées de chaque axe, par liste de chansons (recalculées seulement quand la liste
 * change : rechargement du catalogue).
 * @type {WeakMap<readonly WithDifficulty[], Record<DifficultyAxis, number[]>>}
 */
const sortedBySongs = new WeakMap();

/** @param {readonly WithDifficulty[]} songs */
function sortedValues(songs) {
  let sorted = sortedBySongs.get(songs);
  if (!sorted) {
    const profiles = songs.flatMap((song) => (song.difficulty ? [song.difficulty] : []));
    sorted = /** @type {Record<DifficultyAxis, number[]>} */ (
      Object.fromEntries(
        DIFFICULTY_AXES.map((axis) => [axis, profiles.map((p) => p[axis]).sort((a, b) => a - b)]),
      )
    );
    sortedBySongs.set(songs, sorted);
  }
  return sorted;
}

/**
 * Nombre de valeurs d'une liste triée qui sont inférieures (strictement, ou en comptant les
 * égales) à `value` (recherche dichotomique).
 * @param {number[]} sorted
 * @param {number} value
 * @param {boolean} [orEqual]
 */
function countBelow(sorted, value, orEqual = false) {
  let low = 0;
  let high = sorted.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (sorted[middle] < value || (orEqual && sorted[middle] === value)) low = middle + 1;
    else high = middle;
  }
  return low;
}

/**
 * Rang (0 à 100) de chaque axe d'une chanson dans la bibliothèque ; les ex-æquo comptent pour
 * moitié. null si la chanson n'a pas de profil.
 * @param {readonly WithDifficulty[]} songs
 * @param {WithDifficulty} song
 * @returns {DifficultyRanks | null}
 */
export function difficultyRanks(songs, song) {
  if (!song.difficulty) return null;
  const sorted = sortedValues(songs);
  const profile = song.difficulty;
  return /** @type {DifficultyRanks} */ (
    Object.fromEntries(
      DIFFICULTY_AXES.map((axis) => {
        const list = sorted[axis];
        if (list.length === 0) return [axis, 0];
        const below = countBelow(list, profile[axis]);
        const equal = countBelow(list, profile[axis], true) - below;
        return [axis, Math.round((100 * (below + equal / 2)) / list.length)];
      }),
    )
  );
}

/**
 * Point du radar pour un axe : angle depuis le haut, sens des aiguilles d'une montre.
 * @param {number} index   Rang de l'axe (0 = en haut).
 * @param {number} radius
 * @param {number} cx
 * @param {number} cy
 * @returns {[number, number]}
 */
export function radarPoint(index, radius, cx, cy) {
  const angle = -Math.PI / 2 + (2 * Math.PI * index) / DIFFICULTY_AXES.length;
  return [
    Math.round((cx + radius * Math.cos(angle)) * 10) / 10,
    Math.round((cy + radius * Math.sin(angle)) * 10) / 10,
  ];
}

/** Niveaux du filtre Difficulté, du plus facile au plus difficile. */
export const DIFFICULTY_LEVELS = /** @type {const} */ (['easy', 'medium', 'hard']);

/** @typedef {(typeof DIFFICULTY_LEVELS)[number]} DifficultyLevel */

/**
 * Niveau de chaque chanson, par tiers de la bibliothèque : le score d'une chanson est la
 * moyenne de ses 5 rangs ; le tiers aux scores les plus bas est « facile », le tiers le plus
 * haut « difficile ». Les chansons sans profil n'ont pas de niveau (null).
 * @template {WithDifficulty} S
 * @param {readonly S[]} songs
 * @returns {(S & { difficultyLevel: DifficultyLevel | null })[]}
 */
export function withDifficultyLevels(songs) {
  const scores = songs.map((song) => {
    const ranks = difficultyRanks(songs, song);
    return ranks ? DIFFICULTY_AXES.reduce((sum, axis) => sum + ranks[axis], 0) / 5 : null;
  });
  const sorted = /** @type {number[]} */ (scores.filter((score) => score !== null)).sort(
    (a, b) => a - b,
  );
  const lowEdge = sorted[Math.floor(sorted.length / 3)];
  const highEdge = sorted[Math.floor((2 * sorted.length) / 3)];
  return songs.map((song, i) => {
    const score = scores[i];
    /** @type {DifficultyLevel | null} */
    const difficultyLevel =
      score === null ? null : score < lowEdge ? 'easy' : score < highEdge ? 'medium' : 'hard';
    return { ...song, difficultyLevel };
  });
}
