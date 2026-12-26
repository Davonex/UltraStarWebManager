// @ts-check
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { encodeQr, formatBits, reedSolomonRemainder, versionBits } from '../../public/js/qrCode.js';

/**
 * Vérifie un motif de repérage 7 × 7 dont le coin haut-gauche est en (row, col).
 * @param {boolean[][]} matrix
 * @param {number} row
 * @param {number} col
 */
function assertFinder(matrix, row, col) {
  for (let r = 0; r < 7; r++) {
    for (let c = 0; c < 7; c++) {
      const ring = Math.max(Math.abs(r - 3), Math.abs(c - 3));
      assert.equal(matrix[row + r][col + c], ring !== 2, `repérage (${row + r}, ${col + c})`);
    }
  }
}

describe('reedSolomonRemainder', () => {
  it('calcule les codewords de correction de l’exemple 1-M de référence', () => {
    const data = [32, 91, 11, 120, 209, 114, 220, 77, 67, 64, 236, 17, 236, 17, 236, 17];
    assert.deepEqual(
      reedSolomonRemainder(data, 10),
      [196, 35, 39, 119, 235, 215, 231, 226, 93, 23],
    );
  });
});

describe('formatBits / versionBits', () => {
  it('donne les bits de format du niveau M (masques 0 et 5)', () => {
    assert.equal(formatBits(0), 0b101010000010010);
    assert.equal(formatBits(5), 0b100000011001110);
  });

  it('donne les bits de version 7', () => {
    assert.equal(versionBits(7), 0b000111110010010100);
  });
});

describe('encodeQr', () => {
  const url = 'http://192.168.1.10:3000/';

  it('choisit la version 2 (25 × 25) pour une adresse réseau de 25 octets', () => {
    const matrix = encodeQr(url);
    assert.equal(matrix.length, 25);
    for (const row of matrix) assert.equal(row.length, 25);
  });

  it('place les trois motifs de repérage aux coins', () => {
    const matrix = encodeQr(url);
    assertFinder(matrix, 0, 0);
    assertFinder(matrix, 0, 18);
    assertFinder(matrix, 18, 0);
  });

  it('place les lignes de synchronisation et le module sombre', () => {
    const matrix = encodeQr(url);
    for (let i = 8; i < 17; i++) {
      assert.equal(matrix[6][i], i % 2 === 0, `ligne 6, colonne ${i}`);
      assert.equal(matrix[i][6], i % 2 === 0, `colonne 6, ligne ${i}`);
    }
    assert.equal(matrix[4 * 2 + 9][8], true);
  });

  it('agrandit le symbole et ajoute un motif d’alignement pour un texte long', () => {
    const matrix = encodeQr(`http://example.test/${'a'.repeat(80)}`);
    const size = matrix.length;
    assert.equal(size, 41, 'version 6 pour 100 octets');
    // Motif d'alignement en bas à droite : centre (size - 7, size - 7), anneau blanc autour.
    const center = size - 7;
    assert.equal(matrix[center][center], true);
    assert.equal(matrix[center - 1][center], false);
    assert.equal(matrix[center - 2][center], true);
  });

  it('va jusqu’à la version 10 (57 × 57, bits de version) pour 213 octets', () => {
    const matrix = encodeQr('x'.repeat(213));
    assert.equal(matrix.length, 57);
    // Bits de version (v10 = 001010010011010011) : bloc 6 × 3 au-dessus du repérage bas-gauche,
    // bit i en (ligne size - 11 + i % 3, colonne ⌊i / 3⌋).
    const bits = versionBits(10);
    for (let i = 0; i < 18; i++) {
      assert.equal(matrix[57 - 11 + (i % 3)][Math.floor(i / 3)], ((bits >> i) & 1) === 1);
    }
  });

  it('refuse un texte trop long pour la version 10', () => {
    assert.throws(() => encodeQr('x'.repeat(300)), RangeError);
  });

  it('est déterministe', () => {
    assert.deepEqual(encodeQr(url), encodeQr(url));
  });

  it('compte les caractères accentués en octets UTF-8', () => {
    // 12 caractères mais 14 octets : tient tout juste en version 1 (14 octets max en M)
    assert.equal(encodeQr('chansons é ü').length, 21);
    assert.equal(encodeQr('chansons é üü').length, 25);
  });
});
