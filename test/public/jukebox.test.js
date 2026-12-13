// @ts-check
import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it, mock } from 'node:test';
import { createJukebox, PAUSE_BETWEEN_SONGS_MS } from '../../public/js/jukebox.js';
import { replayGainFactor } from '../../public/js/jukeboxCore.js';

/** @typedef {import('../../public/js/api.js').Song} Song */

/**
 * @param {string} id
 * @param {Partial<Song>} [overrides]
 * @returns {Song}
 */
const song = (id, overrides = {}) =>
  /** @type {Song} */ ({
    id,
    title: id,
    artist: 'Artiste',
    files: { audio: `${id}.mp3`, cover: null, background: null, video: null },
    ...overrides,
  });

const SONGS = [
  song('a', {
    replayGain: { trackGain: 0, trackPeak: null, albumGain: null, albumPeak: null, source: 'id3' },
  }),
  song('b'),
  song('c'),
];

/** Faux lecteur : enregistre ce qu'on lui demande. */
function fakePlayer() {
  return {
    /** @type {{ id: string, mode?: string, gain?: number }[]} */
    plays: [],
    stops: 0,
    /** @type {number[]} */
    seeks: [],
    state: {
      currentTime: 0,
      window: { start: 0, end: 30 },
      song: /** @type {Song | null} */ (null),
    },
    /**
     * @param {Song} s
     * @param {{ mode?: 'preview' | 'full', gain?: number }} [options]
     */
    play(s, options = {}) {
      this.plays.push({ id: s.id, ...options });
      this.state.song = s;
    },
    stop() {
      this.stops++;
      this.state.song = null;
    },
    /** @param {number} seconds */
    seek(seconds) {
      this.seeks.push(seconds);
    },
    getState() {
      return this.state;
    },
  };
}

/**
 * @param {Partial<import('../../public/js/jukebox.js').JukeboxOptions>} [options]
 * @param {Song[]} [songs]
 */
function setup(options = {}, songs = SONGS) {
  const player = fakePlayer();
  /** @type {import('../../public/js/jukebox.js').JukeboxState[]} */
  const changes = [];
  const jukebox = createJukebox({
    player: /** @type {any} */ (player), // faux lecteur : seules les méthodes utilisées existent
    getSong: (id) => songs.find((s) => s.id === id),
    onChange: (state) => changes.push(state),
  });
  jukebox.start({
    songIds: songs.map((s) => s.id),
    mode: 'preview',
    shuffle: false,
    loop: false,
    presentation: 'bar',
    ...options,
  });
  const byId = (/** @type {string} */ id) => /** @type {Song} */ (songs.find((s) => s.id === id));
  return { player, jukebox, changes, byId };
}

