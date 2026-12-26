// @ts-check
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { defaultScope } from '../../public/js/songDeletePanel.js';

describe('defaultScope', () => {
  const other = { txtFile: 'duo.txt', artist: 'A', title: 'Duo' };

  it('propose le dossier quand il ne contient que cette chanson', () => {
    assert.equal(defaultScope({ folderBlocked: null, otherSongs: [] }), 'folder');
  });

  it('propose le .txt seul si le dossier est partagé ou refusé', () => {
    assert.equal(defaultScope({ folderBlocked: null, otherSongs: [other] }), 'song');
    assert.equal(defaultScope({ folderBlocked: 'LIBRARY_ROOT', otherSongs: [] }), 'song');
  });
});
