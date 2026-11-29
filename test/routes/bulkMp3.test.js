// @ts-check
import assert from 'node:assert/strict';
import { access, readFile } from 'node:fs/promises';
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
    // Duo : deux .txt pour la même musique OGG → une seule ligne, les deux .txt mis à jour.
    'lib/duo/solo.txt': '#TITLE:T\n#ARTIST:A\n#MP3:a.ogg\n#BPM:300\n: 0 1 0 la\nE\n',
    'lib/duo/duet.txt': '#TITLE:T [DUET]\n#ARTIST:A\n#MP3:a.ogg\n#BPM:300\nP1\n: 0 1 0 la\nE\n',
    'lib/duo/a.ogg': 'OGG',
    'lib/m4a/b.txt': '#TITLE:U\n#ARTIST:B\n#AUDIO:b.m4a\n#BPM:300\n: 0 1 0 la\nE\n',
    'lib/m4a/b.m4a': 'M4A',
    'lib/ok/c.txt': '#TITLE:V\n#ARTIST:C\n#MP3:c.mp3\n#BPM:300\n: 0 1 0 la\nE\n',
    'lib/ok/c.mp3': Buffer.concat([Buffer.from('ID3'), Buffer.alloc(100)]),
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
  const base = `http://127.0.0.1:${port}`;
  const headers = { 'x-usm-request': '1' };
  return {
    library,
    /** @param {unknown} body */
    post: (body) => request(base, '/api/bulk/convert-mp3', { method: 'POST', headers, body }),
    get: () => request(base, '/api/bulk/convert-mp3', { headers }),
    close: async () => {
      await new Promise((resolve) => server.close(resolve));
      await library.cleanup();
    },
  };
}

describe('POST /api/bulk/convert-mp3', () => {
  it('simulation (musique partagée comptée une fois) puis lot en tâche de fond', async () => {
    const app = await setup({});
    try {
      const dry = await app.post({ dryRun: true });
      assert.equal(dry.status, 200);
      const items = dry.json.data.items;
      assert.deepEqual(
        items.map((/** @type {any} */ i) => [i.format, i.target, i.sharedBy]).sort(),
        [
          ['M4A', 'b.mp3', 1],
          ['OGG', 'a.mp3', 2],
        ],
      );
      const started = await app.post({
        items: items.map((/** @type {any} */ i) => ({
          id: i.id,
          expectedModifiedAt: i.modifiedAt,
        })),
      });
      assert.equal(started.status, 202);
      /** @type {any} */
      let batch = started.json.data.batch;
      for (let i = 0; i < 50 && batch.state === 'running'; i++) {
        await new Promise((resolve) => setTimeout(resolve, 20));
        batch = (await app.get()).json.data.batch;
      }
      assert.equal(batch.state, 'done');
      assert.deepEqual(
        batch.items.map((/** @type {any} */ i) => i.status),
        ['converted', 'converted'],
      );
      const root = path.join(app.library.root, 'lib');
      await access(path.join(root, 'duo/a.mp3'));
      assert.match(await readFile(path.join(root, 'duo/duet.txt'), 'utf8'), /#MP3:a\.mp3/);
      assert.match(await readFile(path.join(root, 'm4a/b.txt'), 'utf8'), /#AUDIO:b\.mp3/);
      assert.deepEqual((await app.post({ dryRun: true })).json.data.items, []);
      assert.equal((await app.post({ items: [] })).status, 400);
    } finally {
      await app.close();
    }
  });

  it('lecture publique : 403', async () => {
    const app = await setup({ WRITE_KEY: 'ecriture-123456', TRUST_LOCALHOST: 'false' });
    try {
      assert.equal((await app.post({ dryRun: true })).status, 403);
      assert.equal((await app.get()).status, 403);
    } finally {
      await app.close();
    }
  });
});