describe('Juke box', () => {
  beforeEach(() => mock.timers.enable({ apis: ['setTimeout'] }));
  afterEach(() => mock.timers.reset());

  it('démarre sur la première chanson avec le mode et le gain ReplayGain', () => {
    const { player, jukebox } = setup();
    assert.deepEqual(player.plays, [
      { id: 'a', mode: 'preview', gain: replayGainFactor(SONGS[0].replayGain) },
    ]);
    assert.equal(jukebox.isActive(), true);
  });

  it('fin d’une chanson : pause puis chanson suivante', () => {
    const { player, jukebox, byId } = setup();
    jukebox.handleEnded(byId('a'));
    mock.timers.tick(PAUSE_BETWEEN_SONGS_MS - 1);
    assert.equal(player.plays.length, 1);
    mock.timers.tick(1);
    assert.equal(player.plays[1].id, 'b');
    assert.equal(player.plays[1].gain, replayGainFactor(null)); // « b » n'a pas de ReplayGain
  });

  it('échec : chanson suivante tout de suite, sans pause', () => {
    const { player, jukebox, byId } = setup();
    jukebox.handleFailed(byId('a'));
    assert.equal(player.plays[1].id, 'b');
  });

  it('tout échoue : le Juke box s’arrête', () => {
    const { player, jukebox, byId } = setup({ loop: true });
    jukebox.handleFailed(byId('a'));
    jukebox.handleFailed(byId('b'));
    jukebox.handleFailed(byId('c'));
    assert.equal(jukebox.isActive(), false);
    assert.equal(player.plays.length, 3);
    assert.ok(player.stops > 0);
  });

  it('chanson absente du catalogue : comptée comme un échec', () => {
    const { player } = setup({ songIds: ['inconnue', 'b'] });
    assert.deepEqual(
      player.plays.map((p) => p.id),
      ['b'],
    );
  });

  it('stop pendant la pause : la suivante ne démarre pas', () => {
    const { player, jukebox, byId } = setup();
    jukebox.handleEnded(byId('a'));
    jukebox.stop();
    mock.timers.tick(PAUSE_BETWEEN_SONGS_MS);
    assert.equal(player.plays.length, 1);
    assert.equal(jukebox.isActive(), false);
  });

  it('fin de file sans boucle : arrêt', () => {
    const { jukebox, byId } = setup();
    jukebox.next();
    jukebox.next();
    jukebox.handleEnded(byId('c'));
    mock.timers.tick(PAUSE_BETWEEN_SONGS_MS);
    assert.equal(jukebox.isActive(), false);
  });

  it('fin de file avec boucle : reprend au début', () => {
    const { player, jukebox, byId } = setup({ loop: true });
    jukebox.next();
    jukebox.next();
    jukebox.handleEnded(byId('c'));
    mock.timers.tick(PAUSE_BETWEEN_SONGS_MS);
    assert.equal(player.plays.at(-1)?.id, 'a');
  });

  it('changement de mode : appliqué à la chanson suivante', () => {
    const { player, jukebox } = setup();
    jukebox.setMode('full');
    assert.equal(player.plays.length, 1);
    jukebox.next();
    assert.equal(player.plays[1].mode, 'full');
  });

  it('précédent : revient au début de la chanson qui joue depuis un moment', () => {
    const { player, jukebox } = setup();
    jukebox.next();
    player.state.currentTime = 20;
    player.state.window = { start: 12, end: 42 };
    jukebox.previous();
    assert.deepEqual(player.seeks, [12]);
    assert.equal(player.plays.length, 2);
  });

  it('précédent : chanson précédente si celle-ci vient de commencer', () => {
    const { player, jukebox } = setup();
    jukebox.next();
    player.state.currentTime = 1;
    jukebox.previous();
    assert.equal(player.plays.at(-1)?.id, 'a');
  });

  it('précédent pendant un aperçu : compte le temps depuis le début de l’extrait', () => {
    const { player, jukebox } = setup();
    jukebox.next();
    player.state.window = { start: 60, end: 90 };
    player.state.currentTime = 61;
    jukebox.previous();
    assert.equal(player.plays.at(-1)?.id, 'a');
    assert.deepEqual(player.seeks, []);
  });

  it('ignore les fins de lecture quand il est inactif', () => {
    const { player, jukebox, byId } = setup();
    jukebox.stop();
    jukebox.handleEnded(byId('a'));
    jukebox.handleFailed(byId('a'));
    mock.timers.tick(PAUSE_BETWEEN_SONGS_MS);
    assert.equal(player.plays.length, 1);
  });

  it('liste vide : ne démarre pas', () => {
    const { player, jukebox } = setup({ songIds: [] });
    assert.equal(jukebox.isActive(), false);
    assert.equal(player.plays.length, 0);
  });

  it('signale sa position, son mode et son affichage', () => {
    const { jukebox, changes } = setup({ presentation: 'screen' });
    jukebox.next();
    assert.deepEqual(changes.at(-1), {
      active: true,
      index: 1,
      total: 3,
      mode: 'preview',
      presentation: 'screen',
    });
    jukebox.setPresentation('bar');
    assert.equal(changes.at(-1)?.presentation, 'bar');
    jukebox.stop();
    assert.equal(changes.at(-1)?.active, false);
  });
});
