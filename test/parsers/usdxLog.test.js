// @ts-check
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { findSongByPath, parseUsdxLog, songPathKey } from '../../src/parsers/usdxLog.js';

const LOG = [
  '\uFEFF2026-11-27 19:01:57.559 UltraStar Deluxe - www.usdx.eu - v2026.11.0 Error Log',
  '2026-11-27 19:01:57.559 Date: 27/11/2026 Time: 19:01:57',
  '2026-11-27 19:01:57.559 -------------------',
  '2026-11-27 19:01:57.765 STATUS: Load Language [Initialization]',
  '2026-11-27 19:01:58.100 WARN:   No MIDI input devices found. [UMidiInput.OpenMidiIn]',
  '2026-11-27 19:01:59.000 ERROR:  Audio/MP3 tag/file missing: C:\\Songs\\French\\A - T\\A - T.txt',
  '2026-11-27 19:01:59.001 ERROR:  AnalyseFile failed for "C:\\Songs\\French\\A - T\\A - T.txt".',
  '2026-11-27 19:02:00.000 ERROR:  Could not find Song in Playlist: Top 80.upl, Peter et Sloane : Besoin de rien',
  'ligne sans date',
].join('\r\n');

describe('parseUsdxLog', () => {
  it('garde les avertissements et erreurs, avec version, début, contexte, chemin et playlist', () => {
    const log = parseUsdxLog(LOG);
    assert.equal(log.version, 'v2026.11.0');
    assert.equal(log.startedAt, '2026-11-27 19:01:57');
    assert.equal(log.entries.length, 4);

    const [warn, missing, analyse, playlist] = log.entries;
    assert.deepEqual(warn, {
      time: '2026-11-27 19:01:58',
      level: 'WARN',
      message: 'No MIDI input devices found.',
      context: 'UMidiInput.OpenMidiIn',
      songPath: null,
      playlistMiss: null,
    });
    assert.equal(missing.songPath, 'C:\\Songs\\French\\A - T\\A - T.txt');
    assert.equal(analyse.songPath, 'C:\\Songs\\French\\A - T\\A - T.txt');
    assert.deepEqual(playlist.playlistMiss, {
      file: 'Top 80.upl',
      artist: 'Peter et Sloane',
      title: 'Besoin de rien',
    });
  });

  it('journal vide', () => {
    assert.deepEqual(parseUsdxLog(''), { version: null, startedAt: null, entries: [] });
  });
});

describe('findSongByPath', () => {
  it('retrouve la chanson par suffixe, sans tenir compte de la casse ni des séparateurs', () => {
    const index = new Map([[songPathKey('French/A - T/A - T.txt'), 'id1']]);
    assert.equal(findSongByPath('C:\\Users\\X\\songs\\French\\a - t\\A - T.txt', index), 'id1');
    assert.equal(findSongByPath('\\\\nas\\songs\\French\\A - T\\A - T.txt', index), 'id1');
    assert.equal(findSongByPath('C:\\songs\\Autre\\A - T.txt', index), null);
  });
});
