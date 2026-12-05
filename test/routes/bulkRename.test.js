// @ts-check
import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { describe, it } from 'node:test';
import { createApp } from '../../src/app.js';
import { loadConfig } from '../../src/config/index.js';
import { createCatalog } from '../../src/services/catalogService.js';
import { createFacetImages } from '../../src/services/facetImageService.js';
import { request } from '../helpers/httpClient.js';
import { createSongLibrary, songTxt } from '../helpers/songLibrary.js';

const silentLogger = { info() {}, warn() {}, error() {} };

/** @param {NodeJS.ProcessEnv} env */
async function setup(env) {
  const library = await createSongLibrary({
    // Deux chansons mal nommées, une conforme.
    'lib/old/a.txt': songTxt({ TITLE: 'B', ARTIST: 'A', MP3: 'a.mp3', BPM: '300' }),
    'lib/old/a.mp3': '',
    'lib/zz/z.txt': songTxt({ TITLE: 'Zen', ARTIST: 'Zazie', MP3: 'z.mp3', BPM: '300' }),
    'lib/zz/z.mp3': '',
    'lib/Ok - Ok/Ok - Ok.txt': songTxt({
      TITLE: 'Ok',
      ARTIST: 'Ok',
      MP3: 'Ok - Ok.mp3',
      BPM: '300',
    }),
    'lib/Ok - Ok/Ok - Ok.mp3': '',
    // Même chanson une seconde fois, ailleurs : même nom cible que « old ».
    'lib/copie/c.txt': songTxt({ TITLE: 'B', ARTIST: 'A', MP3: 'c.mp3', BPM: '300' }),
    'lib/copie/c.mp3': '',
  });
  const songDir = path.join(library.root, 'lib');
  const catalog = createCatalog({ songDir, logger: silentLogger });
  await catalog.load();
  const config = loadConfig({
    ...env,
    SONG_DIR: songDir,
    BACKUP_DIR: path.join(library.root, 'backups'),
    SETTINGS_FILE: path.join(library.root, 'settings.json'),
  });
  const server = createApp(config, {
    catalog,
    facetImages: createFacetImages({ dir: null, logger: silentLogger }),
  }).listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  const { port } = /** @type {import('node:net').AddressInfo} */ (server.address());
  const base = `http://127.0.0.1:${port}`;
  return {
    songDir,
    /** @param {string} url @param {unknown} body */
    post: (url, body) =>
      request(base, url, { method: 'POST', headers: { 'x-usm-request': '1' }, body }),
    close: async () => {
      await new Promise((resolve) => server.close(resolve));
      await library.cleanup();
    },
  };
}

describe('POST /api/bulk/rename', () => {
  it('simulation, application par lot, puis annulation de chaque renommage', async () => {
    const app = await setup({});
    try {
      const sim = await app.post('/api/bulk/rename', { dryRun: true });
      assert.equal(sim.status, 200);
      const items = sim.json.data.items;
      // La chanson conforme n'est pas proposée.
      const byFolder = Object.fromEntries(
        items.map((/** @type {any} */ i) => [i.songFolder, [i.folder.to, i.blocked ?? null]]),
      );
      assert.deepEqual(Object.keys(byFolder).sort(), ['copie', 'old', 'zz']);
      assert.deepEqual(byFolder.zz, ['Zazie - Zen', null]);
      // « old » et « copie » prendraient le même dossier : une seule des deux est proposée.
      const blocked = ['old', 'copie'].filter((f) => byFolder[f][1] === 'RENAME_SAME_TARGET');
      assert.equal(blocked.length, 1);
      const [left] = blocked;
      // Rien n'est écrit par la simulation.
      assert.ok((await readdir(app.songDir)).includes('zz'));

      const ready = items.filter((/** @type {any} */ i) => !i.blocked);
      const applied = await app.post('/api/bulk/rename', {
        items: ready.map((/** @type {any} */ i) => ({ id: i.id, expected: i.expected })),
      });
      assert.equal(applied.status, 200);
      const results = applied.json.data.results;
      assert.deepEqual(
        results.map((/** @type {any} */ r) => r.status),
        ['converted', 'converted'],
      );
      assert.deepEqual(
        (await readdir(app.songDir)).sort(),
        ['A - B', 'Ok - Ok', 'Zazie - Zen', left].sort(),
      );
      assert.match(
        await readFile(path.join(app.songDir, 'Zazie - Zen', 'Zazie - Zen.txt'), 'utf8'),
        /#MP3:Zazie - Zen\.mp3/,
      );

      // Même lot rejoué : la simulation est périmée, rien n'est fait.
      const again = await app.post('/api/bulk/rename', {
        items: ready.map((/** @type {any} */ i) => ({ id: i.id, expected: i.expected })),
      });
      assert.deepEqual(
        again.json.data.results.map((/** @type {any} */ r) => r.status),
        ['error', 'error'],
      );

      for (const { journal } of results) {
        assert.equal((await app.post(`/api/renames/${journal}/undo`, {})).status, 200);
      }
      assert.deepEqual((await readdir(app.songDir)).sort(), ['Ok - Ok', 'copie', 'old', 'zz']);
    } finally {
      await app.close();
    }
  });

  it('requête invalide : 400', async () => {
    const app = await setup({});
    try {
      assert.equal((await app.post('/api/bulk/rename', {})).status, 400);
      assert.equal((await app.post('/api/bulk/rename', { items: [{ id: 'x' }] })).status, 400);
      const tooMany = Array.from({ length: 51 }, () => ({
        id: 'x',
        expected: { listing: 'l', txts: {} },
      }));
      assert.equal((await app.post('/api/bulk/rename', { items: tooMany })).status, 400);
    } finally {
      await app.close();
    }
  });

  it('sans connexion : 401 ; lecture seule : 403 ; rien n’est renommé', async () => {
    const app = await setup({ WRITE_KEY: 'ecriture-123456', TRUST_LOCALHOST: 'false' });
    try {
      assert.equal((await app.post('/api/bulk/rename', { dryRun: true })).status, 403);
      assert.ok((await readdir(app.songDir)).includes('zz'));
    } finally {
      await app.close();
    }
    const privateApp = await setup({
      READ_KEY: 'lecture-1234567',
      WRITE_KEY: 'ecriture-123456',
      TRUST_LOCALHOST: 'false',
    });
    try {
      assert.equal((await privateApp.post('/api/bulk/rename', { dryRun: true })).status, 401);
    } finally {
      await privateApp.close();
    }
  });
});
