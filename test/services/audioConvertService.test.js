// @ts-check
import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { describe, it } from 'node:test';
import { createAudioConverter } from '../../src/services/audioConvertService.js';
import { createCatalog } from '../../src/services/catalogService.js';
import { createSongEditor, SongEditError } from '../../src/services/songEditService.js';
import { createFakeFfmpeg, FAKE_MP3 } from '../helpers/fakeFfmpeg.js';
import { createSongLibrary } from '../helpers/songLibrary.js';

const silentLogger = { info() {}, warn() {}, error() {} };
const WAV = Buffer.from('RIFF\x00\x00\x00\x00WAVEfmt ', 'latin1');
/** @param {string} title @param {string} audio @param {string} [video] */
const txt = (title, audio, video) =>
  `#TITLE:${title}\r\n#ARTIST:A\r\n#MP3:${audio}\r\n${video ? `#VIDEO:${video}\r\n` : ''}#BPM:300\r\n: 0 1 0 la\r\nE\r\n`;

/**
 * @param {Record<string, string | Buffer>} files
 * @param {boolean} [backupOriginal]
 */
async function setup(files, backupOriginal = true) {
  const library = await createSongLibrary(files);
  const songDir = path.join(library.root, 'lib');
  const backupDir = path.join(library.root, 'backups');
  const catalog = createCatalog({ songDir, logger: silentLogger });
  await catalog.load();
  const editor = createSongEditor({ catalog, backupDir, logger: silentLogger });
  const ffmpeg = createFakeFfmpeg();
  const audio = createAudioConverter({
    catalog,
    editor,
    ffmpeg,
    backupDir,
    backupOriginal: () => backupOriginal,
    logger: silentLogger,
  });
  /** @param {string} title */
  const songOf = (title) => {
    const song = catalog.getSongs().find((s) => s.title === title);
    assert.ok(song);
    return song;
  };
  /** @param {string} name */
  const read = (name) => readFile(path.join(songDir, 's', name));
  const list = async () => (await readdir(path.join(songDir, 's'))).sort();
  return { library, catalog, audio, ffmpeg, songOf, read, list, backupDir };
}

describe('audioConvertService', () => {
  it('OGG → MP3 : solo et duo mis à jour, original sauvegardé puis retiré, avertissement levé', async () => {
    const app = await setup({
      'lib/s/solo.txt': txt('Solo', 'a.ogg'),
      'lib/s/duo.txt': txt('Duo', 'a.ogg'),
      'lib/s/a.ogg': 'OGG',
    });
    try {
      const solo = app.songOf('Solo');
      assert.ok(solo.warnings.some((w) => w.code === 'AUDIO_NOT_MP3'));
      const dry = await app.audio.convertToMp3(solo.id, {
        expectedModifiedAt: solo.modifiedAt,
        dryRun: true,
      });
      assert.deepEqual(
        { ...dry.plan, txtFiles: [...dry.plan.txtFiles].sort() },
        {
          from: 'a.ogg',
          to: 'a.mp3',
          replaces: false,
          keepOriginal: true,
          txtFiles: ['duo.txt', 'solo.txt'],
        },
      );
      assert.deepEqual(app.ffmpeg.calls, []);

      const result = await app.audio.convertToMp3(solo.id, { expectedModifiedAt: solo.modifiedAt });
      assert.deepEqual(result.headers, ['MP3']);
      assert.ok(result.backup);
      assert.deepEqual(await app.list(), ['a.mp3', 'duo.txt', 'solo.txt']);
      assert.deepEqual(await app.read('a.mp3'), FAKE_MP3);
      for (const name of ['solo.txt', 'duo.txt']) {
        assert.match((await app.read(name)).toString('utf8'), /#MP3:a\.mp3\r\n/);
      }
      assert.deepEqual(
        await readFile(path.join(app.backupDir, String(result.backup))),
        Buffer.from('OGG'),
      );
      assert.ok(!app.songOf('Duo').warnings.some((w) => w.code === 'AUDIO_NOT_MP3'));
    } finally {
      await app.library.cleanup();
    }
  });

  it('faux MP3 (WAV) : remplacé sous le même nom, .txt inchangé ; sans sauvegarde si désactivée', async () => {
    const app = await setup({ 'lib/s/a.txt': txt('Wav', 'a.mp3'), 'lib/s/a.mp3': WAV }, false);
    try {
      const song = app.songOf('Wav');
      const before = await app.read('a.txt');
      const result = await app.audio.convertToMp3(song.id, { expectedModifiedAt: song.modifiedAt });
      assert.equal(result.plan.replaces, true);
      assert.equal(result.backup, null);
      assert.deepEqual(await app.read('a.mp3'), FAKE_MP3);
      assert.deepEqual(await app.read('a.txt'), before);
      assert.ok(!app.songOf('Wav').warnings.some((w) => w.code === 'AUDIO_NOT_MP3'));
    } finally {
      await app.library.cleanup();
    }
  });

  it('refus : déjà en MP3, vidéo qui sert de musique, MP3 cible existant, .txt modifié', async () => {
    const app = await setup({
      'lib/s/a.txt': txt('Mp3', 'ok.mp3'),
      'lib/s/ok.mp3': FAKE_MP3,
      'lib/s/b.txt': txt('Clip', 'clip.mp4', 'clip.mp4'),
      'lib/s/clip.mp4': 'MP4',
      'lib/s/c.txt': txt('Exists', 'c.ogg'),
      'lib/s/c.ogg': 'OGG',
      'lib/s/c.mp3': FAKE_MP3,
    });
    try {
      /** @param {string} title @param {string} code @param {number} [mtime] */
      const refused = (title, code, mtime) => {
        const song = app.songOf(title);
        return assert.rejects(
          app.audio.convertToMp3(song.id, { expectedModifiedAt: mtime ?? song.modifiedAt }),
          (error) => error instanceof SongEditError && error.code === code,
        );
      };
      await refused('Mp3', 'AUDIO_ALREADY_MP3');
      await refused('Clip', 'VIDEO_IS_AUDIO');
      await refused('Exists', 'AUDIO_TARGET_EXISTS');
      const app2 = await setup({ 'lib/s/a.txt': txt('Ogg', 'a.ogg'), 'lib/s/a.ogg': 'OGG' });
      try {
        const song = app2.songOf('Ogg');
        await assert.rejects(
          app2.audio.convertToMp3(song.id, { expectedModifiedAt: 1 }),
          (error) => error instanceof SongEditError && error.code === 'SONG_CHANGED',
        );
      } finally {
        await app2.library.cleanup();
      }
    } finally {
      await app.library.cleanup();
    }
  });
});
