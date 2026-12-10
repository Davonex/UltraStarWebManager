// @ts-check
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { songDifficulty } from '../../src/parsers/songDifficulty.js';
import { parseLyrics } from '../../src/parsers/ultrastarLyrics.js';

// BPM 300 → un beat = 0,05 s ; GAP 0.
const HEADERS = { BPM: '300', GAP: '0' };

/**
 * Phrase de notes : [début, durée, hauteur] en beats, texte « la ».
 * @param {[number, number, number][]} notes
 * @param {string} [type]
 */
const phrase = (notes, type = ':') => notes.map(([b, l, p]) => `${type} ${b} ${l} ${p} la`);

describe('songDifficulty', () => {
  it('chanson régulière, sur une note : lente, sans saut ni irrégularité', () => {
    // 12 notes de 0,2 s toutes les 0,4 s, même hauteur.
    const notes = Array.from(
      { length: 12 },
      (_, i) => /** @type {[number, number, number]} */ ([i * 8, 4, 5]),
    );
    const profile = songDifficulty(parseLyrics([...phrase(notes), 'E'].join('\n'), HEADERS));
    assert.ok(profile);
    // 12 notes sur 4,6 s (de 0 à 4,6 s) ≈ 2,6 notes/s.
    assert.equal(profile.speed, 2.61);
    assert.deepEqual(
      [profile.holds, profile.jumps, profile.irregular, profile.range],
      [0, 0, 0, 0],
    );
  });

  it('sauts, notes tenues, rythme irrégulier et étendue sont mesurés', () => {
    const notes = /** @type {[number, number, number][]} */ ([
      [0, 2, 0],
      [2, 2, 12],
      [4, 30, 0], // tenue de 1,5 s
      [40, 2, 7],
      [41, 2, 0],
      [60, 2, 12],
      [62, 2, 0],
      [64, 2, 12],
      [70, 2, 0],
      [72, 25, 12], // tenue de 1,25 s
    ]);
    const profile = songDifficulty(parseLyrics([...phrase(notes), 'E'].join('\n'), HEADERS));
    assert.ok(profile);
    assert.ok(profile.jumps > 9, `sauts : ${profile.jumps}`);
    assert.ok(profile.holds > 0.6, `tenues : ${profile.holds}`);
    assert.ok(profile.irregular > 1, `irrégularité : ${profile.irregular}`);
    assert.equal(profile.range, 12);
  });

  it('freestyle et rap : leur hauteur ne compte pas ; trop peu de notes : pas de profil', () => {
    const rap = Array.from(
      { length: 12 },
      (_, i) => /** @type {[number, number, number]} */ ([i * 4, 2, i % 2 ? 20 : 0]),
    );
    const profile = songDifficulty(parseLyrics([...phrase(rap, 'R'), 'E'].join('\n'), HEADERS));
    assert.equal(profile?.jumps, 0);
    assert.equal(profile?.range, 0);
    assert.equal(songDifficulty(parseLyrics(': 0 2 1 a\nE', HEADERS)), null);
  });
});
