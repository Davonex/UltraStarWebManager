// @ts-check
import assert from 'node:assert/strict';
import path from 'node:path';
import { describe, it } from 'node:test';
import { createApp } from '../../src/app.js';
import { loadConfig } from '../../src/config/index.js';
import { createCatalog } from '../../src/services/catalogService.js';
import { createFacetImages } from '../../src/services/facetImageService.js';
import { createFakeFfmpeg } from '../helpers/fakeFfmpeg.js';
import { createFakeMvsep } from '../helpers/fakeMvsep.js';
import { request } from '../helpers/httpClient.js';
import { createSongLibrary, songTxt } from '../helpers/songLibrary.js';

const silentLogger = { info() {}, warn() {}, error() {} };
const TOKEN = 'cle-mvsep-secrete';

/**
 * @param {NodeJS.ProcessEnv} [env]
 * @param {Parameters<typeof createFakeMvsep>[0]} [mvsepOptions]
 */
async function setup(env = {}, mvsepOptions = {}) {
  const library = await createSongLibrary({
    'lib/s/a.txt': songTxt({ TITLE: 'T', ARTIST: 'A', MP3: 'a.mp3', BPM: '300' }),
    'lib/s/a.mp3': 'musique',
  });
  const catalog = createCatalog({ songDir: path.join(library.root, 'lib'), logger: silentLogger });
  await catalog.load();
  const config = loadConfig({
    ...env,
    MVSEP_TOKEN: TOKEN,
    BACKUP_DIR: path.join(library.root, 'backups'),
    SETTINGS_FILE: path.join(library.root, 'settings.json'),
  });
  const mvsep = createFakeMvsep(mvsepOptions);
  const server = createApp(config, {
    catalog,
    facetImages: createFacetImages({ dir: null, logger: silentLogger }),
    ffmpeg: createFakeFfmpeg(),
    mvsep,
  }).listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  const { port } = /** @type {import('node:net').AddressInfo} */ (server.address());
  const base = `http://127.0.0.1:${port}`;
  const [song] = catalog.getSongs();
  const url = `/api/songs/${song.id}/create-instrumental`;
  return {
    song,
    mvsep,
    /** @param {unknown} body */
    post: (body) => request(base, url, { method: 'POST', headers: { 'x-usm-request': '1' }, body }),
    job: () => request(base, url),
    details: () => request(base, `/api/songs/${song.id}`),
    close: async () => {
      await new Promise((resolve) => server.close(resolve));
      await library.cleanup();
    },
  };
}

describe('/api/songs/:id/create-instrumental', () => {
  it('simulation (200), puis lancement (202) suivi jusqu’à la fin', async () => {
    const app = await setup();
    try {
      const expectedModifiedAt = app.song.modifiedAt;
      assert.deepEqual((await app.job()).json, { data: { job: null } });
      const dry = await app.post({ expectedModifiedAt, dryRun: true });
      assert.equal(dry.status, 200);
      assert.equal(dry.json.data.plan.instrumental, 'A - T [INSTR].mp3');
      assert.deepEqual(app.mvsep.calls, []);

      const started = await app.post({ expectedModifiedAt, withVocals: true });
      assert.equal(started.status, 202);
      assert.equal(started.json.data.plan.vocals, 'A - T [VOC].mp3');
      let last = await app.job();
      while (last.json.data.job.state === 'running') {
        await new Promise((resolve) => setTimeout(resolve, 10));
        last = await app.job();
      }
      assert.equal(last.json.data.job.state, 'done');
      const details = await app.details();
      assert.equal(details.json.data.song.hasInstrumental, true);
      assert.equal(
        [dry, started, last, details].some((r) => r.text.includes(TOKEN)),
        false,
      );

      const again = await app.post({ expectedModifiedAt: details.json.data.song.modifiedAt });
      assert.equal(again.status, 409);
      assert.equal(again.json.error.code, 'INSTRUMENTAL_EXISTS');
    } finally {
      await app.close();
    }
  });

  it('corps invalide : 400', async () => {
    const app = await setup();
    try {
      for (const body of [
        {},
        { expectedModifiedAt: 'x' },
        { expectedModifiedAt: 1, dryRun: 'oui' },
        { expectedModifiedAt: 1, withVocals: 1 },
      ]) {
        assert.equal((await app.post(body)).status, 400);
      }
      assert.deepEqual(app.mvsep.calls, []);
    } finally {
      await app.close();
    }
  });

  it('sans clé MVSEP : 503, et la fiche ne propose rien', async () => {
    const app = await setup({}, { configured: false });
    try {
      const result = await app.post({ expectedModifiedAt: app.song.modifiedAt });
      assert.equal(result.status, 503);
      assert.equal(result.json.error.code, 'MVSEP_NOT_CONFIGURED');
      assert.equal((await app.details()).json.data.details.canCreateInstrumental, false);
    } finally {
      await app.close();
    }
  });

  it('avec clé : la fiche propose la création', async () => {
    const app = await setup();
    try {
      assert.equal((await app.details()).json.data.details.canCreateInstrumental, true);
    } finally {
      await app.close();
    }
  });

  it('sans connexion : 401 ; en lecture : 403 (POST et GET)', async () => {
    const write = { WRITE_KEY: 'ecriture-123456', TRUST_LOCALHOST: 'false' };
    for (const [env, status] of /** @type {[NodeJS.ProcessEnv, number][]} */ ([
      [{ ...write, READ_KEY: 'lecture-1234567' }, 401],
      [write, 403],
    ])) {
      const app = await setup(env);
      try {
        const body = { expectedModifiedAt: app.song.modifiedAt };
        assert.equal((await app.post(body)).status, status);
        assert.equal((await app.job()).status, status);
        assert.deepEqual(app.mvsep.calls, []);
      } finally {
        await app.close();
      }
    }
  });
});
