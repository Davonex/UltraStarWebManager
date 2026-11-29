// @ts-check
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  coverArtArchiveCover,
  discogsCover,
  imageTypeOf,
  isAllowedCoverUrl,
} from '../../src/parsers/coverImage.js';

describe('isAllowedCoverUrl', () => {
  it('HTTPS de Discogs ou du Cover Art Archive seulement', () => {
    for (const url of [
      'https://i.discogs.com/abc/rs:fit/w:600/x.jpeg',
      'https://coverartarchive.org/release-group/x/front-1200',
      'https://ia800300.us.archive.org/1/items/mbid-x/x-1200.jpg',
    ]) {
      assert.equal(isAllowedCoverUrl(url), true, url);
    }
    for (const url of [
      'http://i.discogs.com/x.jpg',
      'https://evil.example/x.jpg',
      'https://i.discogs.com.evil.example/x.jpg',
      'https://user:pw@i.discogs.com/x.jpg',
      'https://i.discogs.com:8443/x.jpg',
      'https://127.0.0.1/x.jpg',
      'file:///etc/passwd',
      'pas une adresse',
    ]) {
      assert.equal(isAllowedCoverUrl(url), false, url);
    }
  });
});

describe('imageTypeOf', () => {
  it('reconnaît JPEG et PNG par leurs premiers octets', () => {
    assert.equal(imageTypeOf(Uint8Array.from([0xff, 0xd8, 0xff, 0xe0])), 'jpg');
    assert.equal(
      imageTypeOf(Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])),
      'png',
    );
    assert.equal(imageTypeOf(Buffer.from('<html>')), null);
    assert.equal(imageTypeOf(new Uint8Array()), null);
  });
});

describe('pochettes proposées', () => {
  it('Discogs : image principale, sinon la première ; site non autorisé ignoré', () => {
    assert.deepEqual(
      discogsCover({
        images: [
          { type: 'secondary', uri: 'https://i.discogs.com/b.jpg', width: 300, height: 300 },
          { type: 'primary', uri: 'https://i.discogs.com/a.jpg', width: 600, height: 600 },
        ],
      }),
      { url: 'https://i.discogs.com/a.jpg', width: 600, height: 600 },
    );
    assert.equal(discogsCover({ images: [{ uri: 'https://evil.example/a.jpg' }] }), null);
    assert.equal(discogsCover({}), null);
  });

  it('Cover Art Archive : face en 1200 px (http → https), sinon rien', () => {
    assert.deepEqual(
      coverArtArchiveCover({
        images: [
          { front: false, image: 'https://coverartarchive.org/back.jpg' },
          {
            front: true,
            image: 'http://coverartarchive.org/release/x/1.jpg',
            thumbnails: { 1200: 'http://coverartarchive.org/release/x/1-1200.jpg' },
          },
        ],
      }),
      { url: 'https://coverartarchive.org/release/x/1-1200.jpg', width: null, height: null },
    );
    assert.equal(coverArtArchiveCover({ images: [{ front: false }] }), null);
    assert.equal(coverArtArchiveCover(null), null);
  });
});
