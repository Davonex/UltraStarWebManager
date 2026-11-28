// @ts-check
import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { describe, it } from 'node:test';
import { createApp } from '../../src/app.js';
import { loadConfig } from '../../src/config/index.js';
import { defaultWarningSettings } from '../../src/parsers/warningSettings.js';
import { createCatalog } from '../../src/services/catalogService.js';
import { createFacetImages } from '../../src/services/facetImageService.js';
import { request } from '../helpers/httpClient.js';
import { createSongLibrary } from '../helpers/songLibrary.js';

const silentLogger = { info() {}, warn() {}, error() {} };
const OLD = Buffer.from(
  '#TITLE:Un\r\n#ARTIST:Été\r\n#MP3:a.mp3\r\n#AUTHOR:moi\r\n#BPM:300\r\n: 0 1 0 là\r\nE\r\n',
  'latin1',
);
const RELATIVE = Buffer.from(
  '#TITLE:Deux\n#ARTIST:A\n#RELATIVE:yes\n#MP3:a.mp3\n#BPM:300\n: 0 1 0 a\nE\n',
);
const CURRENT = Buffer.from(
  '#VERSION:1.1.0\n#TITLE:Trois\n#ARTIST:A\n#AUDIO:a.mp3\n#BPM:300\n: 0 1 0 a\nE\n',
);

/**
 * @param {NodeJS.ProcessEnv} env
 * @param {boolean} detect  Avertissement FORMAT_OUTDATED activé dans les préférences.
 */
async function setup(env, detect = true) {
  const dir = await createSongLibrary({
    'lib/1/a.txt': OLD,
    'lib/2/a.txt': RELATIVE,
    'lib/3/a.txt': CURRENT,
  });
  const catalog = createCatalog({
    songDir: path.join(dir.root, 'lib'),
    logger: silentLogger,
    getWarnings: () => ({ ...defaultWarningSettings(), FORMAT_OUTDATED: detect }),
  });
  await catalog.load();
  const config = loadConfig({ ...env, BACKUP_DIR: path.join(dir.root, 'backups') });
  const server = createApp(config, {
    catalog,
    facetImages: createFacetImages({ dir: null, logger: silentLogger }),
  }).listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  const { port } = /** @type {import('node:net').AddressInfo} */ (server.address());
  return {
    dir,
    catalog,
    url: `http://127.0.0.1:${port}`,
    /** @param {unknown} body */
    post: (body) =>
      request(`http://127.0.0.1:${port}`, '/api/bulk/migrate-format', {
        method: 'POST',
        headers: { 'x-usm-request': '1' },
        body,
      }),
    close: async () => {
      await new Promise((resolve) => server.close(resolve));
      await dir.cleanup();
    },
  };
}

