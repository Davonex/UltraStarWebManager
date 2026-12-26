// @ts-check

import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import { createApp } from '../../src/app.js';
import { loadConfig } from '../../src/config/index.js';
import { createCatalog } from '../../src/services/catalogService.js';
import { createFacetImages } from '../../src/services/facetImageService.js';
import { createSongLibrary, SAMPLE_LIBRARY, songTxt } from '../helpers/songLibrary.js';

const silentLogger = { info() {}, warn() {}, error() {} };

/**
 * Démarre l'application sur un port libre.
 * @param {import('../../src/services/catalogService.js').Catalog} catalog
 * @param {NodeJS.ProcessEnv} [env]
 * @param {import('../../src/services/facetImageService.js').FacetImages} [facetImages]
 */
async function startApp(catalog, env = {}, facetImages = createFacetImages({ dir: null })) {
  const server = createApp(loadConfig(env), { catalog, facetImages }).listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  const { port } = /** @type {import('node:net').AddressInfo} */ (server.address());
  return {
    baseUrl: `http://127.0.0.1:${port}`,
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}

describe('GET /api/songs', () => {
  /** @type {Awaited<ReturnType<typeof createSongLibrary>>} */
  let library;
  /** @type {Awaited<ReturnType<typeof startApp>>} */
  let app;

  before(async () => {
    library = await createSongLibrary(SAMPLE_LIBRARY);
    const catalog = createCatalog({ songDir: library.root, logger: silentLogger });
    await catalog.load();
    app = await startApp(catalog);
  });

  after(async () => {
    await app.close();
    await library.cleanup();
  });

  it('renvoie la liste des chansons et des métadonnées', async () => {
    const res = await fetch(`${app.baseUrl}/api/songs`);
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.data.length, 4);
    assert.equal(body.meta.count, 4);
    assert.equal(body.meta.skipped, 1);
    assert.ok(body.meta.scannedAt);
    assert.equal(body.data[3].title, 'Zen');
  });
});

describe('GET /api/songs/:id — détail', () => {
  it('lecture publique : pas de chemin absolu du dossier', async () => {
    const library = await createSongLibrary(SAMPLE_LIBRARY);
    const catalog = createCatalog({ songDir: library.root, logger: silentLogger });
    await catalog.load();
    const app = await startApp(catalog, { WRITE_KEY: 'ecriture-123456', TRUST_LOCALHOST: 'false' });
    try {
      const [song] = catalog.getSongs();
      const res = await fetch(`${app.baseUrl}/api/songs/${song.id}`);
      assert.equal(res.status, 200);
      assert.equal((await res.json()).data.details.folderPath, null);
    } finally {
      await app.close();
      await library.cleanup();
    }
  });

  it('relit le .txt : en-têtes, statistiques, synchronisation, duo', async () => {
    const library = await createSongLibrary(SAMPLE_LIBRARY);
    const catalog = createCatalog({ songDir: library.root, logger: silentLogger });
    await catalog.load();
    const app = await startApp(catalog);
    try {
      const duo = catalog.getSongs().find((s) => s.title === 'Test');
      assert.ok(duo);
      const res = await fetch(`${app.baseUrl}/api/songs/${duo.id}`);
      assert.equal(res.status, 200);
      const { song, details } = (await res.json()).data;
      assert.equal(song.id, duo.id);
      assert.equal(details.headers.AUDIO, 'duo.mp3');
      assert.equal(details.timing.bpm, 250);
      assert.deepEqual(details.singers, { p1: 'A', p2: 'B' });
      assert.equal(details.stats.notes, 2);
      assert.equal(details.stats.isDuet, true);
      assert.equal(details.replayGain, null); // fichier audio sans tag ReplayGain
      // Chemin absolu du dossier (copie) : ce PC = admin.
      assert.equal(details.folderPath, catalog.resolveSongFolder(duo));

      const missing = await fetch(`${app.baseUrl}/api/songs/inconnu`);
      assert.equal(missing.status, 404);
    } finally {
      await app.close();
      await library.cleanup();
    }
  });
});

