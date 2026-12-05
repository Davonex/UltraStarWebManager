// @ts-check
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { duplicateKey, findDuplicateSongs } from '../../public/js/songDuplicates.js';

/**
 * @param {string} folder
 * @param {string | null} artist
 * @param {string | null} title
 * @param {boolean} [isDuet]
 */
const song = (folder, artist, title, isDuet = false) => ({ folder, artist, title, isDuet });

describe('chansons en double', () => {
  it('même artiste et titre, casse, accents, ponctuation et marque de duo ignorés', () => {
    const songs = [
      song('French/Charles Aznavour - La Bohème', 'Charles Aznavour', 'La Bohème'),
      song('doublons/Aznavour - La boheme', 'charles  aznavour', 'La boheme'),
      song('A/ABBA - Chiquitita', 'ABBA', 'Chiquitita'),
      song('B/ABBA - Chiquitita !', 'ABBA', 'Chiquitita!'),
      song('B/ABBA - Chiquitita (2)', 'A.B.B.A.', 'Chiquitita'),
      song('Z/Zazie - Zen', 'Zazie', 'Zen'),
    ];
    assert.deepEqual(
      findDuplicateSongs(songs).map((group) => group.map((s) => s.folder)),
      [
        ['A/ABBA - Chiquitita', 'B/ABBA - Chiquitita !'],
        ['doublons/Aznavour - La boheme', 'French/Charles Aznavour - La Bohème'],
      ],
    );
  });

  it('un duo et la version solo ne sont pas des doublons ; sans artiste ou titre : ignorée', () => {
    const songs = [
      song('S/Peter & Sloane - Besoin de rien', 'Peter & Sloane', 'Besoin de rien'),
      song(
        'D/Peter & Sloane - Besoin de rien [DUET]',
        'Peter & Sloane',
        'Besoin de rien [DUET]',
        true,
      ),
      song('X/sans titre', 'Peter & Sloane', null),
      song('Y/sans titre 2', 'Peter & Sloane', null),
    ];
    assert.deepEqual(findDuplicateSongs(songs), []);
    assert.equal(
      duplicateKey(songs[1]),
      duplicateKey({ artist: 'Peter & Sloane', title: 'Besoin de rien (Duo)', isDuet: true }),
    );
  });
});
