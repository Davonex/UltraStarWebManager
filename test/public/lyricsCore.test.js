// @ts-check
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  activeLineIndex,
  formatOffset,
  formatSecondsOffset,
  lyricsTrack,
  shiftedGap,
  shiftedVideoGap,
  syllableState,
} from '../../public/js/lyricsCore.js';

describe('vue Paroles', () => {
  const lines = [
    { start: 1, end: 2 },
    { start: 3, end: 4 },
    { start: 6, end: 7 },
  ];

  it('phrase en cours : la dernière commencée, -1 avant la première', () => {
    assert.equal(activeLineIndex(lines, 0.5), -1);
    assert.equal(activeLineIndex(lines, 1), 0);
    assert.equal(activeLineIndex(lines, 2.5), 0, 'entre deux phrases : la précédente reste');
    assert.equal(activeLineIndex(lines, 5), 1);
    assert.equal(activeLineIndex(lines, 99), 2);
    assert.equal(activeLineIndex([], 1), -1);
  });

  it('syllabe chantée, en cours ou à venir', () => {
    const syllable = { start: 1, end: 1.5 };
    assert.equal(syllableState(syllable, 0.9), 'upcoming');
    assert.equal(syllableState(syllable, 1), 'active');
    assert.equal(syllableState(syllable, 1.5), 'sung');
  });

  it('nouveau GAP et affichage du décalage', () => {
    assert.equal(shiftedGap(1000, 50), 1050);
    assert.equal(shiftedGap(30, -50), 0, 'jamais négatif');
    assert.equal(formatOffset(50), '+50 ms');
    assert.equal(formatOffset(-120), '−120 ms');
    assert.equal(formatOffset(0), '0 ms');
  });
});

describe('décalage de la vidéo', () => {
  it('nouveau VIDEOGAP (négatif possible, arrondi à la ms) et affichage', () => {
    assert.equal(shiftedVideoGap(1.2, 0.3), 1.5);
    assert.equal(shiftedVideoGap(0.1, -0.5), -0.4);
    assert.equal(formatSecondsOffset(0.4, 'fr'), '+0,4 s');
    assert.equal(formatSecondsOffset(-1.5, 'en'), '−1.5 s');
    assert.equal(formatSecondsOffset(0, 'fr'), '0 s');
  });
});

describe('vue Paroles — piste jouée', () => {
  const withInstrumental = { files: { instrumental: 'A - B [INSTR].mp3' } };
  const without = { files: { instrumental: null } };

  it('instrumental seulement si demandé et si la chanson en a une', () => {
    assert.equal(lyricsTrack(withInstrumental, true), 'instrumental');
    assert.equal(lyricsTrack(withInstrumental, false), 'audio');
    assert.equal(lyricsTrack(without, true), 'audio');
    assert.equal(lyricsTrack({ files: {} }, true), 'audio');
  });
});