describe('POST /api/bulk/migrate-format', () => {
  it('simulation : diff par fichier, mode relatif bloqué, rien n’est écrit', async () => {
    const app = await setup({});
    try {
      const res = await app.post({ dryRun: true });
      assert.equal(res.status, 200);
      const items = res.json.data.items;
      assert.deepEqual(
        items.map((/** @type {any} */ i) => [i.title, i.from, i.changes.length, i.blocked ?? null]),
        [
          ['Deux', 'utf-8', 0, 'FORMAT_RELATIVE'],
          ['Un', 'windows-1252', 3, null],
        ],
      );
      assert.deepEqual(items[1].changes[2], { before: '#AUTHOR:moi', after: '#CREATOR:moi' });
      assert.deepEqual(await readFile(path.join(app.dir.root, 'lib/1/a.txt')), OLD);
    } finally {
      await app.close();
    }
  });

  it('application : 1.1.0 en UTF-8 sans BOM, sauvegarde, avertissement disparu', async () => {
    const app = await setup({});
    try {
      const song = app.catalog.getSongs().find((s) => s.title === 'Un');
      assert.ok(song);
      const res = await app.post({ items: [{ id: song.id, expectedModifiedAt: song.modifiedAt }] });
      assert.equal(res.status, 200);
      assert.equal(res.json.data.results[0].status, 'converted');
      assert.equal(
        await readFile(path.join(app.dir.root, 'lib/1/a.txt'), 'utf8'),
        '#VERSION:1.1.0\r\n#TITLE:Un\r\n#ARTIST:Été\r\n#MP3:a.mp3\r\n#AUDIO:a.mp3\r\n#CREATOR:moi\r\n#BPM:300\r\n: 0 1 0 là\r\nE\r\n',
      );
      assert.equal(
        (await readdir(path.join(app.dir.root, 'backups'), { recursive: true })).length > 0,
        true,
      );
      const after = app.catalog.getSong(song.id);
      assert.equal(after?.formatVersion, '1.1.0');
      assert.equal(
        after?.warnings.some((w) => w.code === 'FORMAT_OUTDATED'),
        false,
      );
    } finally {
      await app.close();
    }
  });

  it('avertissement désactivé dans les préférences : aucune chanson proposée', async () => {
    const app = await setup({}, false);
    try {
      assert.deepEqual((await app.post({ dryRun: true })).json.data.items, []);
    } finally {
      await app.close();
    }
  });

  it('400 sans simulation ni éléments valides', async () => {
    const app = await setup({});
    try {
      assert.equal((await app.post({})).status, 400);
    } finally {
      await app.close();
    }
  });

  it('lecture publique : 403, aucun fichier modifié', async () => {
    const app = await setup({ WRITE_KEY: 'ecriture-123456', TRUST_LOCALHOST: 'false' });
    try {
      assert.equal((await app.post({ dryRun: true })).status, 403);
      assert.deepEqual(await readFile(path.join(app.dir.root, 'lib/1/a.txt')), OLD);
    } finally {
      await app.close();
    }
  });
});

describe('POST /api/songs/:id/migrate-format', () => {
  /**
   * @param {Awaited<ReturnType<typeof setup>>} app
   * @param {string} id
   * @param {unknown} body
   */
  const post = (app, id, body) =>
    request(app.url, `/api/songs/${id}/migrate-format`, {
      method: 'POST',
      headers: { 'x-usm-request': '1' },
      body,
    });

  it('simulation puis conversion d’une chanson ; mode relatif refusé (422)', async () => {
    const app = await setup({});
    try {
      const song = app.catalog.getSongs().find((s) => s.title === 'Un');
      assert.ok(song);
      const preview = await post(app, song.id, {
        expectedModifiedAt: song.modifiedAt,
        dryRun: true,
      });
      assert.equal(preview.status, 200);
      assert.equal(preview.json.data.changes.length, 3);
      assert.equal(preview.json.data.from, 'windows-1252');
      assert.deepEqual(await readFile(path.join(app.dir.root, 'lib/1/a.txt')), OLD);

      const done = await post(app, song.id, { expectedModifiedAt: song.modifiedAt });
      assert.equal(done.status, 200);
      assert.equal(done.json.data.song.formatVersion, '1.1.0');
      assert.ok(done.json.data.backup);

      const relative = app.catalog.getSongs().find((s) => s.title === 'Deux');
      assert.ok(relative);
      const refused = await post(app, relative.id, { expectedModifiedAt: relative.modifiedAt });
      assert.equal(refused.status, 422);
      assert.equal(refused.json.error.code, 'FORMAT_RELATIVE');
      assert.equal((await post(app, song.id, { expectedModifiedAt: 'x' })).status, 400);
    } finally {
      await app.close();
    }
  });

  it('lecture publique : 403, fichier intact', async () => {
    const app = await setup({ WRITE_KEY: 'ecriture-123456', TRUST_LOCALHOST: 'false' });
    try {
      const song = app.catalog.getSongs().find((s) => s.title === 'Un');
      assert.ok(song);
      assert.equal((await post(app, song.id, { expectedModifiedAt: song.modifiedAt })).status, 403);
      assert.deepEqual(await readFile(path.join(app.dir.root, 'lib/1/a.txt')), OLD);
    } finally {
      await app.close();
    }
  });
});
