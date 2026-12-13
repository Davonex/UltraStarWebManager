// @ts-check
import assert from 'node:assert/strict';
import { access, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { describe, it } from 'node:test';
import { createCatalog } from '../../src/services/catalogService.js';
import { createInstrumentalMerger } from '../../src/services/instrumentalMergeService.js';
import { createSongEditor, SongEditError } from '../../src/services/songEditService.js';
import { createSongLibrary, songTxt } from '../helpers/songLibrary.js';

const BODY = ': 0 5 9 You\n: 6 5 4  won’t\n- 59\n: 61 3 1  le\nE\n';
const NORMAL = songTxt({ TITLE: 'Jimmy', ARTIST: 'Cats', MP3: 'A.mp3', BPM: '300' }, BODY);
const INSTRU = songTxt(
  { TITLE: 'Jimmy (Instrumental)', ARTIST: 'Cats', MP3: 'A (instru).mp3', BPM: '300' },
  BODY.replace(' le\n', ' la\n'),
);
const MP3 = Buffer.from('ID3 instru');

/**
 * Bibliothèque temporaire, catalogue, éditeur et service.
 * @param {Record<string, string | Buffer>} files  Fichiers sous lib/.
 * @param {{ deleteFile?: any, wrapCatalog?: (catalog: any) => any }} [options]
 */
async function setup(files, options = {}) {
  const dir = await createSongLibrary(
    Object.fromEntries(Object.entries(files).map(([name, content]) => [`lib/${name}`, content])),
  );
  const warnings = [];
  const logger = { info() {}, warn: (/** @type {string} */ m) => warnings.push(m), error() {} };
  const catalog = createCatalog({ songDir: path.join(dir.root, 'lib'), logger });
  await catalog.load();
  const backupDir = path.join(dir.root, 'backups');
  const editor = createSongEditor({ catalog, backupDir, logger });
  const merger = createInstrumentalMerger({
    catalog: options.wrapCatalog ? options.wrapCatalog(catalog) : catalog,
    editor,
    backupDir,
    logger,
    ...(options.deleteFile ? { deleteFile: options.deleteFile } : {}),
  });
  /** @param {string} name */
  const songOf = (name) => {
    const song = catalog.getSongs().find((s) => s.txtFile === name);
    assert.ok(song, name);
    return song;
  };
  /** @param {string} relative */
  const file = (relative) => path.join(dir.root, 'lib', relative);
  /** Requête de fusion de la paire A (instru) → A, avec les dates actuelles du catalogue. */
  const request = () => ({
    id: songOf('A (instru).txt').id,
    expectedModifiedAt: songOf('A (instru).txt').modifiedAt,
    targetId: songOf('A.txt').id,
    targetExpectedModifiedAt: songOf('A.txt').modifiedAt,
  });
  return { dir, catalog, merger, songOf, file, request, backupDir, warnings };
}

const PAIR = { 'A/A.txt': NORMAL, 'A/A (instru).txt': INSTRU, 'A/A (instru).mp3': MP3 };

describe('instrumentalMergeService', () => {
  it('liste les paires d’un dossier avec leurs identifiants et dates', async () => {
    const app = await setup(PAIR);
    try {
      const candidates = await app.merger.listCandidates();
      assert.equal(candidates.length, 1);
      const [item] = candidates;
      assert.equal(item.id, app.songOf('A (instru).txt').id);
      assert.equal(item.targetId, app.songOf('A.txt').id);
      assert.equal(item.modifiedAt, app.songOf('A (instru).txt').modifiedAt);
      assert.equal(item.targetModifiedAt, app.songOf('A.txt').modifiedAt);
      assert.equal(item.folder, 'A');
      assert.equal(item.lyricDiffs.length, 1);
      assert.equal(item.blocked, undefined);
    } finally {
      await app.dir.cleanup();
    }
  });

  it('ignore les dossiers sans .txt instru', async () => {
    const app = await setup({ 'B/B.txt': NORMAL });
    try {
      assert.deepEqual(await app.merger.listCandidates(), []);
    } finally {
      await app.dir.cleanup();
    }
  });

  it('fusionne : #INSTRUMENTAL ajouté, .txt instru sauvegardé puis effacé, MP3 intact', async () => {
    const app = await setup(PAIR);
    try {
      const instruId = app.songOf('A (instru).txt').id;
      const { backups } = await app.merger.merge(app.request());
      assert.match(
        await readFile(app.file('A/A.txt'), 'utf8'),
        /\n#INSTRUMENTAL:A \(instru\)\.mp3\n/,
      );
      await assert.rejects(access(app.file('A/A (instru).txt')), { code: 'ENOENT' });
      assert.deepEqual(await readFile(app.file('A/A (instru).mp3')), MP3);
      assert.equal(backups.length, 2);
      for (const backup of backups) await access(path.join(app.backupDir, backup));
      assert.equal(app.catalog.getSong(instruId), undefined);
      assert.deepEqual(
        app.catalog.getSongs().map((s) => s.txtFile),
        ['A.txt'],
      );
    } finally {
      await app.dir.cleanup();
    }
  });

  it('refuse si un des deux fichiers a changé', async () => {
    const app = await setup(PAIR);
    try {
      const request = { ...app.request(), targetExpectedModifiedAt: 1 };
      await assert.rejects(
        app.merger.merge(request),
        (error) => error instanceof SongEditError && error.code === 'SONG_CHANGED',
      );
      assert.equal(await readFile(app.file('A/A.txt'), 'utf8'), NORMAL);
      await access(app.file('A/A (instru).txt'));
    } finally {
      await app.dir.cleanup();
    }
  });

  it('refuse une paire devenue non fusionnable', async () => {
    const app = await setup(PAIR);
    try {
      await writeFile(app.file('A/A (instru).txt'), INSTRU.replace(': 61 3 1', ': 61 3 2'));
      await app.catalog.load();
      await assert.rejects(
        app.merger.merge(app.request()),
        (error) => error instanceof SongEditError && error.code === 'NOTES_DIFFER',
      );
      await access(app.file('A/A (instru).txt'));
    } finally {
      await app.dir.cleanup();
    }
  });

  it('nom non encodable : erreur, rien effacé', async () => {
    const cp1252 = Buffer.from(NORMAL.replace('Cats', 'Été'), 'latin1');
    const instru = INSTRU.replace('A (instru).mp3', 'A 😀 (instru).mp3');
    const app = await setup({
      'A/A.txt': cp1252,
      'A/A (instru).txt': instru,
      'A/A 😀 (instru).mp3': MP3,
    });
    try {
      await assert.rejects(
        app.merger.merge(app.request()),
        (error) => error instanceof SongEditError && error.code === 'UNENCODABLE_CHARACTER',
      );
      assert.deepEqual(await readFile(app.file('A/A.txt')), cp1252);
      assert.equal(await readFile(app.file('A/A (instru).txt'), 'utf8'), instru);
    } finally {
      await app.dir.cleanup();
    }
  });

  it('effacement impossible : rejouable en « effacer seulement »', async () => {
    let isLocked = true;
    /** @param {Parameters<typeof import('../../src/services/fileWriter.js').deleteFileWithBackup>[0]} options */
    const deleteFile = async (options) => {
      if (isLocked) throw Object.assign(new Error('busy'), { code: 'EBUSY' });
      await rm(options.file);
      return 'sauvegarde.txt';
    };
    const app = await setup(PAIR, { deleteFile });
    try {
      await assert.rejects(
        app.merger.merge(app.request()),
        (error) => error instanceof SongEditError && error.code === 'DELETE_FAILED',
      );
      assert.match(await readFile(app.file('A/A.txt'), 'utf8'), /#INSTRUMENTAL:/);
      await access(app.file('A/A (instru).txt'));

      const [item] = await app.merger.listCandidates();
      assert.equal(item.addsHeader, false);
      assert.equal(item.blocked, undefined);

      isLocked = false;
      const { backups } = await app.merger.merge(app.request());
      assert.deepEqual(backups, ['sauvegarde.txt']);
      await assert.rejects(access(app.file('A/A (instru).txt')), { code: 'ENOENT' });
    } finally {
      await app.dir.cleanup();
    }
  });

  it('relecture du catalogue en échec après effacement : fusion annoncée réussie, journalisée', async () => {
    const app = await setup(PAIR, {
      wrapCatalog: (catalog) => ({
        ...catalog,
        replaceFolder: async () => {
          throw new Error('scan impossible');
        },
      }),
    });
    try {
      const { backups } = await app.merger.merge(app.request());
      assert.equal(backups.length, 2);
      await assert.rejects(access(app.file('A/A (instru).txt')), { code: 'ENOENT' });
      assert.equal(app.warnings.length, 1);
    } finally {
      await app.dir.cleanup();
    }
  });

  it('fichier illisible : bloqué READ_ERROR, journalisé', async () => {
    const app = await setup(PAIR);
    try {
      await rm(app.file('A/A (instru).txt'));
      const [item] = await app.merger.listCandidates();
      assert.equal(item.blocked, 'READ_ERROR');
      assert.equal(item.instruFile, 'A (instru).txt');
      assert.equal(app.warnings.length, 1);
      assert.deepEqual(await readdir(app.file('A')), ['A (instru).mp3', 'A.txt']);
    } finally {
      await app.dir.cleanup();
    }
  });
});
