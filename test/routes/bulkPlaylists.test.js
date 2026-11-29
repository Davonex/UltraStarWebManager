// @ts-check
import assert from 'node:assert/strict';
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { describe, it } from 'node:test';
import { createApp } from '../../src/app.js';
import { loadConfig } from '../../src/config/index.js';
import { createCatalog } from '../../src/services/catalogService.js';
import { createFacetImages } from '../../src/services/facetImageService.js';
import { request } from '../helpers/httpClient.js';
import { createSongLibrary, songTxt } from '../helpers/songLibrary.js';

const silentLogger = { info() {}, warn() {}, error() {} };
// Windows-1252 + CRLF : conservés. Trois lignes cassées, une correcte.
const UPL = Buffer.from(
  '#Name: Soirée\r\nZazie : Zen\r\nJoe Dassin : Les Champs-Élysées\r\nInconnu : Disparue\r\nZazie : Zen live\r\n',
  'latin1',
);

/**
 * @param {NodeJS.ProcessEnv} env
 * @param {unknown} [usdx]  Faux journal d'UltraStar Deluxe.
 */
async function setup(env, usdx) {
  const library = await createSongLibrary({
    'songs/zen/zen.txt': songTxt({ TITLE: 'Zen', ARTIST: 'Zazie', MP3: 'zen.mp3', BPM: '300' }),
    'songs/dassin/d.txt': songTxt({
      TITLE: 'Champs Elysees',
      ARTIST: 'Joe Dassin',
      MP3: 'd.mp3',
      BPM: '300',
    }),
    'playlists/soiree.upl': UPL,
  });
  const catalog = createCatalog({
    songDir: path.join(library.root, 'songs'),
    logger: silentLogger,
  });
  await catalog.load();
  const config = loadConfig({
    ...env,
    PLAYLIST_DIR: path.join(library.root, 'playlists'),
    BACKUP_DIR: path.join(library.root, 'backups'),
  });
  const server = createApp(config, {
    catalog,
    facetImages: createFacetImages({ dir: null, logger: silentLogger }),
    ...(usdx ? { usdx: /** @type {any} */ (usdx) } : {}),
  }).listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  const { port } = /** @type {import('node:net').AddressInfo} */ (server.address());
  return {
    uplPath: path.join(library.root, 'playlists/soiree.upl'),
    catalog,
    /** @param {unknown} body */
    post: (body) =>
      request(`http://127.0.0.1:${port}`, '/api/bulk/playlists', {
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

describe('POST /api/bulk/playlists', () => {
  it('simulation : lignes introuvables et suggestions, rien n’est écrit', async () => {
    const app = await setup({});
    try {
      const res = await app.post({ dryRun: true });
      assert.equal(res.status, 200);
      assert.equal(res.json.data.configured, true);
      const [playlist] = res.json.data.items;
      assert.equal(playlist.name, 'Soirée');
      assert.deepEqual(
        playlist.missing.map((/** @type {any} */ m) => [m.title, m.suggestions[0]?.title ?? null]),
        [
          ['Les Champs-Élysées', 'Champs Elysees'],
          ['Disparue', null],
          ['Zen live', 'Zen'],
        ],
      );
      assert.deepEqual(await readFile(app.uplPath), UPL);
    } finally {
      await app.close();
    }
  });

  it('application : remplacement par le nom actuel, retrait, encodage et CRLF gardés', async () => {
    const app = await setup({});
    try {
      const { mtimeMs } = await stat(app.uplPath);
      const dassin = app.catalog.getSongs().find((s) => s.artist === 'Joe Dassin');
      const res = await app.post({
        items: [
          {
            file: 'soiree.upl',
            expectedModifiedAt: mtimeMs,
            changes: [
              { artist: 'Joe Dassin', title: 'Les Champs-Élysées', songId: dassin?.id },
              { artist: 'Inconnu', title: 'Disparue', songId: null },
            ],
          },
        ],
      });
      assert.equal(res.status, 200);
      const [result] = res.json.data.results;
      assert.equal(result.status, 'converted');
      assert.equal(result.replaced, 1);
      assert.equal(result.removed, 1);
      assert.ok(result.backup);
      assert.deepEqual(
        await readFile(app.uplPath),
        Buffer.from(
          '#Name: Soirée\r\nZazie : Zen\r\nJoe Dassin : Champs Elysees\r\nZazie : Zen live\r\n',
          'latin1',
        ),
      );
      // Simulation périmée : refus, fichier intact.
      const stale = await app.post({
        items: [
          {
            file: 'soiree.upl',
            expectedModifiedAt: mtimeMs,
            changes: [{ artist: 'Zazie', title: 'Zen live', songId: null }],
          },
        ],
      });
      assert.equal(stale.json.data.results[0].code, 'PLAYLIST_CHANGED');
      // Chemin piégé : refusé.
      const trap = await app.post({
        items: [
          {
            file: '../x.upl',
            expectedModifiedAt: 1,
            changes: [{ artist: 'a', title: 'b', songId: null }],
          },
        ],
      });
      assert.equal(trap.json.data.results[0].code, 'PLAYLIST_NOT_FOUND');
      assert.equal((await app.post({ items: [{ file: 'soiree.upl', changes: [] }] })).status, 400);
    } finally {
      await app.close();
    }
  });

  it('journal d’UltraStar Deluxe : ligne confirmée, ligne retrouvée mais refusée par UltraStar', async () => {
    /** @type {any} */
    let zenId = null;
    const usdx = {
      getLog: async () => ({
        available: true,
        startedAt: '2026-11-28 10:00:00',
        entries: [
          {
            playlistMiss: { file: 'soiree.upl', artist: 'Inconnu', title: 'Disparue' },
            songId: null,
          },
          {
            playlistMiss: { file: 'soiree.upl', artist: 'Zazie', title: 'Zen' },
            songId: zenId ?? 'zen',
          },
        ],
      }),
    };
    const app = await setup({}, usdx);
    try {
      zenId = app.catalog.getSongs().find((s) => s.title === 'Zen')?.id;
      const { data } = (await app.post({ dryRun: true })).json;
      assert.equal(data.logStartedAt, '2026-11-28 10:00:00');
      assert.deepEqual(
        data.items[0].missing.map((/** @type {any} */ m) => [m.title, m.fromLog]),
        [
          ['Les Champs-Élysées', false],
          ['Disparue', true],
          ['Zen live', false],
        ],
      );
      assert.deepEqual(
        data.usdxRejected.map((/** @type {any} */ r) => [r.file, r.title, r.songId]),
        [['soiree.upl', 'Zen', zenId]],
      );
    } finally {
      await app.close();
    }
  });

  it('lecture publique : 403, playlist intacte', async () => {
    const app = await setup({ WRITE_KEY: 'ecriture-123456', TRUST_LOCALHOST: 'false' });
    try {
      assert.equal((await app.post({ dryRun: true })).status, 403);
      assert.deepEqual(await readFile(app.uplPath), UPL);
    } finally {
      await app.close();
    }
  });
});