describe('POST /api/catalog/rescan', () => {
  it('relit la bibliothèque et voit les nouvelles chansons', async () => {
    const library = await createSongLibrary(SAMPLE_LIBRARY);
    const catalog = createCatalog({ songDir: library.root, logger: silentLogger });
    await catalog.load();
    const app = await startApp(catalog);
    try {
      await writeFile(
        path.join(library.root, 'Zazie - Zen', 'bonus.txt'),
        '#TITLE:Bonus\n#ARTIST:Zazie\n#MP3:Zazie - Zen.mp3\n#BPM:300\n: 0 1 0 la\nE\n',
      );
      const res = await fetch(`${app.baseUrl}/api/catalog/rescan`, {
        method: 'POST',
        headers: { 'X-USM-Request': '1', 'Content-Type': 'application/json' },
        body: '{}',
      });
      assert.equal(res.status, 200);
      assert.equal((await res.json()).data.count, 5);
    } finally {
      await app.close();
      await library.cleanup();
    }
  });
});

describe('POST /api/catalog/rescan — images des catégories', () => {
  it('relit aussi les pochettes de décennie et d’édition ajoutées après le démarrage', async () => {
    const library = await createSongLibrary(SAMPLE_LIBRARY);
    const covers = await mkdtemp(path.join(os.tmpdir(), 'usm-covers-'));
    await mkdir(path.join(covers, 'Decade'));
    const catalog = createCatalog({ songDir: library.root, logger: silentLogger });
    await catalog.load();
    const facetImages = createFacetImages({ dir: covers, logger: silentLogger });
    await facetImages.load();
    const app = await startApp(catalog, {}, facetImages);
    try {
      await writeFile(path.join(covers, 'Decade', '1990.jpg'), 'jpg');
      await writeFile(path.join(covers, 'ABBA.jpg'), 'jpg');
      const res = await fetch(`${app.baseUrl}/api/catalog/rescan`, {
        method: 'POST',
        headers: { 'X-USM-Request': '1', 'Content-Type': 'application/json' },
        body: '{}',
      });
      assert.equal(res.status, 200);
      const { data } = await (await fetch(`${app.baseUrl}/api/facet-images`)).json();
      assert.ok(data.decade.includes('1990'), 'décennie 1990');
      assert.ok(data.edition.includes('ABBA'), 'édition ABBA');
    } finally {
      await app.close();
      await library.cleanup();
      await rm(covers, { recursive: true, force: true });
    }
  });
});

