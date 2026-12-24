// @ts-check
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  deletionOrder,
  formatSize,
  groupBackups,
  summarizeSelection,
} from '../../public/js/backupsCore.js';

/**
 * @param {string} path
 * @param {string} original
 * @param {object} [more]
 * @returns {import('../../public/js/api.js').BackupItem}
 */
const item = (path, original, more = {}) => ({
  path,
  original,
  kind: 'txt',
  date: 1,
  size: 10,
  files: 1,
  isLastCopy: false,
  isUsedByUndo: false,
  expected: 'x',
  ...more,
});

describe('groupBackups', () => {
  it('réunit les sauvegardes d’une même chanson, les plus lourdes d’abord', () => {
    const groups = groupBackups([
      item('1', 'A - B/a.txt', { date: 1 }),
      item('2', 'a - b/a.mp3', { date: 2, kind: 'audio' }),
      item('3', 'Pop/C - D/c.avi', { size: 500, kind: 'video' }),
      item('4', 'fete.upl', { kind: 'playlists' }),
      item('5', 'A - B', { kind: 'deleted', date: 3 }),
    ]);
    assert.deepEqual(
      groups.map(({ kind, name, size, items }) => [kind, name, size, items.map((i) => i.path)]),
      [
        ['song', 'Pop/C - D', 500, ['3']],
        ['song', 'A - B', 30, ['5', '2', '1']],
        ['playlists', '', 10, ['4']],
      ],
    );
  });

  it('à taille égale, trie les noms en suivant les nombres', () => {
    const names = ['Titre 10/a.txt', 'Titre 2/a.txt'].map((original) => item(original, original));
    assert.deepEqual(
      groupBackups(names).map((g) => g.name),
      ['Titre 2', 'Titre 10'],
    );
  });

  it('une chanson à la racine de la bibliothèque a son propre groupe', () => {
    assert.deepEqual(
      groupBackups([item('1', 'a.txt')]).map(({ kind, name }) => [kind, name]),
      [['root', '']],
    );
  });
});

describe('summarizeSelection', () => {
  it('compte les fichiers, la place et les seules copies cochés', () => {
    const items = [
      item('1', 'a.txt', { isLastCopy: true }),
      item('2', 'A - B', { kind: 'deleted', files: 4, size: 90, isLastCopy: true }),
      item('3', 'a.txt'),
    ];
    assert.deepEqual(summarizeSelection(items, new Set(['1', '2'])), {
      items: 2,
      files: 5,
      size: 100,
      lastCopies: 2,
    });
  });
});

describe('deletionOrder', () => {
  it('va de la plus ancienne à la plus récente, sans modifier la liste', () => {
    const items = [item('b', 'a', { date: 2 }), item('a', 'a', { date: 1 })];
    assert.deepEqual(
      deletionOrder(items).map((i) => i.path),
      ['a', 'b'],
    );
    assert.equal(items[0].path, 'b');
  });
});

describe('formatSize', () => {
  it('choisit l’unité et suit la langue', () => {
    const plain = (/** @type {string} */ s) => s.replace(/\s/g, ' ');
    assert.equal(plain(formatSize(18_400_000_000, 'fr')), '18,4 Go');
    assert.equal(plain(formatSize(2_500_000, 'en')), '2.5 MB');
    assert.equal(plain(formatSize(1_500, 'fr')), '1,5 ko');
    assert.equal(plain(formatSize(500, 'en')), '0.5 kB');
    assert.equal(plain(formatSize(3, 'en')), '0.1 kB'); // jamais « 0 » pour un fichier non vide
    assert.equal(plain(formatSize(0, 'en')), '0 kB');
  });
});
