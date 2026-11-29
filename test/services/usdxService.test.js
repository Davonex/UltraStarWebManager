// @ts-check
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import { createUsdx } from '../../src/services/usdxService.js';

/** Charge node:sqlite (Node ≥ 22.13) ; les tests de la base sont ignorés sinon. */
const sqlite = await import('node:sqlite').catch(() => null);

const SONGS = [
  {
    id: 'a',
    artist: 'Renaud',
    title: 'Mistral Gagnant',
    folder: 'French/Renaud - Mistral Gagnant',
    txtFile: 'Renaud - Mistral Gagnant.txt',
  },
  {
    id: 'b',
    artist: 'Amel Bent',
    title: 'Ma Philosophie',
    folder: 'French/Amel Bent - Ma Philosophie',
    txtFile: 'Amel Bent - Ma Philosophie.txt',
  },
];
const catalog = { getSongs: () => /** @type {any} */ (SONGS) };

describe('createUsdx', () => {
  /** @type {string} */
  let dir;
  before(async () => {
    dir = await mkdtemp(path.join(tmpdir(), 'usdx-'));
  });
  after(() => rm(dir, { recursive: true, force: true }));

  it('sans ULTRASTAR_DIR : indisponible', async () => {
    const usdx = createUsdx({ database: null, errorLog: null, catalog });
    assert.equal((await usdx.getStats()).reason, 'NOT_CONFIGURED');
    assert.equal((await usdx.getLog()).reason, 'NOT_CONFIGURED');
  });

  it('fichiers absents ou node:sqlite indisponible', async () => {
    const missing = createUsdx({
      database: path.join(dir, 'x.db'),
      errorLog: path.join(dir, 'x.log'),
      catalog,
    });
    assert.equal((await missing.getStats()).reason, 'NOT_FOUND');
    assert.equal((await missing.getLog()).reason, 'NOT_FOUND');

    const file = path.join(dir, 'vide.db');
    await writeFile(file, '');
    const noSqlite = createUsdx({
      database: file,
      errorLog: null,
      catalog,
      loadSqlite: async () => null,
    });
    assert.equal((await noSqlite.getStats()).reason, 'SQLITE_UNAVAILABLE');
  });

  it('base illisible', async (t) => {
    if (!sqlite) return t.skip('node:sqlite indisponible');
    const file = path.join(dir, 'pas-une-base.db');
    await writeFile(file, 'ceci n’est pas une base SQLite, mais un texte assez long pour être lu');
    const usdx = createUsdx({ database: file, errorLog: null, catalog });
    assert.equal((await usdx.getStats()).reason, 'UNREADABLE');
  });

  it('passages et scores reliés aux chansons par artiste / titre (casse, accents)', async (t) => {
    if (!sqlite) return t.skip('node:sqlite indisponible');
    const file = path.join(dir, 'Ultrastar.db');
    const db = new sqlite.DatabaseSync(file);
    db.exec(`
      CREATE TABLE us_songs (ID INTEGER PRIMARY KEY, Artist TEXT, Title TEXT, TimesPlayed INTEGER);
      CREATE TABLE us_scores (SongID INTEGER, Difficulty INTEGER, Player TEXT, Score INTEGER, Date INTEGER);
      INSERT INTO us_songs VALUES (1, 'RENAUD', 'Mistral gagnant', 6), (2, 'Inconnu', 'Renommée', 2),
        (3, 'Amel Bent', 'Ma Philosophie', 0);
      INSERT INTO us_scores VALUES (1, 0, 'Joueur1', 7000, 1752361408), (1, 2, 'Joueur2', 9380, NULL);
    `);
    db.close();

    const stats = await createUsdx({ database: file, errorLog: null, catalog }).getStats();
    assert.equal(stats.available, true);
    assert.deepEqual(Object.keys(stats.songs), ['a']);
    assert.equal(stats.songs.a.timesPlayed, 6);
    assert.deepEqual(stats.songs.a.scores, [
      { score: 9380, player: 'Joueur2', difficulty: 'hard', date: null },
      { score: 7000, player: 'Joueur1', difficulty: 'easy', date: '2025-07-12T23:03:28.000Z' },
    ]);
    assert.deepEqual(stats.unmatched, [{ artist: 'Inconnu', title: 'Renommée', timesPlayed: 2 }]);
  });

  it('journal : erreurs reliées aux chansons par chemin ou par playlist', async () => {
    const file = path.join(dir, 'Error.log');
    await writeFile(
      file,
      [
        '2026-11-27 19:01:57.559 UltraStar Deluxe - www.usdx.eu - v2026.11.0 Error Log',
        '2026-11-27 19:01:59.000 ERROR:  Audio/MP3 tag/file missing: C:\\songs\\French\\Renaud - Mistral Gagnant\\Renaud - Mistral Gagnant.txt',
        '2026-11-27 19:02:00.000 ERROR:  Could not find Song in Playlist: Top.upl, Amel Bent : Ma philosophie',
        '2026-11-27 19:02:01.000 WARN:   No MIDI input devices found. [UMidiInput.OpenMidiIn]',
      ].join('\r\n'),
    );
    const log = await createUsdx({ database: null, errorLog: file, catalog }).getLog();
    assert.equal(log.version, 'v2026.11.0');
    assert.deepEqual(
      log.entries.map((e) => e.songId),
      ['a', 'b', null],
    );
  });
});
