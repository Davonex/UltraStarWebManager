// @ts-check
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { isSideFolder, rankDuplicates } from '../../public/js/duplicateCompare.js';

/**
 * Exemplaire de test : valeurs par défaut « complètes », à modifier.
 * @param {string} id
 * @param {Record<string, any>} [song]
 * @param {Record<string, any> | null} [details]
 */
function candidate(id, song = {}, details = {}) {
  return /** @type {any} */ ({
    song: {
      id,
      folder: `French/${id}`,
      artist: 'Gérard Blanchard',
      title: 'Rock amadour',
      files: { audio: 'a.mp3', cover: 'c.jpg', background: null, video: null },
      video: null,
      warnings: [],
      replayGain: null,
      playlists: [],
      ...song,
    },
    details:
      details === null
        ? null
        : { headers: {}, encoding: 'utf-8', stats: { notes: 400 }, ...details },
  });
}

describe('rankDuplicates', () => {
  it('rangée dans import, sans accents, moins de notes : l’autre est recommandée', () => {
    const good = candidate('bon');
    const worse = candidate(
      'import',
      { folder: 'import/Gerard Blanchard - Rock Amadour', artist: 'Gerard Blanchard' },
      { stats: { notes: 200 } },
    );
    const ranking = rankDuplicates([worse, good]);
    assert.equal(ranking.recommended, 'bon');
    assert.deepEqual(ranking.pros.bon, ['location', 'notes', 'accents']);
    assert.deepEqual(ranking.pros.import, []);
    // Critère à égalité : aucun gagnant affiché.
    assert.deepEqual(ranking.winners.cover, []);
  });

  it('partitions proches (≥ 90 %) à égalité ; écart trop faible : pas de recommandation', () => {
    const a = candidate(
      'a',
      { files: { audio: 'a.mp3', cover: 'c.jpg', background: 'b.jpg', video: null } },
      { stats: { notes: 390 } },
    );
    const b = candidate('b', {}, { stats: { notes: 400 } });
    const ranking = rankDuplicates([a, b]);
    assert.deepEqual(ranking.winners.notes, []);
    assert.deepEqual(ranking.pros.a, ['background']);
    assert.equal(ranking.recommended, null);
  });

  it('détail illisible : ses critères du .txt sont ignorés, pas comptés contre lui', () => {
    const ranking = rankDuplicates([candidate('a', {}, null), candidate('b')]);
    assert.deepEqual(ranking.winners.notes, []);
    assert.deepEqual(ranking.winners.format, []);
  });
});

describe('isSideFolder', () => {
  it('import, doublons, copie de conflit de synchronisation', () => {
    assert.equal(isSideFolder('import/Michel Jonasz - Super Nana (1974)'), true);
    assert.equal(isSideFolder('doublons/A - B'), true);
    assert.equal(
      isSideFolder('English/Redbone - Come And Get Your Love_ADMIN_Dec-27-145851-2025_Conflict'),
      true,
    );
    assert.equal(isSideFolder('French/Importance - Titre'), false);
    assert.equal(isSideFolder('French/Michel Jonasz - Super nana'), false);
  });
});
