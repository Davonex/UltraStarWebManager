// @ts-check
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { filesForHeader, fitsFileHeader } from '../../src/parsers/mediaFiles.js';

describe('mediaFiles', () => {
  it('extensions par en-tête (casse ignorée)', () => {
    assert.equal(fitsFileHeader('BACKGROUND', 'fond.JPG'), true);
    assert.equal(fitsFileHeader('BACKGROUND', 'clip.mp4'), false);
    assert.equal(fitsFileHeader('AUDIO', 'a.ogg'), true);
    assert.equal(fitsFileHeader('VIDEO', 'clip.avi'), true);
    assert.equal(fitsFileHeader('COVER', 'sans-extension'), false);
  });

  it('fichiers proposés : ceux du bon type, triés, sans fichiers cachés', () => {
    const names = ['b.png', 'a [CO].jpg', '.thumb.jpg', 'a.txt', 'a.mp3'];
    assert.deepEqual(filesForHeader('COVER', names), ['a [CO].jpg', 'b.png']);
  });
});
