// @ts-check
import assert from 'node:assert/strict';
import path from 'node:path';
import { describe, it } from 'node:test';
import { createApp } from '../../src/app.js';
import { loadConfig } from '../../src/config/index.js';
import { createCatalog } from '../../src/services/catalogService.js';
import { createDiscogs } from '../../src/services/discogsService.js';
import { createFacetImages } from '../../src/services/facetImageService.js';
import { request } from '../helpers/httpClient.js';
import { createSongLibrary } from '../helpers/songLibrary.js';

const silentLogger = { info() {}, warn() {}, error() {} };
const TXT = '#TITLE:Zen [DUET]\r\n#ARTIST:Zazie\r\n#MP3:a.mp3\r\n#BPM:300\r\n: 0 1 0 la\r\nE\r\n';

/** @type {typeof fetch} */
const fakeFetch = async (input) => {
  const url = String(input);
  if (url.includes('database/search')) {
    return new Response(
      JSON.stringify({ results: [{ type: 'master', id: 42, title: 'Zazie - Zen', year: '1995' }] }),
    );
  }
  if (url.endsWith('masters/42')) {
    return new Response(
      JSON.stringify({
        year: 1995,
        artists: [{ name: 'Zazie' }],
        styles: ['Chanson'],
        genres: ['Pop'],
        tracklist: [{ type_: 'track', title: 'Zen' }],
      }),
    );
  }
  return new Response('{}', { status: 404 });
};

/**
 * @param {NodeJS.ProcessEnv} env
 * @param {string | null} token
 */
async function setup(env, token = 'jeton') {
  const library = await createSongLibrary({ 'lib/zen/a.txt': TXT });
  const catalog = createCatalog({ songDir: path.join(library.root, 'lib'), logger: silentLogger });
  await catalog.load();
  const server = createApp(loadConfig({ ...env, BACKUP_DIR: path.join(library.root, 'backups') }), {
    catalog,
    facetImages: createFacetImages({ dir: null, logger: silentLogger }),
    discogs: createDiscogs({ token, fetch: fakeFetch, minIntervalMs: 0, logger: silentLogger }),
  }).listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  const { port } = /** @type {import('node:net').AddressInfo} */ (server.address());
  const song = catalog.getSongs()[0];
  return {
    /** @param {string} suffix */
    get: (suffix) =>
      request(`http://127.0.0.1:${port}`, `/api/songs/${song.id}/discogs${suffix}`, {
        headers: { 'x-usm-request': '1' },
      }),
    close: async () => {
      await new Promise((resolve) => server.close(resolve));
      await library.cleanup();
    },
  };
}

describe('GET /api/songs/:id/discogs', () => {
  it('recherche puis proposition (marque de duo gardée)', async () => {
    const app = await setup({});
    try {
      const search = await app.get('');
      assert.equal(search.status, 200);
      assert.deepEqual(
        search.json.data.candidates.map((/** @type {any} */ c) => c.id),
        ['master:42'],
      );
      const suggestion = await app.get('/master:42');
      assert.equal(suggestion.status, 200);
      assert.deepEqual(suggestion.json.data.suggestion, {
        artist: 'Zazie',
        title: 'Zen [DUET]',
        year: 1995,
        languages: [],
        genres: ['Chanson', 'Pop'],
        cover: null,
      });
      assert.equal((await app.get('/artist:42')).status, 400);
    } finally {
      await app.close();
    }
  });

  it('sans DISCOGS_TOKEN : 503 DISCOGS_NOT_CONFIGURED', async () => {
    const app = await setup({}, null);
    try {
      const res = await app.get('');
      assert.equal(res.status, 503);
      assert.equal(res.json.error.code, 'DISCOGS_NOT_CONFIGURED');
    } finally {
      await app.close();
    }
  });

  it('lecture publique : 403', async () => {
    const app = await setup({ WRITE_KEY: 'ecriture-123456', TRUST_LOCALHOST: 'false' });
    try {
      assert.equal((await app.get('')).status, 403);
    } finally {
      await app.close();
    }
  });
});
