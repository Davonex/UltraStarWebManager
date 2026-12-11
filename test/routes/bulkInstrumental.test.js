// @ts-check
import assert from 'node:assert/strict';
import { access, readFile, utimes } from 'node:fs/promises';
import path from 'node:path';
import { describe, it } from 'node:test';
import { createApp } from '../../src/app.js';
import { loadConfig } from '../../src/config/index.js';
import { createCatalog } from '../../src/services/catalogService.js';
import { createFacetImages } from '../../src/services/facetImageService.js';
import { request, sessionCookie } from '../helpers/httpClient.js';
import { createSongLibrary, songTxt } from '../helpers/songLibrary.js';

const silentLogger = { info() {}, warn() {}, error() {} };
const BODY = ': 0 5 9 You\n: 6 5 4  won’t\nE\n';
const NORMAL = songTxt({ TITLE: 'Jimmy', ARTIST: 'Cats', MP3: 'A.mp3', BPM: '300' }, BODY);
const INSTRU = songTxt(
  { TITLE: 'Jimmy (Instrumental)', ARTIST: 'Cats', MP3: 'A (instru).mp3', BPM: '300' },
  BODY,
);
const KEYS = {
  READ_KEY: 'lecture-123456',
  WRITE_KEY: 'ecriture-123456',
  ADMIN_KEY: 'admin-1234567890',
};

/** @param {NodeJS.ProcessEnv} env */
async function setup(env = {}) {
  const dir = await createSongLibrary({
    'lib/A/A.txt': NORMAL,
    'lib/A/A (instru).txt': INSTRU,
    'lib/A/A (instru).mp3': 'ID3',
  });
  const catalog = createCatalog({ songDir: path.join(dir.root, 'lib'), logger: silentLogger });
  await catalog.load();
  const config = loadConfig({ ...env, BACKUP_DIR: path.join(dir.root, 'backups') });
  const server = createApp(config, {
    catalog,
    facetImages: createFacetImages({ dir: null, logger: silentLogger }),
  }).listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  const { port } = /** @type {import('node:net').AddressInfo} */ (server.address());
  const base = `http://127.0.0.1:${port}`;
  return {
    dir,
    catalog,
    base,
    /** @param {string} relative */
    file: (relative) => path.join(dir.root, 'lib', relative),
    /**
     * @param {unknown} body
     * @param {Record<string, string>} [headers]
     */
    post: (body, headers = {}) =>
      request(base, '/api/bulk/merge-instrumental', {
        method: 'POST',
        headers: { 'x-usm-request': '1', ...headers },
        body,
      }),
    close: async () => {
      await new Promise((resolve) => server.close(resolve));
      await dir.cleanup();
    },
  };
}

describe('POST /api/bulk/merge-instrumental', () => {
  it('simulation : la paire est listée, rien n’est écrit', async () => {
    const app = await setup();
    try {
      const res = await app.post({ dryRun: true });
      assert.equal(res.status, 200);
      const [item] = res.json.data.items;
      assert.equal(item.instruFile, 'A (instru).txt');
      assert.equal(item.targetFile, 'A.txt');
      assert.equal(item.audio, 'A (instru).mp3');
      assert.equal(await readFile(app.file('A/A.txt'), 'utf8'), NORMAL);
      await access(app.file('A/A (instru).txt'));
    } finally {
      await app.close();
    }
  });

  it('application : fusion de la paire cochée', async () => {
    const app = await setup();
    try {
      const [item] = (await app.post({ dryRun: true })).json.data.items;
      const res = await app.post({
        items: [
          {
            id: item.id,
            expectedModifiedAt: item.modifiedAt,
            targetId: item.targetId,
            targetExpectedModifiedAt: item.targetModifiedAt,
          },
        ],
      });
      assert.equal(res.status, 200);
      assert.equal(res.json.data.results[0].status, 'merged');
      assert.equal(res.json.data.results[0].backups.length, 2);
      await assert.rejects(access(app.file('A/A (instru).txt')), { code: 'ENOENT' });
      assert.match(await readFile(app.file('A/A.txt'), 'utf8'), /#INSTRUMENTAL:A \(instru\)\.mp3/);
    } finally {
      await app.close();
    }
  });

  it('application : fichier modifié → status error SONG_CHANGED', async () => {
    const app = await setup();
    try {
      const [item] = (await app.post({ dryRun: true })).json.data.items;
      const later = new Date(item.targetModifiedAt + 60_000);
      await utimes(app.file('A/A.txt'), later, later);
      const res = await app.post({
        items: [
          {
            id: item.id,
            expectedModifiedAt: item.modifiedAt,
            targetId: item.targetId,
            targetExpectedModifiedAt: item.targetModifiedAt,
          },
        ],
      });
      assert.equal(res.status, 200);
      assert.deepEqual(res.json.data.results, [
        { id: item.id, status: 'error', code: 'SONG_CHANGED' },
      ]);
      await access(app.file('A/A (instru).txt'));
    } finally {
      await app.close();
    }
  });

  it('corps invalide → 400', async () => {
    const app = await setup();
    try {
      const valid = { id: 'x', expectedModifiedAt: 1, targetId: 'y', targetExpectedModifiedAt: 1 };
      const { targetId: _omitted, ...withoutTarget } = valid;
      for (const body of [
        {},
        { items: [] },
        { items: [withoutTarget] },
        { items: [{ ...valid, expectedModifiedAt: 'hier' }] },
        { items: Array.from({ length: 201 }, () => valid) },
      ]) {
        const res = await app.post(body);
        assert.equal(res.status, 400, JSON.stringify(body).slice(0, 80));
        assert.equal(res.json.error.code, 'INVALID_REQUEST');
      }
    } finally {
      await app.close();
    }
  });

  it('sans connexion → 401', async () => {
    const app = await setup({ ...KEYS, TRUST_LOCALHOST: 'false' });
    try {
      assert.equal((await app.post({ dryRun: true })).status, 401);
    } finally {
      await app.close();
    }
  });

  it('niveau écriture → 403, aucun fichier modifié', async () => {
    const app = await setup({ ...KEYS, TRUST_LOCALHOST: 'false' });
    try {
      const login = await request(app.base, '/api/auth/login', {
        method: 'POST',
        headers: { 'x-usm-request': '1' },
        body: { key: KEYS.WRITE_KEY },
      });
      const cookie = sessionCookie(login.headers);
      assert.equal((await app.post({ dryRun: true }, { cookie })).status, 403);
      await access(app.file('A/A (instru).txt'));
    } finally {
      await app.close();
    }
  });
});
