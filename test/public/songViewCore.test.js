// @ts-check
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  columnSortState,
  parseViewMode,
  sortForColumn,
  VIEW_MODES,
  VIEW_STORAGE_KEY,
} from '../../public/js/songViewCore.js';

describe('parseViewMode — mode d’affichage mémorisé', () => {
  it('« table » donne le tableau', () => {
    assert.equal(parseViewMode('table'), 'table');
  });

  it('valeur absente, inconnue ou mal écrite : vignettes', () => {
    for (const value of [null, undefined, '', 'grid', 'TABLE', 'liste']) {
      assert.equal(parseViewMode(value), 'grid');
    }
  });

  it('modes et clé de stockage exposés', () => {
    assert.deepEqual(VIEW_MODES, ['grid', 'table']);
    assert.equal(VIEW_STORAGE_KEY, 'usm.view');
  });
});

describe('sortForColumn — clic sur un en-tête du tableau', () => {
  it('Artiste et Titre : tri alphabétique', () => {
    assert.equal(sortForColumn('artist', 'year-desc'), 'artist');
    assert.equal(sortForColumn('title', 'artist'), 'title');
  });

  it('Année : bascule entre récentes et anciennes', () => {
    assert.equal(sortForColumn('year', 'year-desc'), 'year-asc');
    assert.equal(sortForColumn('year', 'year-asc'), 'year-desc');
  });

  it('Année depuis un autre tri : récentes d’abord', () => {
    for (const sort of /** @type {const} */ (['artist', 'played', 'added', 'recent'])) {
      assert.equal(sortForColumn('year', sort), 'year-desc');
    }
  });
});

describe('columnSortState — en-tête à marquer comme trié', () => {
  it('tris liés à une colonne', () => {
    assert.deepEqual(columnSortState('artist'), { column: 'artist', direction: 'ascending' });
    assert.deepEqual(columnSortState('title'), { column: 'title', direction: 'ascending' });
    assert.deepEqual(columnSortState('year-desc'), { column: 'year', direction: 'descending' });
    assert.deepEqual(columnSortState('year-asc'), { column: 'year', direction: 'ascending' });
  });

  it('autres tris : aucun en-tête marqué', () => {
    for (const sort of /** @type {const} */ (['played', 'added', 'recent'])) {
      assert.equal(columnSortState(sort), null);
    }
  });
});
