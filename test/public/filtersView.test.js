// @ts-check
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { describe, it } from 'node:test';

// filtersView.js importe i18n.js (navigateur) : on ne teste ici que la fonction pure,
// importée dynamiquement après avoir fourni un minimum d'objets du navigateur.
globalThis.document ??= /** @type {any} */ ({ documentElement: {}, addEventListener() {} });
const { placeholderText } = await import('../../public/js/filtersView.js');
const { FACET_KEYS } = await import('../../public/js/songFilters.js');

describe('placeholderText — initiales des vignettes sans image', () => {
  it('mot court en entier, mot long : 2 lettres', () => {
    assert.equal(placeholderText('Other'), 'OTHER');
    assert.equal(placeholderText('Breton'), 'BR');
  });

  it('plusieurs mots : initiales des deux premiers', () => {
    assert.equal(placeholderText('Alain Souchon'), 'AS');
    assert.equal(placeholderText('Bernard Lavilliers & Nicoletta'), 'BL');
  });

  it('décennie et valeur vide', () => {
    assert.equal(placeholderText('1990'), '1990');
    assert.equal(placeholderText('  '), '?');
  });
});

describe('pastilles de la page', () => {
  it('chaque facette a sa pastille, dans l’ordre des filtres, avec son compteur', async () => {
    const html = await fs.readFile(new URL('../../public/index.html', import.meta.url), 'utf8');
    const chips = [...html.matchAll(/<button[^>]*data-facet="(\w+)"[\s\S]*?<\/button>/g)];
    assert.ok(FACET_KEYS.includes('artist'));
    assert.deepEqual(
      chips.map((chip) => chip[1]),
      [...FACET_KEYS],
    );
    for (const [chip, key] of chips) assert.match(chip, /facet-chip-count/, key);
  });
});
