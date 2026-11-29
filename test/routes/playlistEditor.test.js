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
// Accent manquant (« La Boheme ») et UTF-8 relu de travers (« Ã  ») : UltraStar Deluxe ne
// trouve pas ces lignes, alors qu'une comparaison souple les retrouverait.
const UPL = Buffer.from(
  [
    '######',
    '#Playlist "Tout" with 4 Songs.',
    '#Name: Toutes Les Chansons',
    '#Songs:',
    'Charles Aznavour : La Boheme',
    'Charles Aznavour : La Bohème',
    'Bourvil : Un clair de lune Ã  Maubeuge',
    'Inconnu : Disparue',
    '',
  ].join('\r\n'),
  'utf8',
);

/** @param {NodeJS.ProcessEnv} env */
async function setup(env) {
  const library = await createSongLibrary({
    'songs/a/a.txt': songTxt({
      TITLE: 'La Bohème',
      ARTIST: 'Charles Aznavour',
      MP3: 'a.mp3',
      BPM: '300',
    }),
    'songs/b/b.txt': songTxt({
      TITLE: 'Un clair de lune à Maubeuge',
      ARTIST: 'Bourvil',
      MP3: 'b.mp3',
      BPM: '300',
    }),
    'playlists/all.upl': UPL,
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
  }).listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  const { port } = /** @type {import('node:net').AddressInfo} */ (server.address());
  const base = `http://127.0.0.1:${port}`;
  const headers = { 'x-usm-request': '1' };
  const uplPath = path.join(library.root, 'playlists/all.upl');
  return {
    uplPath,
    get: (file = 'all.upl') =>
      request(base, `/api/playlists/${encodeURIComponent(file)}/entries`, { headers }),
    /** @param {unknown} body */
    put: (body) =>
      request(base, '/api/playlists/all.upl/entries', { method: 'PUT', headers, body }),
    /** @param {unknown} body */
    repair: (body) => request(base, '/api/bulk/playlists', { method: 'POST', headers, body }),
    /** @param {unknown} body */
    syncAll: (body) => request(base, '/api/playlists/all', { method: 'POST', headers, body }),
    playlistsDir: path.join(library.root, 'playlists'),
    close: async () => {
      await new Promise((resolve) => server.close(resolve));
      await library.cleanup();
    },
  };
}

