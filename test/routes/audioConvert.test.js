// @ts-check
import assert from 'node:assert/strict';
import path from 'node:path';
import { describe, it } from 'node:test';
import { createApp } from '../../src/app.js';
import { loadConfig } from '../../src/config/index.js';
import { createCatalog } from '../../src/services/catalogService.js';
import { createFacetImages } from '../../src/services/facetImageService.js';
import { createFakeFfmpeg } from '../helpers/fakeFfmpeg.js';
import { request } from '../helpers/httpClient.js';
import { createSongLibrary } from '../helpers/songLibrary.js';

const silentLogger = { info() {}, warn() {}, error() {} };

/** @param {NodeJS.ProcessEnv} env */
async function setup(env) {
  const library = await createSongLibrary({
    'lib/s/a.txt': '#TITLE:T\n#ARTIST:A\n#MP3:a.ogg\n#BPM:300\n: 0 1 0 la\nE\n',
    'lib/s/a.ogg': 'OGG',
  });
  const catalog = createCatalog({ songDir: path.join(library.root, 'lib'), logger: silentLogger });
  await catalog.load();
  const server = createApp(loadConfig({ ...env, BACKUP_DIR: path.join(library.root, 'backups') }), {
    catalog,
    facetImages: createFacetImages({ dir: null, logger: silentLogger }),
    ffmpeg: createFakeFfmpeg(),
  }).listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  const { port } = /** @type {import('node:net').AddressInfo} */ (server.address());
  const [song] = catalog.getSongs();
  return {
    song,
    /** @param {unknown} body */
    post: (body) =>
      request(`http://127.0.0.1:${port}`, `/api/songs/${song.id}/convert-audio`, {
        method: 'POST',
        headers: { 'x-usm-request': '1' },
        body,
      }),
    close: async () => {
      await new Promise((resolve) => server.close(resolve));
      await library.cleanup();
    },
  };
}

describe('POST /api/songs/:id/convert-audio', () => {
  it('simulation puis conversion ; corps invalide : 400', async () => {
    const app = await setup({});
    try {
      const dry = await app.post({ expectedModifiedAt: app.song.modifiedAt, dryRun: true });
      assert.equal(dry.status, 200);
      assert.equal(dry.json.data.plan.to, 'a.mp3');
      const done = await app.post({ expectedModifiedAt: app.song.modifiedAt });
      assert.equal(done.status, 200);
      assert.equal(done.json.data.song.files.audio, 'a.mp3');
      assert.equal((await app.post({})).status, 400);
    } finally {
      await app.close();
    }
  });

  it('lecture publique : 403', async () => {
    const app = await setup({ WRITE_KEY: 'ecriture-123456', TRUST_LOCALHOST: 'false' });
    try {
      assert.equal((await app.post({ expectedModifiedAt: app.song.modifiedAt })).status, 403);
    } finally {
      await app.close();
    }
  });
});
