// @ts-check
import assert from 'node:assert/strict';
import { readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { createCatalog } from '../../src/services/catalogService.js';
import { renameWithRetry } from '../../src/services/fileWriter.js';
import { createSongDeleter } from '../../src/services/songDeleteService.js';
import { createSongLibrary, songTxt } from '../helpers/songLibrary.js';

const logger = { info() {}, warn() {}, error() {} };
const txt = (/** @type {string} */ title) =>
  songTxt({ TITLE: title, ARTIST: 'A', MP3: 'a.mp3', BPM: '300' });

describe('songDeleteService', () => {
  /** @type {Awaited<ReturnType<typeof createSongLibrary>>} */
  let library;
  /** @type {import('../../src/services/catalogService.js').Catalog} */
  let catalog;
  /** @type {string} */
  let songDir;
  /** @type {string} */
  let backupDir;

  beforeEach(async () => {
    library = await createSongLibrary({
      'lib/racine.txt': txt('Racine'),
      'lib/Pop/A - B/solo.txt': txt('Solo'),
      'lib/Pop/A - B/duo.txt': txt('Duo'),
      'lib/Pop/A - B/a.mp3': 'musique',
      'lib/Pop/A - B/extra/notes.md': 'x',
      'lib/Pop/A - B2/voisin.txt': txt('Voisin'),
      'lib/Parent/p.txt': txt('Parent'),
      'lib/Parent/Enfant/e.txt': txt('Enfant'),
    });
    songDir = path.join(library.root, 'lib');
    backupDir = path.join(library.root, 'backups');
    catalog = createCatalog({ songDir, logger });
    await catalog.load();
  });
  afterEach(() => library.cleanup());

  /** @param {string} title */
  const idOf = (title) => catalog.getSongs().find((s) => s.title === title)?.id ?? '';
  const titles = () =>
    catalog
      .getSongs()
      .map((s) => s.title)
      .sort();

  it('la simulation décrit le dossier sans rien supprimer', async () => {
    const plan = await createSongDeleter({ catalog, backupDir, logger }).preview(idOf('Solo'));
    assert.deepEqual(plan.files.map((f) => f.name).sort(), [
      'a.mp3',
      'duo.txt',
      'extra/notes.md',
      'solo.txt',
    ]);
    assert.deepEqual(
      plan.otherSongs.map((s) => s.title),
      ['Duo'],
    );
    assert.equal(plan.folderBlocked, null);
    assert.equal(titles().length, 6);
    assert.equal((await readdir(path.join(songDir, 'Pop/A - B'))).length, 4);
  });

  it('chanson seule : le .txt est sauvegardé puis effacé, le reste est conservé', async () => {
    const deleter = createSongDeleter({ catalog, backupDir, logger });
    const { expected } = await deleter.preview(idOf('Solo'));
    const { backup } = await deleter.apply(idOf('Solo'), { scope: 'song', expected });
    assert.equal(await readFile(path.join(backupDir, backup), 'utf8'), txt('Solo'));
    assert.deepEqual((await readdir(path.join(songDir, 'Pop/A - B'))).sort(), [
      'a.mp3',
      'duo.txt',
      'extra',
    ]);
    assert.deepEqual(titles(), ['Duo', 'Enfant', 'Parent', 'Racine', 'Voisin']);
  });

  it('dossier : déplacé en entier dans les sauvegardes, les dossiers voisins restent', async () => {
    const deleter = createSongDeleter({ catalog, backupDir, logger });
    const { expected } = await deleter.preview(idOf('Solo'));
    const { backup } = await deleter.apply(idOf('Solo'), { scope: 'folder', expected });
    assert.match(backup, /^deleted\/Pop\/A - B\./);
    assert.equal(await readFile(path.join(backupDir, backup, 'a.mp3'), 'utf8'), 'musique');
    assert.equal(await readFile(path.join(backupDir, backup, 'extra/notes.md'), 'utf8'), 'x');
    assert.deepEqual(await readdir(path.join(songDir, 'Pop')), ['A - B2']);
    assert.deepEqual(titles(), ['Enfant', 'Parent', 'Racine', 'Voisin']);
    assert.equal(catalog.getStatus().count, 4);
  });

  it('sauvegardes sur un autre disque : copie, puis effacement', async () => {
    /** @type {typeof renameWithRetry} */
    const move = async (from, to) => {
      if (to.startsWith(backupDir)) throw Object.assign(new Error('EXDEV'), { code: 'EXDEV' });
      await renameWithRetry(from, to);
    };
    const deleter = createSongDeleter({ catalog, backupDir, logger, move });
    const { expected } = await deleter.preview(idOf('Solo'));
    const { backup } = await deleter.apply(idOf('Solo'), { scope: 'folder', expected });
    assert.equal(await readFile(path.join(backupDir, backup, 'a.mp3'), 'utf8'), 'musique');
    assert.deepEqual(await readdir(path.join(songDir, 'Pop')), ['A - B2']);
  });

  it('dossier verrouillé : erreur, rien n’est supprimé', async () => {
    const move = async () => {
      throw Object.assign(new Error('EPERM'), { code: 'EPERM' });
    };
    const deleter = createSongDeleter({ catalog, backupDir, logger, move });
    const { expected } = await deleter.preview(idOf('Solo'));
    await assert.rejects(deleter.apply(idOf('Solo'), { scope: 'folder', expected }), {
      code: 'EPERM',
    });
    assert.equal((await readdir(path.join(songDir, 'Pop/A - B'))).length, 4);
    assert.equal(titles().length, 6);
  });

  it('refuse si le dossier a changé depuis la simulation', async () => {
    const deleter = createSongDeleter({ catalog, backupDir, logger });
    const { expected } = await deleter.preview(idOf('Solo'));
    await writeFile(path.join(songDir, 'Pop/A - B/nouveau.jpg'), '');
    await assert.rejects(deleter.apply(idOf('Solo'), { scope: 'folder', expected }), {
      code: 'FOLDER_CHANGED',
    });
  });

  it('refuse la racine de la bibliothèque et un dossier contenant d’autres chansons', async () => {
    const deleter = createSongDeleter({ catalog, backupDir, logger });
    for (const [title, reason, file] of [
      ['Racine', 'LIBRARY_ROOT', 'racine.txt'],
      ['Parent', 'NESTED_SONGS', 'p.txt'],
    ]) {
      const plan = await deleter.preview(idOf(title));
      assert.equal(plan.folderBlocked, reason);
      assert.deepEqual(
        plan.files.map((f) => f.name),
        [file],
      );
      await assert.rejects(
        deleter.apply(idOf(title), { scope: 'folder', expected: plan.expected }),
        { code: 'FOLDER_DELETE_REFUSED' },
      );
      await deleter.apply(idOf(title), { scope: 'song', expected: plan.expected });
    }
    assert.deepEqual(titles(), ['Duo', 'Enfant', 'Solo', 'Voisin']);
  });
});