describe('GET /api/songs/:id/cover', () => {
  /** @type {Awaited<ReturnType<typeof createSongLibrary>>} */
  let library;
  /** @type {Awaited<ReturnType<typeof startApp>>} */
  let app;
  /** @type {import('../../src/services/catalogService.js').Catalog} */
  let catalog;

  before(async () => {
    library = await createSongLibrary({
      ...SAMPLE_LIBRARY,
      'Zazie - Zen/Zazie - Zen.jpg': Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]),
      'Zazie - Zen/Zazie - Zen.mp3': Buffer.from('ID3-0123456789'),
      'Duo - Test/duo.mp4': Buffer.from('VIDEO-0123456789'),
    });
    catalog = createCatalog({ songDir: library.root, logger: silentLogger });
    await catalog.load();
    app = await startApp(catalog);
  });

  after(async () => {
    await app.close();
    await library.cleanup();
  });

  /** @param {string} title */
  const idOf = (title) => catalog.getSongs().find((s) => s.title === title)?.id;

  it('renvoie l’image avec le bon type et un cache', async () => {
    const res = await fetch(`${app.baseUrl}/api/songs/${idOf('Zen')}/cover`);
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('content-type'), 'image/jpeg');
    assert.match(res.headers.get('cache-control') ?? '', /max-age=604800/);
    assert.deepEqual(
      [...new Uint8Array(await res.arrayBuffer())],
      [0xff, 0xd8, 0xff, 0xe0, 1, 2, 3],
    );
  });

  it('sert une pochette devinée par le marqueur [CO]', async () => {
    const res = await fetch(`${app.baseUrl}/api/songs/${idOf("L'hymne à l'amour")}/cover`);
    assert.equal(res.status, 200);
  });

  it('404 SONG_NOT_FOUND pour un identifiant inconnu', async () => {
    const res = await fetch(`${app.baseUrl}/api/songs/inconnu/cover`);
    assert.equal(res.status, 404);
    assert.equal((await res.json()).error.code, 'SONG_NOT_FOUND');
  });

  it('sert l’audio complet avec le bon type', async () => {
    const res = await fetch(`${app.baseUrl}/api/songs/${idOf('Zen')}/audio`);
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('content-type'), 'audio/mpeg');
    assert.equal(res.headers.get('accept-ranges'), 'bytes');
    assert.equal(await res.text(), 'ID3-0123456789');
  });

  it('gère les requêtes partielles (Range) pour se positionner dans l’audio', async () => {
    const res = await fetch(`${app.baseUrl}/api/songs/${idOf('Zen')}/audio`, {
      headers: { Range: 'bytes=4-7' },
    });
    assert.equal(res.status, 206);
    assert.equal(res.headers.get('content-range'), 'bytes 4-7/14');
    assert.equal(await res.text(), '0123');
  });

  it('404 AUDIO_NOT_FOUND quand le fichier audio a disparu', async () => {
    const res = await fetch(`${app.baseUrl}/api/songs/${idOf('Test (instru)')}/audio`);
    assert.equal(res.status, 200); // duo.mp3 existe
    const missing = catalog.getSongs().find((s) => s.title === 'Test');
    assert.ok(missing);
    const saved = missing.files.audio;
    missing.files.audio = null;
    try {
      const res404 = await fetch(`${app.baseUrl}/api/songs/${missing.id}/audio`);
      assert.equal(res404.status, 404);
      assert.equal((await res404.json()).error.code, 'AUDIO_NOT_FOUND');
    } finally {
      missing.files.audio = saved;
    }
  });

  it('sert la vidéo avec requêtes partielles', async () => {
    const id = idOf('Test');
    const res = await fetch(`${app.baseUrl}/api/songs/${id}/video`, {
      headers: { Range: 'bytes=6-9' },
    });
    assert.equal(res.status, 206);
    assert.equal(res.headers.get('content-type'), 'video/mp4');
    assert.equal(await res.text(), '0123');
  });

  it('404 VIDEO_NOT_FOUND pour une chanson sans vidéo', async () => {
    const res = await fetch(`${app.baseUrl}/api/songs/${idOf('Zen')}/video`);
    assert.equal(res.status, 404);
    assert.equal((await res.json()).error.code, 'VIDEO_NOT_FOUND');
  });

  it('404 COVER_NOT_FOUND pour une chanson sans pochette', async () => {
    const res = await fetch(`${app.baseUrl}/api/songs/${idOf('Test')}/cover`);
    assert.equal(res.status, 404);
    assert.equal((await res.json()).error.code, 'COVER_NOT_FOUND');
  });
});

describe('GET /api/songs/:id/background', () => {
  /** @type {Awaited<ReturnType<typeof createSongLibrary>>} */
  let library;
  /** @type {import('../../src/services/catalogService.js').Catalog} */
  let catalog;

  before(async () => {
    library = await createSongLibrary({
      ...SAMPLE_LIBRARY,
      'Queen - Fond/Queen - Fond.txt': songTxt({
        TITLE: 'Fond',
        ARTIST: 'Queen',
        MP3: 'q.mp3',
        BPM: '300',
        BACKGROUND: 'bg.jpg',
      }),
      'Queen - Fond/q.mp3': Buffer.from('ID3-0123456789'),
      'Queen - Fond/bg.jpg': Buffer.from([0xff, 0xd8, 0xff, 0xe0, 9, 9]),
    });
    catalog = createCatalog({ songDir: library.root, logger: silentLogger });
    await catalog.load();
  });

  after(() => library.cleanup());

  /** @param {string} title */
  const idOf = (title) => catalog.getSongs().find((s) => s.title === title)?.id;

  it('renvoie l’image de fond avec le bon type', async () => {
    const app = await startApp(catalog);
    try {
      const res = await fetch(`${app.baseUrl}/api/songs/${idOf('Fond')}/background`);
      assert.equal(res.status, 200);
      assert.equal(res.headers.get('content-type'), 'image/jpeg');
    } finally {
      await app.close();
    }
  });

  it('404 BACKGROUND_NOT_FOUND pour une chanson sans fond', async () => {
    const app = await startApp(catalog);
    try {
      const res = await fetch(`${app.baseUrl}/api/songs/${idOf('Zen')}/background`);
      assert.equal(res.status, 404);
      assert.equal((await res.json()).error.code, 'BACKGROUND_NOT_FOUND');
    } finally {
      await app.close();
    }
  });

  it('404 SONG_NOT_FOUND pour un identifiant inconnu', async () => {
    const app = await startApp(catalog);
    try {
      const res = await fetch(`${app.baseUrl}/api/songs/inconnu/background`);
      assert.equal(res.status, 404);
      assert.equal((await res.json()).error.code, 'SONG_NOT_FOUND');
    } finally {
      await app.close();
    }
  });

  it('lecture protégée par une clé : 401 sans connexion', async () => {
    const app = await startApp(catalog, {
      READ_KEY: 'lecture-1234567',
      WRITE_KEY: 'ecriture-123456',
      TRUST_LOCALHOST: 'false',
    });
    try {
      const res = await fetch(`${app.baseUrl}/api/songs/${idOf('Fond')}/background`);
      assert.equal(res.status, 401);
    } finally {
      await app.close();
    }
  });
});

