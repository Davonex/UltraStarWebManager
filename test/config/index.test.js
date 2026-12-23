// @ts-check
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';
import { isLoopbackHost, loadConfig } from '../../src/config/index.js';

const KEY_R = 'lecture-123456';
const KEY_W = 'ecriture-123456';

describe('loadConfig', () => {
  it('valeurs par défaut : écoute sur ce PC, sans clé, localhost de confiance', () => {
    const config = loadConfig({});
    assert.equal(config.host, '127.0.0.1');
    assert.equal(config.port, 3000);
    assert.deepEqual(config.accessKeys, { read: null, write: null, admin: null });
    assert.equal(config.trustLocalhost, true);
    assert.equal(config.sessionDays, 30);
  });

  it('lit les clés, les hôtes autorisés et TRUST_LOCALHOST', () => {
    const config = loadConfig({
      READ_KEY: KEY_R,
      WRITE_KEY: KEY_W,
      ALLOWED_HOSTS: ' Karaoke.local , 192.168.1.20 ',
      TRUST_LOCALHOST: 'false',
    });
    assert.deepEqual(config.accessKeys, { read: KEY_R, write: KEY_W, admin: null });
    assert.deepEqual(config.allowedHosts, ['karaoke.local', '192.168.1.20']);
    assert.equal(config.trustLocalhost, false);
  });

  it('refuse d’ouvrir au réseau sans clé', () => {
    assert.throws(() => loadConfig({ HOST: '0.0.0.0' }), /WRITE_KEY or ADMIN_KEY/);
    assert.doesNotThrow(() => loadConfig({ HOST: '0.0.0.0', READ_KEY: KEY_R }));
    assert.doesNotThrow(() => loadConfig({ HOST: '0.0.0.0', WRITE_KEY: KEY_W }));
  });

  it('READ_KEY vide : lecture publique', () => {
    assert.equal(loadConfig({ WRITE_KEY: KEY_W }).publicRead, true);
    assert.equal(loadConfig({ READ_KEY: KEY_R }).publicRead, false);
  });

  it('refuse une clé trop courte ou deux clés identiques', () => {
    assert.throws(() => loadConfig({ READ_KEY: 'court' }), /at least 12/);
    assert.throws(() => loadConfig({ READ_KEY: KEY_R, ADMIN_KEY: KEY_R }), /different/);
  });

  it('ULTRASTAR_DIR : en déduit pochettes, base, journal, playlists et SongDir1 de config.ini', async () => {
    const dir = await mkdtemp(path.join(tmpdir(), 'usdx-'));
    try {
      await writeFile(
        path.join(dir, 'config.ini'),
        '[Directories]\r\nSongDir1=D:\\Karaoke\\songs\r\n',
      );
      const config = loadConfig({ ULTRASTAR_DIR: dir });
      assert.equal(config.ultrastarDir, dir);
      assert.equal(config.songDir, 'D:\\Karaoke\\songs');
      assert.equal(config.playlistDir, path.join(dir, 'playlists'));
      assert.equal(config.categoryCoversDir, path.join(dir, 'covers'));
      assert.equal(config.usdxDatabase, path.join(dir, 'Ultrastar.db'));
      assert.equal(config.usdxErrorLog, path.join(dir, 'Error.log'));

      // Les variables explicites restent prioritaires.
      const explicit = loadConfig({ ULTRASTAR_DIR: dir, SONG_DIR: 'S', PLAYLIST_DIR: 'P' });
      assert.equal(explicit.songDir, 'S');
      assert.equal(explicit.playlistDir, 'P');
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('sans ULTRASTAR_DIR ni config.ini lisible : chemins UltraStar à null', () => {
    const config = loadConfig({});
    assert.equal(config.ultrastarDir, null);
    assert.equal(config.usdxDatabase, null);
    assert.equal(config.usdxErrorLog, null);
    assert.equal(loadConfig({ ULTRASTAR_DIR: path.join(tmpdir(), 'absent-usdx') }).songDir, null);
  });

  it('refuse un port ou une durée de session invalides', () => {
    assert.throws(() => loadConfig({ PORT: '99999' }), /PORT/);
    assert.throws(() => loadConfig({ SESSION_DAYS: '0' }), /SESSION_DAYS/);
  });
});

describe('isLoopbackHost', () => {
  it('reconnaît les adresses de ce PC', () => {
    for (const host of ['127.0.0.1', 'localhost', '::1', '[::1]', 'LOCALHOST']) {
      assert.equal(isLoopbackHost(host), true, host);
    }
    assert.equal(isLoopbackHost('0.0.0.0'), false);
    assert.equal(isLoopbackHost('192.168.1.20'), false);
  });
});

describe('DISCOGS_TOKEN', () => {
  it('jeton lu et nettoyé ; absent = null', () => {
    assert.equal(loadConfig({ DISCOGS_TOKEN: ' abc ' }).discogsToken, 'abc');
    assert.equal(loadConfig({}).discogsToken, null);
  });
});

describe('MVSEP_TOKEN', () => {
  it('clé facultative, espaces retirés', () => {
    assert.equal(loadConfig({ MVSEP_TOKEN: ' abc ' }).mvsepToken, 'abc');
    assert.equal(loadConfig({}).mvsepToken, null);
  });
});
