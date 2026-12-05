// @ts-check
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { parseLyrics } from '../../src/parsers/ultrastarLyrics.js';

// BPM 300 → un beat = 60 / 1200 = 0,05 s ; GAP 1000 ms.
const HEADERS = { BPM: '300', GAP: '1000' };

describe('parseLyrics', () => {
  it('temps de chaque syllabe, phrases, espaces et types de notes gardés', () => {
    const text = [
      '#TITLE:Dis-le moi',
      ': 0 4 5 Dis',
      ': 4 2 5 -le ',
      '* 8 4 7 moi',
      ': 12 2 7 ~',
      '- 20',
      'F 24 4 0 1,',
      'R 30 2 0  2',
      'E',
      ': 99 1 1 ignorée',
    ].join('\r\n');
    const { lines, bpm, gap, relative } = parseLyrics(text, HEADERS);
    assert.deepEqual([bpm, gap, relative], [300, 1000, false]);
    assert.equal(lines.length, 2);
    assert.deepEqual(
      lines[0].syllables.map((s) => [s.text, s.type]),
      [
        ['Dis', 'normal'],
        ['-le ', 'normal'],
        ['moi', 'golden'],
        ['~', 'normal'],
      ],
    );
    assert.equal(lines[0].syllables[0].start, 1);
    assert.ok(Math.abs(lines[0].syllables[0].end - 1.2) < 1e-9);
    assert.ok(Math.abs(lines[0].end - 1.7) < 1e-9);
    assert.deepEqual(
      lines[1].syllables.map((s) => [s.text, s.type]),
      [
        ['1,', 'freestyle'],
        [' 2', 'rap'],
      ],
    );
    assert.equal(lines[0].player, 0);
  });

  it('duo : phrases de P1 et P2 mêlées dans l’ordre du chant', () => {
    const text = ['P1', ': 0 2 1 A', '- 4', ': 20 2 1 C', 'P2', ': 10 2 1 B', 'E'].join('\n');
    const { lines } = parseLyrics(text, HEADERS);
    assert.deepEqual(
      lines.map((l) => [l.player, l.syllables[0].text]),
      [
        [1, 'A'],
        [2, 'B'],
        [1, 'C'],
      ],
    );
  });

  it('ancien mode relatif : chaque phrase repart de zéro', () => {
    const text = [': 0 2 1 a', '- 4 10', ': 0 2 1 b', '- 4', ': 2 2 1 c', 'E'].join('\n');
    const { lines, relative } = parseLyrics(text, { ...HEADERS, RELATIVE: 'yes' });
    assert.equal(relative, true);
    // b : 0 + 10 beats ; c : 2 + 10 + 4 = 16 beats.
    assert.deepEqual(
      lines.map((l) => Math.round((l.start - 1) / 0.05)),
      [0, 10, 16],
    );
  });

  it('sans BPM valide : aucune parole (pas de temps calculable) ; BPM décimal à virgule', () => {
    assert.deepEqual(parseLyrics(': 0 2 1 a\nE', { GAP: '0' }).lines, []);
    const { lines } = parseLyrics(': 4 2 1 a\nE', { BPM: '150,5', GAP: '0' });
    assert.ok(Math.abs(lines[0].start - (4 * 60) / (150.5 * 4)) < 1e-9);
  });
});
