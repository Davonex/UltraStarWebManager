// @ts-check
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  backdropKind,
  bandLines,
  cardPhase,
  createJukeboxQueue,
  metaParts,
  previousAction,
  replayGainFactor,
  shuffled,
} from '../../public/js/jukeboxCore.js';

/**
 * @param {Partial<import('../../public/js/api.js').Song>} overrides
 * @returns {import('../../public/js/api.js').Song}
 */
const song = (overrides) => ({
  id: 'x',
  folder: '',
  txtFile: '',
  video: null,
  title: null,
  artist: null,
  year: null,
  decade: null,
  genres: [],
  languages: [],
  editions: [],
  creators: [],
  tags: [],
  isDuet: false,
  previewStart: null,
  previewSource: null,
  videoGap: 0,
  files: { audio: null, cover: null, background: null, video: null },
  warnings: [],
  modifiedAt: 0,
  ...overrides,
});

/** @param {{ audio?: string, cover?: string, background?: string, video?: string }} files */
const withFiles = (files) =>
  song({ files: { audio: null, cover: null, background: null, video: null, ...files } });

/**
 * Phrase de paroles minimale.
 * @param {number} start
 * @param {number} end
 */
const line = (start, end) => ({ player: /** @type {0} */ (0), start, end, syllables: [] });

describe('shuffled', () => {
  it('rend une copie mélangée et laisse l’original intact', () => {
    const items = [1, 2, 3, 4];
    const result = shuffled(items, () => 0);
    assert.deepEqual(items, [1, 2, 3, 4]);
    assert.notDeepEqual(result, items);
    assert.deepEqual([...result].sort(), [1, 2, 3, 4]);
  });
});

describe('createJukeboxQueue', () => {
  it('avance dans l’ordre puis s’arrête en fin de file sans boucle', () => {
    const queue = createJukeboxQueue(['a', 'b', 'c'], { shuffle: false, loop: false });
    assert.equal(queue.current(), 'a');
    assert.equal(queue.advance(), 'b');
    assert.deepEqual(queue.position(), { index: 1, total: 3 });
    assert.equal(queue.advance(), 'c');
    assert.equal(queue.advance(), null);
    assert.equal(queue.current(), null);
  });

  it('précédent : reste sur la première chanson au début', () => {
    const queue = createJukeboxQueue(['a', 'b', 'c'], { shuffle: false, loop: false });
    assert.equal(queue.back(), 'a');
    queue.advance();
    queue.advance();
    assert.equal(queue.back(), 'b');
  });

  it('avec boucle : reprend au début après la dernière', () => {
    const queue = createJukeboxQueue(['a', 'b', 'c'], { shuffle: false, loop: true });
    queue.advance();
    queue.advance();
    assert.equal(queue.advance(), 'a');
    assert.deepEqual(queue.position(), { index: 0, total: 3 });
  });

  it('boucle + aléatoire : remélange à chaque tour', () => {
    let calls = 0;
    const random = () => {
      calls++;
      return 0.5;
    };
    const queue = createJukeboxQueue(['a', 'b', 'c'], { shuffle: true, loop: true, random });
    const afterFirstShuffle = calls;
    assert.ok(afterFirstShuffle > 0);
    queue.advance();
    queue.advance();
    queue.advance();
    assert.ok(calls > afterFirstShuffle);
  });

  it('file vide : aucune chanson', () => {
    const queue = createJukeboxQueue([], { shuffle: false, loop: true });
    assert.equal(queue.current(), null);
    assert.equal(queue.advance(), null);
    assert.deepEqual(queue.position(), { index: 0, total: 0 });
  });

  it('échecs consécutifs : tout a échoué quand chaque chanson a échoué', () => {
    const queue = createJukeboxQueue(['a', 'b', 'c'], { shuffle: false, loop: true });
    queue.noteFailure();
    queue.advance();
    queue.noteFailure();
    queue.advance();
    assert.equal(queue.allFailed(), false);
    queue.noteFailure();
    assert.equal(queue.allFailed(), true);
  });

  it('chansons lues puis passées : les échecs des autres ne suffisent pas à tout arrêter', () => {
    const queue = createJukeboxQueue(['a', 'b', 'c', 'd'], { shuffle: false, loop: true });
    for (let turn = 0; turn < 3; turn++) {
      queue.advance(); // « a » jouée puis passée avec « suivant »
      queue.noteFailure(); // « b » illisible
      queue.advance();
      queue.advance(); // « c » jouée puis passée
      queue.noteFailure(); // « d » illisible
      queue.advance();
    }
    assert.equal(queue.allFailed(), false);
  });

  it('aléatoire en boucle : la même chanson illisible deux fois ne compte qu’une fois', () => {
    // random = 0 : le mélange donne b, c, a à chaque tour.
    const queue = createJukeboxQueue(['a', 'b', 'c'], {
      shuffle: true,
      loop: true,
      random: () => 0,
    });
    const failing = new Set(['b', 'c']);
    for (let step = 0; step < 4; step++) {
      if (failing.has(String(queue.current()))) queue.noteFailure();
      queue.advance();
    }
    assert.equal(queue.allFailed(), false);
  });

  it('playlist avec doublons : tout a échoué quand chaque chanson distincte a échoué', () => {
    const queue = createJukeboxQueue(['a', 'a'], { shuffle: false, loop: true });
    queue.noteFailure();
    assert.equal(queue.allFailed(), true);
  });

  it('une chanson lue remet le compte des échecs à zéro', () => {
    const queue = createJukeboxQueue(['a', 'b', 'c'], { shuffle: false, loop: true });
    queue.noteFailure();
    queue.noteFailure();
    queue.notePlaying();
    queue.noteFailure();
    assert.equal(queue.allFailed(), false);
  });
});