describe('éditeur de playlist', () => {
  it('lecture : état de chaque ligne (ok, écriture différente, introuvable)', async () => {
    const app = await setup({});
    try {
      const res = await app.get();
      assert.equal(res.status, 200);
      assert.equal(res.json.data.name, 'Toutes Les Chansons');
      assert.deepEqual(
        res.json.data.entries.map((/** @type {any} */ e) => [
          e.title,
          e.status,
          e.expected?.title ?? null,
        ]),
        [
          ['La Boheme', 'spelling', 'La Bohème'],
          ['La Bohème', 'ok', null],
          ['Un clair de lune Ã  Maubeuge', 'spelling', 'Un clair de lune à Maubeuge'],
          ['Disparue', 'missing', null],
        ],
      );
    } finally {
      await app.close();
    }
  });

  it('réparation en masse : écriture différente proposée, doublon signalé, ligne correcte intacte', async () => {
    const app = await setup({});
    try {
      const { items } = (await app.repair({ dryRun: true })).json.data;
      const lines = items[0].missing.map((/** @type {any} */ m) => [
        m.title,
        m.spelling,
        m.duplicate,
      ]);
      assert.deepEqual(lines, [
        ['La Boheme', true, true],
        ['Un clair de lune Ã  Maubeuge', true, false],
        ['Disparue', false, false],
      ]);
      const { mtimeMs } = await stat(app.uplPath);
      const songId = items[0].missing[1].suggestions[0].id;
      const res = await app.repair({
        items: [
          {
            file: 'all.upl',
            expectedModifiedAt: mtimeMs,
            changes: [
              { artist: 'Charles Aznavour', title: 'La Boheme', songId: null },
              { artist: 'Bourvil', title: 'Un clair de lune Ã  Maubeuge', songId },
            ],
          },
        ],
      });
      assert.equal(res.json.data.results[0].status, 'converted');
      const text = await readFile(app.uplPath, 'utf8');
      assert.match(
        text,
        /Charles Aznavour : La Bohème\r\nBourvil : Un clair de lune à Maubeuge\r\n/,
      );
      assert.doesNotMatch(text, /La Boheme/);
    } finally {
      await app.close();
    }
  });

  it('enregistrement : simulation, puis nom, ordre et lignes réécrits (en-tête gardé, sauvegarde)', async () => {
    const app = await setup({});
    try {
      const { modifiedAt } = (await app.get()).json.data;
      const entries = [
        { artist: 'Bourvil', title: 'Un clair de lune à Maubeuge' },
        { artist: 'Charles Aznavour', title: 'La Bohème' },
      ];
      const dry = await app.put({
        expectedModifiedAt: modifiedAt,
        name: 'Tout',
        entries,
        dryRun: true,
      });
      assert.deepEqual(dry.json.data, {
        added: 1,
        removed: 3,
        moved: false,
        renamed: true,
        backup: null,
      });
      assert.deepEqual(await readFile(app.uplPath), UPL);

      const saved = await app.put({ expectedModifiedAt: modifiedAt, name: 'Tout', entries });
      assert.ok(saved.json.data.backup);
      assert.equal(
        await readFile(app.uplPath, 'utf8'),
        '######\r\n#Playlist "Tout" with 2 Songs.\r\n#Name: Tout\r\n#Songs:\r\nBourvil : Un clair de lune à Maubeuge\r\nCharles Aznavour : La Bohème\r\n',
      );
      // Simulation périmée : refus.
      const stale = await app.put({ expectedModifiedAt: modifiedAt, name: 'Tout', entries });
      assert.equal(stale.status, 409);
      assert.equal(
        (
          await app.put({
            expectedModifiedAt: 1,
            name: 'X',
            entries: [{ artist: 'A : B', title: 'T' }],
          })
        ).status,
        400,
      );
    } finally {
      await app.close();
    }
  });

  it('chemin piégé : 404 ; lecture publique : 403', async () => {
    const app = await setup({});
    try {
      assert.equal((await app.get('../all.upl')).status, 404);
      assert.equal((await app.get('absente.upl')).status, 404);
    } finally {
      await app.close();
    }
    const guest = await setup({ WRITE_KEY: 'ecriture-123456', TRUST_LOCALHOST: 'false' });
    try {
      assert.equal((await guest.get()).status, 403);
      assert.equal(
        (await guest.put({ expectedModifiedAt: 1, name: 'X', entries: [] })).status,
        403,
      );
    } finally {
      await guest.close();
    }
  });
});

describe('POST /api/playlists/all', () => {
  it('met à jour all.upl : une ligne par chanson, triée, en-tête et nom gardés, sauvegarde', async () => {
    const app = await setup({});
    try {
      const dry = await app.syncAll({ dryRun: true });
      assert.equal(dry.status, 200);
      assert.equal(dry.json.data.created, false);
      assert.deepEqual(await readFile(app.uplPath), UPL);
      const done = await app.syncAll({});
      assert.ok(done.json.data.backup);
      assert.equal(
        await readFile(app.uplPath, 'utf8'),
        '######\r\n#Playlist "Tout" with 2 Songs.\r\n#Name: Toutes Les Chansons\r\n#Songs:\r\nBourvil : Un clair de lune à Maubeuge\r\nCharles Aznavour : La Bohème\r\n',
      );
    } finally {
      await app.close();
    }
  });

  it('crée all.upl s’il n’existe pas (en-tête UltraStar Deluxe)', async () => {
    const app = await setup({});
    try {
      const { rm } = await import('node:fs/promises');
      await rm(app.uplPath);
      const dry = await app.syncAll({ dryRun: true });
      assert.deepEqual([dry.json.data.created, dry.json.data.added], [true, 2]);
      await app.syncAll({});
      const text = await readFile(app.uplPath, 'utf8');
      assert.match(
        text,
        /^######+\r\n#Ultrastar Deluxe Playlist Format v1\.0\r\n#Playlist "Toutes Les Chansons" with 2 Songs\.\r\n/,
      );
      assert.match(
        text,
        /#Name: Toutes Les Chansons\r\n#Songs:\r\nBourvil : Un clair de lune à Maubeuge\r\nCharles Aznavour : La Bohème\r\n$/,
      );
    } finally {
      await app.close();
    }
  });

  it('lecture publique : 403', async () => {
    const guest = await setup({ WRITE_KEY: 'ecriture-123456', TRUST_LOCALHOST: 'false' });
    try {
      assert.equal((await guest.syncAll({ dryRun: true })).status, 403);
    } finally {
      await guest.close();
    }
  });
});
