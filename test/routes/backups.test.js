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
const OLD = '2020-10-01T10-00-00-000Z';
const RULES = Object.freeze({
  minAgeDays: 30,
  keepVersions: 0,
  kinds: ['txt'],
  includeLastCopies: false,
});

/** @param {NodeJS.ProcessEnv} env @param {string} [backupDir] */
async function setup(env, backupDir = 'backups') {
  const library = await createSongLibrary({
    'lib/A - B/a.txt': songTxt({ TITLE: 'B', ARTIST: 'A', MP3: 'a.mp3', BPM: '300' }),
    'lib/A - B/a.mp3': '',
    [`backups/A - B/a.${OLD}.txt`]: '12345',
    'backups/capture.png': '1',
  });
  const songDir = path.join(library.root, 'lib');
  const catalog = createCatalog({ songDir, logger: silentLogger });
  await catalog.load();
  const config = loadConfig({
    ...env,
    SONG_DIR: songDir,
    BACKUP_DIR: path.join(library.root, backupDir),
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
    root: library.root,
    /** @param {Record<string, string>} [headers] */
    report: (headers) => request(base, '/api/backups', { headers }),
    /** @param {string} url @param {unknown} body @param {Record<string, string>} [headers] */
    post: (url, body, headers = {}) =>
      request(base, url, { method: 'POST', headers: { 'x-usm-request': '1', ...headers }, body }),
    close: async () => {
      await new Promise((resolve) => server.close(resolve));
      await library.cleanup();
    },
  };
}

const CLEAN = '/api/backups/clean';

describe('sauvegardes : évaluation et nettoyage', () => {
  it('évaluation, simulation puis effacement des seuls fichiers simulés', async () => {
    const app = await setup({});
    try {
      const report = await app.report();
      assert.equal(report.status, 200);
      assert.equal(report.json.data.count, 1);
      assert.equal(report.json.data.unknown.count, 1);
      assert.ok(!report.text.includes(path.basename(app.root)), 'aucun chemin absolu');

      const preview = await app.post(CLEAN, { dryRun: true, rules: RULES });
      assert.equal(preview.status, 200);
      const { items } = preview.json.data;
      assert.equal(items.length, 1);
      assert.equal((await readdir(path.join(app.root, 'backups'))).length, 2);

      const done = await app.post(CLEAN, {
        items: items.map((/** @type {any} */ { path: p, expected, isLastCopy }) => ({
          path: p,
          expected,
          isLastCopy,
        })),
      });
      assert.equal(done.status, 200);
      assert.equal(done.json.data.results[0].status, 'deleted');
      assert.deepEqual(await readdir(path.join(app.root, 'backups')), ['capture.png']);
      assert.deepEqual(await readdir(path.join(app.root, 'lib', 'A - B')), ['a.mp3', 'a.txt']);
    } finally {
      await app.close();
    }
  });

  it('requête invalide → 400, rien n’est effacé', async () => {
    const app = await setup({});
    const item = { path: `A - B/a.${OLD}.txt`, expected: 'x', isLastCopy: false };
    try {
      for (const body of [
        {},
        { dryRun: true },
        { dryRun: false, rules: RULES },
        { dryRun: true, rules: { ...RULES, minAgeDays: -1 } },
        { dryRun: true, rules: { ...RULES, minAgeDays: '30' } },
        { dryRun: true, rules: { ...RULES, keepVersions: 1.5 } },
        { dryRun: true, rules: { ...RULES, kinds: [] } },
        { dryRun: true, rules: { ...RULES, kinds: ['autre'] } },
        { dryRun: true, rules: { ...RULES, includeLastCopies: 'oui' } },
        { dryRun: true, rules: RULES, items: [item] },
        { items: [] },
        { items: [{ path: item.path, expected: 'x' }] },
        { items: [{ ...item, path: 3 }] },
        { items: Array.from({ length: 201 }, () => item) },
      ]) {
        const res = await app.post(CLEAN, body);
        assert.equal(res.status, 400, JSON.stringify(body).slice(0, 200));
        assert.equal(res.json.error.code, 'INVALID_REQUEST');
      }
      assert.equal((await readdir(path.join(app.root, 'backups'))).length, 2);
    } finally {
      await app.close();
    }
  });

  it('BACKUP_DIR qui contient la bibliothèque : évaluation expliquée, nettoyage refusé', async () => {
    const app = await setup({}, '.');
    try {
      const report = await app.report();
      assert.equal(report.status, 200);
      assert.equal(report.json.data.blocked, 'songDir');
      const res = await app.post(CLEAN, { dryRun: true, rules: RULES });
      assert.equal(res.status, 409);
      assert.equal(res.json.error.code, 'BACKUP_DIR_UNSAFE');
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
      const body = { dryRun: true, rules: RULES };
      assert.equal((await app.report()).status, 401);
      assert.equal((await app.post(CLEAN, body)).status, 401);
      const login = await app.post('/api/auth/login', { key: 'ecriture-123456' });
      const cookie = sessionCookie(login.headers);
      assert.equal((await app.report({ cookie })).status, 403);
      assert.equal((await app.post(CLEAN, body, { cookie })).status, 403);
    } finally {
      await app.close();
    }
  });
});
