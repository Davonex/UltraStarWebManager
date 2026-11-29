// @ts-check
import assert from 'node:assert/strict';
import { readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { describe, it } from 'node:test';
import { createApp } from '../../src/app.js';
import { loadConfig } from '../../src/config/index.js';
import { createCatalog } from '../../src/services/catalogService.js';
import { createFacetImages } from '../../src/services/facetImageService.js';
import { request } from '../helpers/httpClient.js';
import { createSongLibrary } from '../helpers/songLibrary.js';

const silentLogger = { info() {}, warn() {}, error() {} };
const TXT = '#TITLE:Zen [DUET]\r\n#ARTIST:Zazie\r\n#MP3:a.mp3\r\n#BPM:300\r\n: 0 1 0 la\r\nE\r\n';
const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(200, 7)]);
const IMAGE_URL = 'https://i.discogs.com/abc/cover.jpeg';

/** Faux réseau : une redirection vers archive.org, une redirection piégée, une page HTML. */
/** @type {typeof fetch} */
const fakeFetch = async (input) => {
  const url = String(input);
  if (url === IMAGE_URL) return new Response(JPEG, { headers: { 'content-type': 'image/jpeg' } });
  if (url === 'https://coverartarchive.org/release-group/x/front-1200') {
    return new Response(null, {
      status: 307,
      headers: { location: 'https://ia800.us.archive.org/x-1200.jpg' },
    });
  }
  if (url === 'https://ia800.us.archive.org/x-1200.jpg') return new Response(JPEG);
  if (url === 'https://coverartarchive.org/piege') {
    return new Response(null, { status: 302, headers: { location: 'http://127.0.0.1:22/' } });
  }
  return new Response('<html>', { status: 200 });
};

/** @param {NodeJS.ProcessEnv} env */
async function setup(env) {
  const library = await createSongLibrary({ 'lib/Zazie - Zen/a.txt': TXT });
  const catalog = createCatalog({ songDir: path.join(library.root, 'lib'), logger: silentLogger });
  await catalog.load();
  const server = createApp(loadConfig({ ...env, BACKUP_DIR: path.join(library.root, 'backups') }), {
    catalog,
    facetImages: createFacetImages({ dir: null, logger: silentLogger }),
    coverFetch: fakeFetch,
  }).listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  const { port } = /** @type {import('node:net').AddressInfo} */ (server.address());
  const base = `http://127.0.0.1:${port}`;
  return {
    library,
    catalog,
    /** @param {string} url */
    preview: (url) =>
      request(base, `/api/cover-preview?url=${encodeURIComponent(url)}`, {
        headers: { 'x-usm-request': '1' },
      }),
    /** @param {unknown} body */
    save: (body) =>
      request(base, `/api/songs/${catalog.getSongs()[0].id}/cover`, {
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

describe('pochettes Discogs / Cover Art Archive', () => {
  it('aperçu : image relayée, redirection vers archive.org suivie ; autres sites refusés', async () => {
    const app = await setup({});
    try {
      const ok = await app.preview(IMAGE_URL);
      assert.equal(ok.status, 200);
      assert.equal(ok.headers['content-type'], 'image/jpeg');
      assert.equal(
        (await app.preview('https://coverartarchive.org/release-group/x/front-1200')).status,
        200,
      );
      assert.equal(
        (await app.preview('https://evil.example/x.jpg')).json.error.code,
        'COVER_URL_REFUSED',
      );
      assert.equal(
        (await app.preview('https://coverartarchive.org/piege')).json.error.code,
        'COVER_URL_REFUSED',
      );
      assert.equal(
        (await app.preview('https://i.discogs.com/page')).json.error.code,
        'COVER_NOT_IMAGE',
      );
    } finally {
      await app.close();
    }
  });

  it('enregistrement : nom de la norme, ancienne image sauvegardée, #COVER mis à jour', async () => {
    const app = await setup({});
    try {
      const folder = path.join(app.library.root, 'lib/Zazie - Zen');
      await writeFile(path.join(folder, 'Zazie - Zen [CO].jpg'), 'ancienne');
      const song = app.catalog.getSongs()[0];
      const res = await app.save({ url: IMAGE_URL, expectedModifiedAt: song.modifiedAt });
      assert.equal(res.status, 200);
      assert.equal(res.json.data.file, 'Zazie - Zen [CO].jpg');
      assert.ok(res.json.data.coverBackup);
      assert.deepEqual(await readFile(path.join(folder, 'Zazie - Zen [CO].jpg')), JPEG);
      assert.match(
        await readFile(path.join(folder, 'a.txt'), 'utf8'),
        /#COVER:Zazie - Zen \[CO\]\.jpg/,
      );
      assert.equal(res.json.data.song.files.cover, 'Zazie - Zen [CO].jpg');
      const backups = await readdir(path.join(app.library.root, 'backups'), { recursive: true });
      assert.ok(backups.some((f) => String(f).includes('Zazie - Zen [CO].')));

      // Date du .txt périmée : refus, rien téléchargé ni écrit.
      const stale = await app.save({ url: IMAGE_URL, expectedModifiedAt: 1 });
      assert.equal(stale.status, 409);
      assert.equal((await app.save({ url: 5 })).status, 400);
    } finally {
      await app.close();
    }
  });

  it('lecture publique : 403', async () => {
    const app = await setup({ WRITE_KEY: 'ecriture-123456', TRUST_LOCALHOST: 'false' });
    try {
      assert.equal((await app.preview(IMAGE_URL)).status, 403);
      assert.equal((await app.save({ url: IMAGE_URL, expectedModifiedAt: 1 })).status, 403);
    } finally {
      await app.close();
    }
  });
});
