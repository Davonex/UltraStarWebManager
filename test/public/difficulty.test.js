// @ts-check
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { difficultyRanks, radarPoint, withDifficultyLevels } from '../../public/js/difficulty.js';

/** @param {number} speed */
const song = (speed) => ({
  difficulty: { speed, holds: 0.1, jumps: 2, irregular: 0.5, range: 12 },
});

describe('difficulté par rapport à la bibliothèque', () => {
  const songs = [song(1), song(2), song(3), song(4), { difficulty: null }];

  it('rang de 0 à 100 : part des chansons moins exigeantes, ex-æquo pour moitié', () => {
    assert.equal(difficultyRanks(songs, song(4))?.speed, 88);
    assert.equal(difficultyRanks(songs, song(1))?.speed, 13);
    // Même valeur pour toutes les chansons : au milieu.
    assert.equal(difficultyRanks(songs, song(2))?.holds, 50);
    assert.equal(difficultyRanks(songs, { difficulty: null }), null);
  });

  it('points du radar : premier axe en haut, puis sens des aiguilles d’une montre', () => {
    assert.deepEqual(radarPoint(0, 10, 50, 50), [50, 40]);
    const [x, y] = radarPoint(1, 10, 50, 50);
    assert.ok(x > 50 && y < 50, 'deuxième axe en haut à droite');
  });
});

describe('niveau Facile / Moyen / Difficile', () => {
  it('par tiers de la bibliothèque ; sans profil : pas de niveau', () => {
    /** @param {number} v */
    const profile = (v) => ({
      difficulty: { speed: v, holds: v, jumps: v, irregular: v, range: v },
    });
    const songs = [
      profile(1),
      profile(2),
      profile(3),
      profile(4),
      profile(5),
      profile(6),
      { difficulty: null },
    ];
    assert.deepEqual(
      withDifficultyLevels(songs).map((s) => s.difficultyLevel),
      ['easy', 'easy', 'medium', 'medium', 'hard', 'hard', null],
    );
  });
});
