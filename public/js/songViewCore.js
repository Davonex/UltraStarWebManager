// @ts-check
/**
 * Logique pure des vues du catalogue (vignettes ou tableau) : mode mémorisé et tri par
 * en-têtes de colonnes. Sans DOM, testable sous Node.
 * @module songViewCore
 */

/** @typedef {import('./songFilters.js').SortKey} SortKey */
/** @typedef {'grid' | 'table'} ViewMode */
/** @typedef {'artist' | 'title' | 'year'} SortColumn */
/** @typedef {{ column: SortColumn, direction: 'ascending' | 'descending' }} ColumnSortState */

/** @type {readonly ViewMode[]} */
export const VIEW_MODES = Object.freeze(['grid', 'table']);

/** Clé du mode d'affichage dans localStorage. */
export const VIEW_STORAGE_KEY = 'usm.view';

/** Tri obtenu par un clic sur Artiste ou Titre (toujours de A à Z). */
const COLUMN_SORTS = Object.freeze({ artist: 'artist', title: 'title' });

/**
 * Colonne et sens marqués pour chaque tri lié à une colonne.
 * @type {Readonly<Partial<Record<SortKey, ColumnSortState>>>}
 */
const SORT_STATES = Object.freeze({
  artist: { column: 'artist', direction: 'ascending' },
  title: { column: 'title', direction: 'ascending' },
  'year-desc': { column: 'year', direction: 'descending' },
  'year-asc': { column: 'year', direction: 'ascending' },
});

/**
 * Mode d'affichage à partir de la valeur mémorisée ; vignettes par défaut.
 * @param {string | null | undefined} value
 * @returns {ViewMode}
 */
export function parseViewMode(value) {
  return value === 'table' ? 'table' : 'grid';
}

/**
 * Tri à appliquer après un clic sur l'en-tête d'une colonne. Année : bascule entre les plus
 * récentes et les plus anciennes ; depuis un autre tri, les plus récentes d'abord.
 * @param {SortColumn} column
 * @param {SortKey} current  Tri en cours.
 * @returns {SortKey}
 */
export function sortForColumn(column, current) {
  if (column === 'year') return current === 'year-desc' ? 'year-asc' : 'year-desc';
  return /** @type {SortKey} */ (COLUMN_SORTS[column]);
}

/**
 * En-tête à marquer comme trié pour un tri donné (null si le tri ne correspond à aucune colonne).
 * @param {SortKey} sort
 * @returns {ColumnSortState | null}
 */
export function columnSortState(sort) {
  const state = SORT_STATES[sort];
  return state ? { ...state } : null;
}