describe('replayGainFactor', () => {
  it('applique la marge de 6 dB, sans jamais dépasser 1', () => {
    assert.ok(Math.abs(replayGainFactor({ trackGain: 0 }) - 0.501) < 0.001);
    assert.ok(Math.abs(replayGainFactor({ trackGain: -6 }) - 0.251) < 0.001);
    assert.equal(replayGainFactor({ trackGain: 6 }), 1);
    assert.equal(replayGainFactor({ trackGain: 12 }), 1);
  });

  it('sans ReplayGain : même marge qu’une chanson à 0 dB (pas plus fort que les autres)', () => {
    const headroom = replayGainFactor({ trackGain: 0 });
    assert.equal(replayGainFactor(null), headroom);
    assert.equal(replayGainFactor(undefined), headroom);
    assert.equal(replayGainFactor({ trackGain: null }), headroom);
  });
});

describe('previousAction', () => {
  it('revient au début de la chanson si elle joue depuis plus de 3 s', () => {
    assert.equal(previousAction(2, 10), 'restart');
  });

  it('chanson précédente si elle vient de commencer', () => {
    assert.equal(previousAction(2, 1), 'previous');
  });

  it('première chanson : revient à son début', () => {
    assert.equal(previousAction(0, 1), 'restart');
  });
});

describe('cardPhase', () => {
  it('avec vidéo : carte au début, puis rappel discret', () => {
    assert.equal(cardPhase(2, true), 'card');
    assert.equal(cardPhase(7, true), 'recall');
  });

  it('sans vidéo : la carte reste affichée', () => {
    assert.equal(cardPhase(60, false), 'card');
  });
});

describe('backdropKind', () => {
  it('vidéo lisible par le navigateur en priorité', () => {
    assert.equal(backdropKind(withFiles({ video: 'x.mp4', background: 'bg.jpg' })), 'video');
  });

  it('vidéo illisible : image de fond', () => {
    assert.equal(backdropKind(withFiles({ video: 'x.avi', background: 'bg.jpg' })), 'background');
  });

  it('vidéo qui n’a pas pu être décodée : image de fond, sinon pochette', () => {
    const broken = { isVideoBroken: true };
    assert.equal(
      backdropKind(withFiles({ video: 'x.mp4', background: 'bg.jpg' }), broken),
      'background',
    );
    assert.equal(backdropKind(withFiles({ video: 'x.mp4', cover: 'co.jpg' }), broken), 'cover');
  });

  it('sans fond : pochette, sinon rien', () => {
    assert.equal(backdropKind(withFiles({ cover: 'co.jpg' })), 'cover');
    assert.equal(backdropKind(withFiles({})), 'none');
  });
});

describe('metaParts', () => {
  it('année, genres et langues, sans les vides', () => {
    assert.deepEqual(metaParts(song({ year: 1978, genres: ['Rock'], languages: ['English'] })), [
      '1978',
      'Rock',
      'English',
    ]);
    assert.deepEqual(metaParts(song({ genres: ['Pop', 'Rock'], languages: ['English'] })), [
      'Pop, Rock',
      'English',
    ]);
    assert.deepEqual(metaParts(song({})), []);
  });
});

describe('bandLines', () => {
  const lines = [line(1, 3), line(4, 6), line(7, 9)];

  it('avant la première phrase : seulement la suivante', () => {
    assert.deepEqual(bandLines(lines, 0), { current: null, next: lines[0] });
  });

  it('pendant une phrase : elle et la suivante', () => {
    assert.deepEqual(bandLines(lines, 5), { current: lines[1], next: lines[2] });
  });

  it('pendant la dernière : pas de suivante', () => {
    assert.deepEqual(bandLines(lines, 8), { current: lines[2], next: null });
  });

  it('sans paroles : rien', () => {
    assert.deepEqual(bandLines([], 5), { current: null, next: null });
  });
});
