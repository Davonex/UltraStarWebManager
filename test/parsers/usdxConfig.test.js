// @ts-check
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { parseUsdxSongDirs } from '../../src/parsers/usdxConfig.js';

describe('parseUsdxSongDirs', () => {
  it('lit SongDir1, SongDir2… de [Directories], ignore les lignes commentées et les autres sections', () => {
    const ini = [
      '[Game]',
      'SongDir1=X:\\pas-ici',
      '[Directories]',
      '#SongDir1=\\\\192.168.1.9\\music\\ultrastar\\songs',
      'SongDir1=C:\\Users\\Didie\\Ultrastar\\songs',
      'SongDir2 = E:\\songs ',
      'WebScoresDir=',
      '[Sound]',
    ].join('\r\n');
    assert.deepEqual(parseUsdxSongDirs(ini), ['C:\\Users\\Didie\\Ultrastar\\songs', 'E:\\songs']);
    assert.deepEqual(parseUsdxSongDirs(''), []);
  });
});
