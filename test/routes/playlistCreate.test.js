// @ts-check
import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { describe, it } from 'node:test';
import { createApp } from '../../src/app.js';
import { loadConfig } from '../../src/config/index.js';
import { createCatalog } from '../../src/services/catalogService.js';
import { createFacetImages } from '../../src/services/facetImageService.js';
import { request } from '../helpers/httpClient.js';
import { createSongLibrary, songTxt } from '../helpers/songLibrary.js';

const silentLogger = { info() {}, warn() {}, error() {} };

/** @param {NodeJS.ProcessEnv} env */
async function setup(env) {
  const library = await createSongLibrary({
    'songs/z/zen.txt': songTxt({ TITLE: 'Zen', ARTIST: 'Zazie', MP3: 'zen.mp3', BPM: '300' }),
    'playlists/Top.upl': '#Name: Top\r\nZazie : Zen\r\n',
  });
  const catalog = createCatalog({
    songDir: path.join(library.root, 'songs'),
    logger: silentLogger,
  });
  await catalog.load();
  const playlistDir = path.join(library.root, 'playlists');
  const config = loadConfig({ ...env, PLAYLIST_DIR: playlistDir });
  const server = createApp(config, {
    catalog,
    facetImages: createFacetImages({ dir: null, logger: silentLogger }),
  }).listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  const { port } = /** @type {import('node:net').AddressInfo} */ (server.address());
  return {
    playlistDir,
    /** @param {unknown} body */
    post: (body) =>
      request(`http://127.0.0.1:${port}`, '/api/playlists', {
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

describe('POST /api/playlists', () => {
  it('crée une playlist vide au format UltraStar Deluxe', async () => {
    const app = await setup({});
    try {
      const res = await app.post({ name: '  Musique   de film ' });
      assert.equal(res.status, 201);
      assert.equal(res.json.data.playlist.name, 'Musique de film');
      assert.equal(res.json.data.playlist.file, 'Musique de film.upl');
      assert.deepEqual(res.json.data.playlist.songIds, []);
      const text = await readFile(path.join(app.playlistDir, 'Musique de film.upl'), 'utf8');
      assert.match(text, /^#{38}\r\n#Ultrastar Deluxe Playlist Format v1\.0\r\n/);
      assert.match(text, /\r\n#Name: Musique de film\r\n#Songs:\r\n$/);
    } finally {
      await app.close();
    }
  });

  it('nom affiché et nom de fichier distincts (« .upl » facultatif)', async () => {
    const app = await setup({});
    try {
      const res = await app.post({ name: 'Musique de film', file: 'films.upl' });
      assert.equal(res.status, 201);
      assert.deepEqual(
        [res.json.data.playlist.name, res.json.data.playlist.file],
        ['Musique de film', 'films.upl'],
      );
      assert.equal((await app.post({ name: 'Autre', file: 'FILMS' })).status, 409);
      assert.equal(
        (await app.post({ name: 'Autre', file: 'a:b' })).json.error.code,
        'INVALID_PLAYLIST_FILE',
      );
    } finally {
      await app.close();
    }
  });

  it('nom déjà pris (casse ignorée) : 409 ; nom invalide : 400 ; rien n’est écrit', async () => {
    const app = await setup({});
    try {
      const taken = await app.post({ name: 'top' });
      assert.equal(taken.status, 409);
      assert.equal(taken.json.error.code, 'PLAYLIST_EXISTS');
      for (const name of ['', '   ', '#x', 'x'.repeat(101)]) {
        const res = await app.post({ name });
        assert.equal(res.status, 400, `nom « ${name} »`);
        assert.equal(res.json.error.code, 'INVALID_PLAYLIST_NAME');
      }
      // Nom de fichier déduit du nom affiché : caractères interdits par Windows refusés.
      for (const name of ['a/b', '..\\x', 'CON']) {
        const res = await app.post({ name });
        assert.equal(res.json.error.code, 'INVALID_PLAYLIST_FILE', `nom « ${name} »`);
      }
      assert.equal((await app.post({})).status, 400);
      assert.deepEqual(await readdir(app.playlistDir), ['Top.upl']);
    } finally {
      await app.close();
    }
  });

  it('lecture publique : 403 ; sans connexion : 401', async () => {
    const app = await setup({ WRITE_KEY: 'ecriture-123456', TRUST_LOCALHOST: 'false' });
    try {
      assert.equal((await app.post({ name: 'X' })).status, 403);
    } finally {
      await app.close();
    }
    const privateApp = await setup({
      READ_KEY: 'lecture-1234567',
      WRITE_KEY: 'ecriture-123456',
      TRUST_LOCALHOST: 'false',
    });
    try {
      assert.equal((await privateApp.post({ name: 'X' })).status, 401);
      assert.deepEqual(await readdir(privateApp.playlistDir), ['Top.upl']);
    } finally {
      await privateApp.close();
    }
  });
});