describe('GET /api/songs — catalogue indisponible', () => {
  it('503 SONG_DIR_NOT_CONFIGURED sans SONG_DIR', async () => {
    const app = await startApp(createCatalog({ songDir: null, logger: silentLogger }));
    try {
      const res = await fetch(`${app.baseUrl}/api/songs`);
      assert.equal(res.status, 503);
      assert.equal((await res.json()).error.code, 'SONG_DIR_NOT_CONFIGURED');
    } finally {
      await app.close();
    }
  });

  it('503 CATALOG_UNAVAILABLE si le scan a échoué', async () => {
    const catalog = createCatalog({ songDir: '/dossier/inexistant', logger: silentLogger });
    await catalog.load();
    const app = await startApp(catalog);
    try {
      const res = await fetch(`${app.baseUrl}/api/songs`);
      assert.equal(res.status, 503);
      assert.equal((await res.json()).error.code, 'CATALOG_UNAVAILABLE');
    } finally {
      await app.close();
    }
  });
});

describe('GET /api/songs/:id/instrumental', () => {
  /** @type {Awaited<ReturnType<typeof createSongLibrary>>} */
  let library;
  /** @type {import('../../src/services/catalogService.js').Catalog} */
  let catalog;

  before(async () => {
    library = await createSongLibrary({
      'A - Avec/A - Avec.txt': songTxt({
        TITLE: 'Avec',
        ARTIST: 'A',
        MP3: 'A - Avec.mp3',
        INSTRUMENTAL: 'A - Avec [INSTR].mp3',
        BPM: '300',
      }),
      'A - Avec/A - Avec.mp3': 'voix',
      'A - Avec/A - Avec [INSTR].mp3': 'ID3-instru',
      'C - Sans/C - Sans.txt': songTxt({ TITLE: 'Sans', ARTIST: 'C', MP3: 'C.mp3', BPM: '300' }),
      'C - Sans/C.mp3': '',
    });
    catalog = createCatalog({ songDir: library.root, logger: silentLogger });
    await catalog.load();
  });

  after(() => library.cleanup());

  /** @param {string} title */
  const idOf = (title) => catalog.getSongs().find((s) => s.title === title)?.id;

  it('sert la piste instrumentale, requêtes partielles comprises', async () => {
    const app = await startApp(catalog);
    try {
      const res = await fetch(`${app.baseUrl}/api/songs/${idOf('Avec')}/instrumental`, {
        headers: { Range: 'bytes=4-8' },
      });
      assert.equal(res.status, 206);
      assert.equal(res.headers.get('content-type'), 'audio/mpeg');
      assert.equal(await res.text(), 'instr');
    } finally {
      await app.close();
    }
  });

  it('404 INSTRUMENTAL_NOT_FOUND sans piste instrumentale', async () => {
    const app = await startApp(catalog);
    try {
      const res = await fetch(`${app.baseUrl}/api/songs/${idOf('Sans')}/instrumental`);
      assert.equal(res.status, 404);
      assert.equal((await res.json()).error.code, 'INSTRUMENTAL_NOT_FOUND');
    } finally {
      await app.close();
    }
  });

  it('lecture protégée par une clé : 401 sans connexion', async () => {
    const app = await startApp(catalog, {
      READ_KEY: 'lecture-1234567',
      WRITE_KEY: 'ecriture-123456',
      TRUST_LOCALHOST: 'false',
    });
    try {
      const res = await fetch(`${app.baseUrl}/api/songs/${idOf('Avec')}/instrumental`);
      assert.equal(res.status, 401);
    } finally {
      await app.close();
    }
  });
});
