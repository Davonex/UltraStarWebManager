// @ts-check
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createPreviewPlayer } from '../../public/js/previewPlayer.js';

/**
 * Élément <audio> simulé : les tests déclenchent eux-mêmes les événements du navigateur.
 */
class FakeAudio extends EventTarget {
  constructor() {
    super();
    /** @type {string | null} */
    this.srcAttribute = null;
    this.currentTime = 0;
    this.duration = Number.NaN;
    this.volume = 1;
    this.paused = true;
    this.ended = false;
  }

  /** @param {string} value */
  set src(value) {
    this.srcAttribute = value;
  }

  get src() {
    return this.srcAttribute ?? '';
  }

  /** @param {string} name */
  getAttribute(name) {
    return name === 'src' ? this.srcAttribute : null;
  }

  /** @param {string} name */
  removeAttribute(name) {
    if (name === 'src') this.srcAttribute = null;
  }

  load() {}

  play() {
    this.paused = false;
    this.dispatchEvent(new Event('playing'));
    return Promise.resolve();
  }

  pause() {
    this.paused = true;
    this.dispatchEvent(new Event('pause'));
  }

  /** Le navigateur a lu la durée du fichier. */
  loaded(duration = 200) {
    this.duration = duration;
    this.dispatchEvent(new Event('loadedmetadata'));
  }

  /** La lecture avance jusqu'à `seconds`. */
  at(/** @type {number} */ seconds) {
    this.currentTime = seconds;
    this.dispatchEvent(new Event('timeupdate'));
  }
}

/**
 * @param {Partial<import('../../public/js/api.js').Song>} [overrides]
 * @returns {import('../../public/js/api.js').Song}
 */
const song = (overrides = {}) => ({
  id: 'zen',
  folder: '',
  txtFile: '',
  video: null,
  title: 'Zen',
  artist: 'Zazie',
  year: null,
  decade: null,
  genres: [],
  languages: [],
  editions: [],
  creators: [],
  tags: [],
  isDuet: false,
  previewStart: 45,
  previewSource: 'tag',
  videoGap: 0,
  files: { audio: 'z.mp3', cover: null, background: null, video: null },
  warnings: [],
  modifiedAt: 0,
  ...overrides,
});

/** Lecteur branché sur un faux <audio>, avec les appels reçus. */
function setup() {
  const audio = new FakeAudio();
  /** @type {import('../../public/js/api.js').Song[]} */
  const ended = [];
  /** @type {import('../../public/js/api.js').Song[]} */
  const failed = [];
  /** @type {import('../../public/js/previewPlayer.js').PlayerState[]} */
  const states = [];
  const player = createPreviewPlayer(
    /** @type {HTMLAudioElement} */ (/** @type {unknown} */ (audio)),
    {
      onChange: (state) => states.push(state),
      onEnded: (s) => ended.push(s),
      onFailed: (s) => failed.push(s),
    },
  );
  return { audio, player, ended, failed, last: () => states[states.length - 1] };
}

describe('lecteur de preview', () => {
  it('aperçu inchangé : démarre à #PREVIEWSTART et s’arrête après 30 s', () => {
    const { audio, player, ended, last } = setup();
    const zen = song();
    player.toggle(zen);
    audio.loaded(200);
    assert.equal(audio.currentTime, 45);
    assert.deepEqual(last().window, { start: 45, end: 75 });
    assert.equal(last().mode, 'preview');
    audio.at(75);
    assert.equal(last().status, 'idle');
    assert.deepEqual(ended, [zen]);
  });

  it('chanson complète : du début à la fin du fichier', () => {
    const { audio, player, last } = setup();
    player.play(song(), { mode: 'full' });
    audio.loaded(200);
    assert.equal(audio.currentTime, 0);
    assert.deepEqual(last().window, { start: 0, end: 200 });
    assert.equal(last().mode, 'full');
  });

  it('le gain ReplayGain baisse le volume', () => {
    const { audio, player } = setup();
    player.setVolume(0.8);
    player.play(song(), { gain: 0.5 });
    audio.loaded(200);
    audio.at(50);
    assert.ok(Math.abs(audio.volume - 0.4) < 1e-9);
  });

  it('stop manuel : la fin n’est pas signalée', () => {
    const { audio, player, ended } = setup();
    player.play(song());
    audio.loaded(200);
    player.stop();
    audio.dispatchEvent(new Event('ended'));
    assert.deepEqual(ended, []);
  });

  it('fin signalée une seule fois (timeupdate puis ended)', () => {
    const { audio, player, ended } = setup();
    player.play(song(), { mode: 'full' });
    audio.loaded(200);
    audio.ended = true;
    audio.at(200);
    audio.dispatchEvent(new Event('ended'));
    assert.equal(ended.length, 1);
  });

  it('erreur de chargement : échec signalé', () => {
    const { audio, player, failed, last } = setup();
    const zen = song();
    player.play(zen);
    audio.dispatchEvent(new Event('error'));
    assert.equal(last().status, 'error');
    assert.deepEqual(failed, [zen]);
  });

  it('déplacement en mode complet : la fin reste celle de la chanson', () => {
    const { audio, player, last } = setup();
    player.play(song(), { mode: 'full' });
    audio.loaded(200);
    audio.at(10);
    player.seek(100);
    assert.deepEqual(last().window, { start: 100, end: 200 });
  });

  it('position de lecture exacte, pour suivre les paroles', () => {
    const { audio, player } = setup();
    player.play(song());
    audio.loaded(200);
    audio.currentTime = 47.25;
    assert.equal(player.currentTime(), 47.25);
  });
});
