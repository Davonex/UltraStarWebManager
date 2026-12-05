// @ts-check
import assert from 'node:assert/strict';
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
    'lib/Zazie - Zen/Zazie - Zen.txt': songTxt(
      { TITLE: 'Zen', ARTIST: 'Zazie', MP3: 'z.mp3', BPM: '300', GAP: '500' },
      ': 0 4 5 Zen\n- 6\n: 10 2 5 Ça va\nE\n',
    ),
  });
  const songDir = path.join(library.root, 'lib');
  const catalog = createCatalog({ songDir, logger: silentLogger });
  await catalog.load();
  const config = loadConfig({ ...env, SONG_DIR: songDir });
  const server = createApp(config, {
    catalog,
    facetImages: createFacetImages({ dir: null, logger: silentLogger }),
  }).listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  const { port } = /** @type {import('node:net').AddressInfo} */ (server.address());
  return {
    songId: () => catalog.getSongs()[0].id,
    /** @param {string} url */
    get: (url) => request(`http://127.0.0.1:${port}`, url, { method: 'GET' }),
    close: async () => {
      await new Promise((resolve) => server.close(resolve));
      await library.cleanup();
    },
  };
}

describe('GET /api/songs/:id/lyrics', () => {
  it('phrases et temps de chaque syllabe ; chanson inconnue : 404', async () => {
    const app = await setup({});
    try {
      const res = await app.get(`/api/songs/${app.songId()}/lyrics`);
      assert.equal(res.status, 200);
      const { lines, bpm, gap } = res.json.data;
      assert.deepEqual([bpm, gap], [300, 500]);
      assert.deepEqual(
        lines.map((/** @type {any} */ l) => [
          l.start,
          l.syllables.map((/** @type {any} */ s) => s.text),
        ]),
        [
          [0.5, ['Zen']],
          [1, ['Ça va']],
        ],
      );
      assert.equal((await app.get('/api/songs/inconnue/lyrics')).status, 404);
    } finally {
      await app.close();
    }
  });

  it('lecture protégée par une clé : 401 sans connexion', async () => {
    const app = await setup({
      READ_KEY: 'lecture-1234567',
      WRITE_KEY: 'ecriture-123456',
      TRUST_LOCALHOST: 'false',
    });
    try {
      assert.equal((await app.get(`/api/songs/${app.songId()}/lyrics`)).status, 401);
    } finally {
      await app.close();
    }
  });
});
