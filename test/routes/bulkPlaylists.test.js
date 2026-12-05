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
 * @param {{ playlist?: Buffer, usdxCopy?: Buffer }} [files]  Autre contenu de la playlist ;
 *   copie dans le dossier d'UltraStar Deluxe (ULTRASTAR_DIR est alors configuré).
 */
async function setup(env, usdx, files = {}) {
  const library = await createSongLibrary({
    'songs/zen/zen.txt': songTxt({ TITLE: 'Zen', ARTIST: 'Zazie', MP3: 'zen.mp3', BPM: '300' }),
    'songs/dassin/d.txt': songTxt({
      TITLE: 'Champs Elysees',
      ARTIST: 'Joe Dassin',
      MP3: 'd.mp3',
      BPM: '300',
    }),
    'playlists/soiree.upl': files.playlist ?? UPL,
    ...(files.usdxCopy ? { 'usdx/playlists/soiree.upl': files.usdxCopy } : {}),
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
    ...(files.usdxCopy ? { ULTRASTAR_DIR: path.join(library.root, 'usdx') } : {}),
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
    usdxCopyPath: path.join(library.root, 'usdx/playlists/soiree.upl'),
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

  it('copie d’UltraStar Deluxe pas à jour : ses lignes refusées ne visent pas la chanson', async () => {
    // UltraStar a lu une ancienne version de la playlist (« Zen » mal écrit).
    const oldCopy = Buffer.from('#Name: Soirée\r\nZazie : Zenn\r\n', 'latin1');
    const usdx = {
      getLog: async () => ({
        available: true,
        startedAt: '2026-12-02 15:01:01',
        entries: [
          { playlistMiss: { file: 'soiree.upl', artist: 'Zazie', title: 'Zenn' }, songId: 'zen' },
        ],
      }),
    };
    const app = await setup({}, usdx, { usdxCopy: oldCopy });
    try {
      const { data } = (await app.post({ dryRun: true })).json;
      assert.equal(data.usdxCopies.configured, true);
      assert.deepEqual(
        data.usdxCopies.items.map((/** @type {any} */ i) => [i.file, i.name]),
        [['soiree.upl', 'Soirée']],
      );
      assert.deepEqual(data.usdxRejected, []);
      assert.deepEqual(
        data.usdxStale.map((/** @type {any} */ l) => [l.file, l.title]),
        [['soiree.upl', 'Zenn']],
      );
      // Lecture seule : la copie d'UltraStar Deluxe n'est pas touchée.
      assert.deepEqual(await readFile(app.usdxCopyPath), oldCopy);
    } finally {
      await app.close();
    }
  });

  it('copie d’UltraStar Deluxe identique : rien à signaler', async () => {
    const app = await setup({}, undefined, { usdxCopy: UPL });
    try {
      const { data } = (await app.post({ dryRun: true })).json;
      assert.deepEqual(data.usdxCopies, { configured: true, items: [] });
    } finally {
      await app.close();
    }
  });

  it('ligne répétée : signalée, puis seules les répétitions sont retirées', async () => {
    const playlist = Buffer.from(
      '#Name: Soirée\r\nZazie : Zen\r\nJoe Dassin : Champs Elysees\r\nZazie : Zen\r\nZazie : Zen\r\n',
      'latin1',
    );
    const app = await setup({}, undefined, { playlist });
    try {
      const { data } = (await app.post({ dryRun: true })).json;
      assert.deepEqual(
        data.items[0].missing.map((/** @type {any} */ m) => [m.title, m.repeated]),
        [['Zen', 3]],
      );
      const { mtimeMs } = await stat(app.uplPath);
      const res = await app.post({
        items: [
          {
            file: 'soiree.upl',
            expectedModifiedAt: mtimeMs,
            changes: [{ artist: 'Zazie', title: 'Zen', songId: null, keepFirst: true }],
          },
        ],
      });
      assert.equal(res.json.data.results[0].removed, 2);
      assert.deepEqual(
        await readFile(app.uplPath),
        Buffer.from('#Name: Soirée\r\nZazie : Zen\r\nJoe Dassin : Champs Elysees\r\n', 'latin1'),
      );
      // keepFirst n'a de sens que pour un retrait.
      const invalid = await app.post({
        items: [
          {
            file: 'soiree.upl',
            expectedModifiedAt: 1,
            changes: [{ artist: 'Zazie', title: 'Zen', songId: 'x', keepFirst: true }],
          },
        ],
      });
      assert.equal(invalid.status, 400);
    } finally {
      await app.close();
    }
  });

  it('ligne « Artiste - Titre » : chanson retrouvée, ligne réécrite au bon format', async () => {
    const playlist = Buffer.from('#Name: Soirée\r\nZazie - Zen\r\n', 'latin1');
    const app = await setup({}, undefined, { playlist });
    try {
      const { data } = (await app.post({ dryRun: true })).json;
      const [entry] = data.items[0].missing;
      assert.equal(entry.separator, true);
      assert.equal(entry.line, 'Zazie - Zen');
      assert.deepEqual(
        entry.suggestions.map((/** @type {any} */ s) => [s.title, s.score]),
        [['Zen', 100]],
      );
      const { mtimeMs } = await stat(app.uplPath);
      const res = await app.post({
        items: [
          {
            file: 'soiree.upl',
            expectedModifiedAt: mtimeMs,
            changes: [
              { artist: 'Zazie', title: 'Zen', songId: entry.suggestions[0].id, line: entry.line },
            ],
          },
        ],
      });
      assert.equal(res.json.data.results[0].replaced, 1);
      assert.deepEqual(
        await readFile(app.uplPath),
        Buffer.from('#Name: Soirée\r\nZazie : Zen\r\n', 'latin1'),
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
