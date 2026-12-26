// @ts-check
import assert from 'node:assert/strict';
import { readdir } from 'node:fs/promises';
import path from 'node:path';
import { describe, it } from 'node:test';
import { createApp } from '../../src/app.js';
import { loadConfig } from '../../src/config/index.js';
import { createCatalog } from '../../src/services/catalogService.js';
import { createFacetImages } from '../../src/services/facetImageService.js';
import { request, sessionCookie } from '../helpers/httpClient.js';
import { createSongLibrary, songTxt } from '../helpers/songLibrary.js';

const silentLogger = { info() {}, warn() {}, error() {} };

/** @param {NodeJS.ProcessEnv} env */
async function setup(env) {
  const library = await createSongLibrary({
    'lib/A - B/a.txt': songTxt({ TITLE: 'B', ARTIST: 'A', MP3: 'a.mp3', BPM: '300' }),
    'lib/A - B/a.mp3': '',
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
    base,
    songDir,
    url: `/api/songs/${catalog.getSongs()[0].id}/delete`,
    /** @param {string} url @param {unknown} body @param {Record<string, string>} [headers] */
    post: (url, body, headers = {}) =>
      request(base, url, { method: 'POST', headers: { 'x-usm-request': '1', ...headers }, body }),
    close: async () => {
      await new Promise((resolve) => server.close(resolve));
      await library.cleanup();
    },
  };
}

describe('POST /api/songs/:id/delete', () => {
  it('simulation, puis suppression du dossier', async () => {
    const app = await setup({});
    try {
      const preview = await app.post(app.url, { dryRun: true });
      assert.equal(preview.status, 200);
      assert.equal(preview.json.data.files.length, 2);
      assert.deepEqual(await readdir(app.songDir), ['A - B']);

      const { expected } = preview.json.data;
      const stale = await app.post(app.url, { scope: 'folder', expected: 'autre' });
      assert.equal(stale.status, 409);
      const done = await app.post(app.url, { scope: 'folder', expected });
      assert.equal(done.status, 200);
      assert.match(done.json.data.backup, /^deleted\/A - B\./);
      assert.deepEqual(await readdir(app.songDir), []);
      assert.equal((await app.post(app.url, { dryRun: true })).status, 404);
    } finally {
      await app.close();
    }
  });

  it('requête invalide → 400, rien n’est supprimé', async () => {
    const app = await setup({});
    try {
      for (const body of [
        {},
        { dryRun: false, scope: 'folder', expected: 'x' },
        { scope: 'tout', expected: 'x' },
        { scope: 'folder' },
      ]) {
        assert.equal((await app.post(app.url, body)).status, 400, JSON.stringify(body));
      }
      assert.deepEqual(await readdir(app.songDir), ['A - B']);
    } finally {
      await app.close();
    }
  });

  it('réservé au niveau admin : 401 sans connexion, 403 en écriture', async () => {
    const app = await setup({
      READ_KEY: 'lecture-1234567',
      WRITE_KEY: 'ecriture-123456',
      TRUST_LOCALHOST: 'false',
    });
    try {
      assert.equal((await app.post(app.url, { dryRun: true })).status, 401);
      const login = await app.post('/api/auth/login', { key: 'ecriture-123456' });
      const cookie = sessionCookie(login.headers);
      assert.equal((await app.post(app.url, { dryRun: true }, { cookie })).status, 403);
    } finally {
      await app.close();
    }
  });
});
