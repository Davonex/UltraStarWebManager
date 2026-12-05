// @ts-check
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { comparePlaylistCopies } from '../../src/parsers/playlistSync.js';

describe('comparePlaylistCopies', () => {
  it('compare le contenu, pas la date ; noms sans la casse', () => {
    const sources = [
      { file: 'all.upl', modifiedAt: 200, hash: 'nouveau' },
      { file: 'Rock.upl', modifiedAt: 100, hash: 'r' },
      { file: 'Soul.upl', modifiedAt: 100, hash: 's1' },
      { file: 'Funk.upl', modifiedAt: 100, hash: 'f' },
    ];
    const copies = [
      { file: 'ALL.upl', modifiedAt: 100, hash: 'ancien' },
      // Identique mais copiée plus tard : à jour.
      { file: 'Rock.upl', modifiedAt: 999, hash: 'r' },
      // Différente et plus récente : modifiée dans UltraStar Deluxe ?
      { file: 'Soul.upl', modifiedAt: 300, hash: 's2' },
      { file: 'Jeu.upl', modifiedAt: 50, hash: 'j' },
    ];
    assert.deepEqual(comparePlaylistCopies(sources, copies), [
      { file: 'all.upl', status: 'outdated' },
      { file: 'Funk.upl', status: 'missingInUsdx' },
      { file: 'Jeu.upl', status: 'onlyInUsdx' },
      { file: 'Soul.upl', status: 'newerInUsdx' },
    ]);
  });

  it('tout est à jour : aucun écart', () => {
    const list = [{ file: 'a.upl', modifiedAt: 1, hash: 'x' }];
    assert.deepEqual(comparePlaylistCopies(list, list), []);
  });
});
