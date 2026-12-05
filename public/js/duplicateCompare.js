// @ts-check
/**
 * Comparaison des exemplaires d'une chanson en double : laquelle garder ? Fonctions pures.
 *
 * Chaque critère donne une valeur par exemplaire (plus grand = mieux). Les exemplaires qui
 * ont la meilleure valeur marquent les points du critère, sauf si tous sont à égalité. Le
 * poids reflète l'importance pour jouer dans UltraStar Deluxe :
 *   5  audio présent (sans audio, la chanson ne se charge pas) ;
 *   4  emplacement normal (pas dans import, doublons, temp, ni copie « _Conflict » d'une
 *      synchronisation) ;
 *   3  moins d'avertissements ; partition complète (au moins 90 % des notes de la plus
 *      fournie : deux partitions proches sont à égalité) ;
 *   2  vidéo (meilleure résolution) ; déjà chantée (scores dans UltraStar Deluxe) ;
 *   1  pochette, fond, accents dans l'artiste / le titre (« Gérard » plutôt que « Gerard »),
 *      format 1.1.0 en UTF-8, ReplayGain, présence dans des playlists.
 * Recommandation seulement si l'écart avec le deuxième atteint MIN_LEAD points : sinon, à
 * départager à l'écoute.
 *
 * @module duplicateCompare
 */

/** @typedef {import('./api.js').Song} Song */
/** @typedef {import('./api.js').SongDetails} SongDetails */

/**
 * @typedef {object} DuplicateCandidate
 * @property {Song} song
 * @property {SongDetails | null} details  Détail du .txt (null s'il n'a pas pu être lu).
 */

/**
 * @typedef {object} DuplicateCriterion
 * @property {string} key      Clé du critère (traduction « bulk.duplicates.criteria.<key> »).
 * @property {number} weight
 * @property {(c: DuplicateCandidate, all: DuplicateCandidate[]) => number | null} value
 *   null = inconnu (le critère est ignoré pour cet exemplaire).
 */

/** Écart minimal de points pour recommander un exemplaire. */
export const MIN_LEAD = 2;

/** Dossiers de travail ou de rebut : un exemplaire rangé là est moins à garder. */
const SIDE_FOLDER =
  /^(import|imports|doublons?|duplicates?|temp|tmp|backups?|a[ _]travailler|a[ _]trouver|download)$/i;

/**
 * L'exemplaire est-il rangé hors de la bibliothèque « normale » ?
 * @param {string} folder  Dossier relatif à SONG_DIR (« French/Zazie - Zen »).
 */
export function isSideFolder(folder) {
  const parts = folder.split(/[\\/]/);
  return parts.some((part) => SIDE_FOLDER.test(part.trim())) || /conflict/i.test(folder);
}

/** @param {string | null} text  Nombre de lettres accentuées. */
function accentCount(text) {
  return (text ?? '').normalize('NFD').match(/\p{Diacritic}/gu)?.length ?? 0;
}

/** @type {DuplicateCriterion[]} */
export const CRITERIA = [
  { key: 'audio', weight: 5, value: (c) => (c.song.files.audio ? 1 : 0) },
  { key: 'location', weight: 4, value: (c) => (isSideFolder(c.song.folder) ? 0 : 1) },
  { key: 'warnings', weight: 3, value: (c) => -c.song.warnings.length },
  {
    key: 'notes',
    weight: 3,
    value: (c, all) => {
      if (!c.details) return null;
      const most = Math.max(...all.map((o) => o.details?.stats.notes ?? 0));
      return most > 0 && c.details.stats.notes >= 0.9 * most ? 1 : 0;
    },
  },
  {
    key: 'video',
    weight: 2,
    value: (c) => (c.song.files.video ? (c.song.video?.height ?? 1) : 0),
  },
  { key: 'played', weight: 2, value: (c) => c.song.timesPlayed ?? 0 },
  { key: 'cover', weight: 1, value: (c) => (c.song.files.cover ? 1 : 0) },
  { key: 'background', weight: 1, value: (c) => (c.song.files.background ? 1 : 0) },
  {
    key: 'accents',
    weight: 1,
    value: (c) => accentCount(c.song.artist) + accentCount(c.song.title),
  },
  {
    key: 'format',
    weight: 1,
    value: (c) =>
      c.details
        ? (/^1\.[1-9]/.test(c.details.headers.VERSION ?? '') ? 1 : 0) +
          (c.details.encoding === 'utf-8' ? 1 : 0)
        : null,
  },
  { key: 'replayGain', weight: 1, value: (c) => (c.song.replayGain ? 1 : 0) },
  { key: 'playlists', weight: 1, value: (c) => c.song.playlists?.length ?? 0 },
];

/**
 * @typedef {object} DuplicateRanking
 * @property {Record<string, string[]>} winners  Par critère : ids des exemplaires les
 *   meilleurs (vide si tous sont à égalité).
 * @property {Record<string, number>} scores     Points de chaque exemplaire (par id).
 * @property {Record<string, string[]>} pros     Critères gagnés par chaque exemplaire.
 * @property {string | null} recommended         Exemplaire à garder, ou null (trop proche).
 */

/**
 * @param {DuplicateCandidate[]} candidates
 * @param {DuplicateCriterion[]} [criteria]
 * @returns {DuplicateRanking}
 */
export function rankDuplicates(candidates, criteria = CRITERIA) {
  /** @type {DuplicateRanking} */
  const ranking = { winners: {}, scores: {}, pros: {}, recommended: null };
  for (const c of candidates) {
    ranking.scores[c.song.id] = 0;
    ranking.pros[c.song.id] = [];
  }
  for (const criterion of criteria) {
    const values = candidates.map((c) => ({
      id: c.song.id,
      value: criterion.value(c, candidates),
    }));
    const known = values.filter((v) => v.value !== null);
    const best = Math.max(...known.map((v) => /** @type {number} */ (v.value)));
    const winners = known.filter((v) => v.value === best).map((v) => v.id);
    // Tous à égalité (ou une seule valeur connue) : le critère ne départage rien.
    ranking.winners[criterion.key] =
      known.length < 2 || winners.length === known.length ? [] : winners;
    for (const id of ranking.winners[criterion.key]) {
      ranking.scores[id] += criterion.weight;
      ranking.pros[id].push(criterion.key);
    }
  }
  const sorted = Object.entries(ranking.scores).sort((a, b) => b[1] - a[1]);
  if (sorted.length > 1 && sorted[0][1] - sorted[1][1] >= MIN_LEAD) {
    ranking.recommended = sorted[0][0];
  }
  return ranking;
}
