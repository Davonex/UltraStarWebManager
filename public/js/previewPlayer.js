// @ts-check
/**
 * Lecteur de preview : un seul élément <audio> pour toute la page.
 * Démarre au début de preview de la chanson, joue 30 s puis s'arrête avec un fondu.
 * Le Juke box l'utilise aussi pour les chansons complètes (`play(song, { mode: 'full' })`).
 * @module previewPlayer
 */
import { audioUrl } from './api.js';
import { fadeFactor, previewWindow, seekWindow } from './previewCore.js';

const VOLUME_KEY = 'usm.volume';
const DEFAULT_VOLUME = 0.8;

/** @typedef {import('./api.js').Song} Song */
/** @typedef {'idle' | 'loading' | 'playing' | 'paused' | 'error'} PlayerStatus */
/** @typedef {'preview' | 'full'} PlayMode  Extrait de 30 s, ou chanson complète. */

/**
 * @typedef {object} PlayerState
 * @property {Song | null} song
 * @property {PlayerStatus} status
 * @property {number} currentTime  Position réelle dans la chanson (s).
 * @property {number} duration     Durée de la chanson (s), NaN si inconnue.
 * @property {{ start: number, end: number }} window  Extrait joué (s).
 * @property {number} remaining    Secondes restantes de l'extrait.
 * @property {number} volume     0 à 1.
 * @property {PlayMode} mode
 */

/** @returns {number} */
function readVolume() {
  try {
    const stored = Number(localStorage.getItem(VOLUME_KEY));
    return localStorage.getItem(VOLUME_KEY) !== null && stored >= 0 && stored <= 1
      ? stored
      : DEFAULT_VOLUME;
  } catch {
    return DEFAULT_VOLUME;
  }
}

/**
 * @param {HTMLAudioElement} audio
 * @param {object} handlers
 * @param {(state: PlayerState) => void} handlers.onChange
 * @param {(song: Song) => void} [handlers.onEnded]  Lecture terminée d'elle-même (pas un stop).
 * @param {(song: Song) => void} [handlers.onFailed]  Fichier illisible ou lecture refusée.
 */
export function createPreviewPlayer(audio, { onChange, onEnded, onFailed }) {
  /** @type {PlayerState} */
  const state = {
    song: null,
    status: 'idle',
    currentTime: 0,
    duration: Number.NaN,
    window: { start: 0, end: 0 },
    remaining: 0,
    volume: readVolume(),
    mode: 'preview',
  };
  let window = { start: 0, end: 0 };
  /** Coefficient ReplayGain de la chanson en cours (0 à 1). */
  let gain = 1;
  /** Numéro de la lecture en cours : ignore les événements d'une lecture précédente. */
  let request = 0;

  /** @param {Partial<PlayerState>} changes */
  function update(changes) {
    Object.assign(state, changes);
    onChange({ ...state });
  }

  /** Volume réel : réglage de l'utilisateur × ReplayGain × fondu de fin. */
  function applyVolume() {
    audio.volume = state.volume * gain * fadeFactor(audio.currentTime, window.end);
  }

  function stop() {
    request++;
    audio.pause();
    audio.removeAttribute('src');
    audio.load();
    audio.volume = state.volume;
    update({
      song: null,
      status: 'idle',
      currentTime: 0,
      duration: Number.NaN,
      window: { start: 0, end: 0 },
      remaining: 0,
    });
  }

  /** Fin naturelle de l'extrait ou de la chanson : arrêt, puis signalement (une seule fois). */
  function finish() {
    const { song } = state;
    if (!song) return;
    stop();
    onEnded?.(song);
  }

  /** Échec de lecture : état « erreur », signalé une seule fois par chanson. */
  function fail() {
    const { song } = state;
    if (!song || state.status === 'error') return;
    update({ status: 'error' });
    onFailed?.(song);
  }

  /**
   * @param {Song} song
   * @param {{ mode?: PlayMode, gain?: number }} [options]
   */
  function play(song, options = {}) {
    const current = ++request;
    const mode = options.mode ?? 'preview';
    gain = options.gain ?? 1;
    audio.pause();
    audio.volume = state.volume * gain;
    update({
      song,
      status: 'loading',
      currentTime: 0,
      duration: Number.NaN,
      window: { start: 0, end: 0 },
      remaining: 0,
      mode,
    });

    audio.addEventListener(
      'loadedmetadata',
      () => {
        if (current !== request) return;
        window =
          mode === 'full'
            ? { start: 0, end: audio.duration }
            : previewWindow(song.previewStart, audio.duration);
        audio.currentTime = window.start;
        update({ duration: audio.duration, window, currentTime: window.start });
        audio.play().catch((error) => {
          if (current !== request) return;
          console.error(error);
          fail();
        });
      },
      { once: true },
    );
    audio.src = audioUrl(song);
    audio.load();
  }

  audio.addEventListener('playing', () => update({ status: 'playing' }));
  audio.addEventListener('pause', () => {
    if (state.status === 'playing') update({ status: 'paused' });
  });
  audio.addEventListener('error', () => {
    if (state.song && audio.getAttribute('src')) fail();
  });
  audio.addEventListener('timeupdate', () => {
    if (!state.song || state.status === 'loading') return;
    if (audio.currentTime >= window.end || audio.ended) {
      finish();
      return;
    }
    applyVolume();
    update({
      currentTime: audio.currentTime,
      remaining: Math.max(0, window.end - audio.currentTime),
    });
  });
  audio.addEventListener('ended', finish);

  return {
    /**
     * Lance la preview, ou met en pause / reprend si c'est déjà cette chanson.
     * @param {Song} song
     */
    toggle(song) {
      if (state.song?.id !== song.id || state.status === 'error') {
        play(song);
      } else if (state.status === 'playing') {
        audio.pause();
      } else if (state.status === 'paused') {
        audio.play().catch(console.error);
      }
    },

    /**
     * Lance toujours la lecture (Juke box) : extrait ou chanson complète, avec un gain.
     * @param {Song} song
     * @param {{ mode?: PlayMode, gain?: number }} [options]  gain : 0 à 1 (ReplayGain).
     */
    play,

    stop,

    /**
     * Se déplace dans la chanson. Aperçu : un nouvel extrait de 30 s démarre à cette
     * position ; chanson complète : la lecture continue jusqu'à la fin.
     * Une lecture en pause reste en pause.
     * @param {number} seconds
     */
    seek(seconds) {
      if (!state.song || !Number.isFinite(state.duration) || state.status === 'loading') return;
      window =
        state.mode === 'full'
          ? { start: Math.min(Math.max(0, seconds), state.duration), end: state.duration }
          : seekWindow(seconds, state.duration);
      audio.currentTime = window.start;
      audio.volume = state.volume * gain;
      update({
        window,
        currentTime: window.start,
        remaining: Math.max(0, window.end - window.start),
      });
    },

    /** @param {number} volume 0 à 1 */
    setVolume(volume) {
      const clamped = Math.min(1, Math.max(0, volume));
      state.volume = clamped;
      applyVolume();
      try {
        localStorage.setItem(VOLUME_KEY, String(clamped));
      } catch {
        // le volume ne sera simplement pas mémorisé
      }
      update({ volume: clamped });
    },

    /**
     * Position exacte de l'audio (s), lue à la demande : `timeupdate` n'arrive que quelques
     * fois par seconde, trop peu pour suivre les syllabes.
     * @returns {number}
     */
    currentTime: () => audio.currentTime,

    /** @returns {PlayerState} */
    getState() {
      return { ...state };
    },
  };
}
