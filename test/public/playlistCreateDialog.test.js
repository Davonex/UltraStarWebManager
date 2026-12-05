// @ts-check
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { suggestedFileName } from '../../public/js/playlistCreateDialog.js';

describe('nom de fichier proposé pour une nouvelle playlist', () => {
  it('retire les caractères interdits par Windows, les espaces en trop et le point final', () => {
    assert.equal(suggestedFileName('Musique de film'), 'Musique de film');
    assert.equal(suggestedFileName('Rock: 70/80 ?'), 'Rock 7080');
    assert.equal(suggestedFileName('  Soirée   du 5.12. '), 'Soirée du 5.12');
  });
});
