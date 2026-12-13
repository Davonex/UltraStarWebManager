// @ts-check
/**
 * Juke box : enchaîne les chansons d'une liste sur le lecteur unique de la page.
 * Sans DOM (testé dans test/public/) : l'affichage (barre, écran « Soirée ») suit `onChange`.
 * @module jukebox
 */
import { createJukeboxQueue, previousAction, replayGainFactor } from './jukeboxCore.js';

/** Pause entre deux chansons, après le fondu de fin (ms). */
export const PAUSE_BETWEEN_SONGS_MS = 1500;

/** @typedef {import('./api.js').Song} Song */
/** @typedef {import('./previewPlayer.js').PlayMode} PlayMode */
/** @typedef {'screen' | 'bar'} Presentation  Plein écran « Soirée », ou barre de lecture. */

/**
 * @typedef {object} JukeboxOptions
 * @property {string[]} songIds  Liste figée au lancement.
 * @property {PlayMode} mode
 * @property {boolean} shuffle
 * @property {boolean} loop
 * @property {Presentation} presentation
 */

/**
 * @typedef {object} JukeboxState
 * @property {boolean} active
 * @property {number} index  Position dans la file (à partir de 0).
 * @property {number} total
 * @property {PlayMode} mode
 * @property {Presentation} presentation
 */

/**
 * Lecteur piloté (voir previewPlayer.js).
 * @typedef {Pick<ReturnType<typeof import('./previewPlayer.js').createPreviewPlayer>,
 *   'play' | 'stop' | 'seek' | 'getState'>} JukeboxPlayer
 */

/**
 * @param {object} deps
 * @param {JukeboxPlayer} deps.player
 * @param {(id: string) => Song | undefined} deps.getSong
 * @param {(state: JukeboxState) => void} deps.onChange
 */
export function createJukebox({ player, getSong, onChange }) {
  /** @type {import('./jukeboxCore.js').JukeboxQueue | null} */
  let queue = null;
  /** @type {PlayMode} */
  let mode = 'preview';
  /** @type {Presentation} */
  let presentation = 'bar';
  /** @type {ReturnType<typeof setTimeout> | null} */
  let timer = null;

  /** @returns {JukeboxState} */
  function getState() {
    const position = queue?.position() ?? { index: 0, total: 0 };
    return { active: queue !== null, ...position, mode, presentation };
  }

  const emit = () => onChange(getState());

  function clearTimer() {
    if (timer !== null) clearTimeout(timer);
    timer = null;
  }

  function stop() {
    clearTimer();
    queue = null;
    player.stop();
    emit();
  }

  /** Lit la chanson en cours ; une chanson absente du catalogue compte comme un échec. */
  function playCurrent() {
    while (queue) {
      const id = queue.current();
      if (id === null) {
        stop();
        return;
      }
      const song = getSong(id);
      if (song) {
        player.play(song, { mode, gain: replayGainFactor(song.replayGain) });
        emit();
        return;
      }
      queue.noteFailure();
      if (queue.allFailed()) {
        stop();
        return;
      }
      queue.advance();
    }
  }

  function goNext() {
    clearTimer();
    if (!queue) return;
    queue.advance();
    playCurrent();
  }

  /**
   * La notification concerne-t-elle la chanson en cours du Juke box ?
   * @param {Song} song
   */
  const isCurrent = (song) => queue !== null && queue.current() === song.id;

  return {
    /**
     * Démarre (ou redémarre) le Juke box ; une liste vide ne démarre rien.
     * @param {JukeboxOptions} options
     */
    start(options) {
      clearTimer();
      mode = options.mode;
      presentation = options.presentation;
      queue = options.songIds.length > 0 ? createJukeboxQueue(options.songIds, options) : null;
      if (!queue) {
        emit();
        return;
      }
      playCurrent();
    },

    stop,

    /** Chanson suivante, tout de suite. */
    next: goNext,

    /** Début de la chanson en cours si elle joue depuis un moment, sinon la précédente. */
    previous() {
      if (!queue) return;
      clearTimer();
      const { currentTime, window, song } = player.getState();
      // Temps écoulé depuis le début de l'extrait (un aperçu ne commence pas à 0).
      const elapsed = currentTime - window.start;
      if (previousAction(queue.position().index, elapsed) === 'restart' && song) {
        player.seek(window.start);
        return;
      }
      queue.back();
      playCurrent();
    },

    /**
     * Aperçus ou chansons complètes : appliqué à partir de la chanson suivante.
     * @param {PlayMode} value
     */
    setMode(value) {
      mode = value;
      emit();
    },

    /** @param {Presentation} value */
    setPresentation(value) {
      presentation = value;
      emit();
    },

    /**
     * Le lecteur a fini la chanson : pause, puis la suivante.
     * @param {Song} song
     */
    handleEnded(song) {
      if (!queue || !isCurrent(song)) return;
      queue.notePlaying();
      clearTimer();
      timer = setTimeout(goNext, PAUSE_BETWEEN_SONGS_MS);
    },

    /**
     * Le lecteur n'a pas pu lire la chanson : la suivante tout de suite, ou arrêt si plus
     * rien ne se lit.
     * @param {Song} song
     */
    handleFailed(song) {
      if (!queue || !isCurrent(song)) return;
      queue.noteFailure();
      if (queue.allFailed()) {
        stop();
        return;
      }
      goNext();
    },

    isActive: () => queue !== null,

    getState,
  };
}
