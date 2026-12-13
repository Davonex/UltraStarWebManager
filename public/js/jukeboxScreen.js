// @ts-check
/**
 * Écran « Soirée » du Juke box, en plein écran : vidéo (ou fond [BG], ou pochette), carte
 * de la chanson qui s'efface en rappel discret, bandeau des paroles synchronisées.
 * Il suit le lecteur unique de la page ; la logique (choix du fond, phrases…) est dans
 * jukeboxCore.js.
 * @module jukeboxScreen
 */
import { backgroundUrl, coverUrl, getSongLyrics, videoUrl } from './api.js';
import { t } from './i18n.js';
import { backdropKind, bandLines, cardPhase, metaParts } from './jukeboxCore.js';
import { syllableState } from './lyricsCore.js';
import { needsVideoResync, songFraction, videoTimeFor } from './previewCore.js';

/** Commandes et curseur masqués après ce délai sans mouvement de souris (ms). */
const CONTROLS_HIDE_MS = 3000;
const PLACEHOLDER_COVER = '/img/no-cover.svg';
/** Séparateur des informations de la carte (année · genre · langue). */
const META_SEPARATOR = ' · ';

/** @typedef {import('./api.js').Song} Song */
/** @typedef {import('./previewPlayer.js').PlayerState} PlayerState */
/** @typedef {import('./jukebox.js').JukeboxState} JukeboxState */
/** @typedef {import('./jukeboxCore.js').LyricLine} LyricLine */

/**
 * @param {HTMLElement} root  Élément #jukebox-screen.
 * @param {object} handlers
 * @param {() => number} handlers.getCurrentTime  Position exacte de l'audio (s).
 * @param {() => void} handlers.onPrevious
 * @param {() => void} handlers.onNext
 * @param {() => void} handlers.onToggle  Pause / reprise.
 * @param {() => void} handlers.onExit  Sortie du plein écran (Échap ou bouton).
 */
export function createJukeboxScreen(
  root,
  { getCurrentTime, onPrevious, onNext, onToggle, onExit },
) {
  /** @param {string} name */
  const part = (name) => /** @type {HTMLElement} */ (root.querySelector(`[data-part="${name}"]`));
  const video = /** @type {HTMLVideoElement} */ (part('video'));
  const backdrop = /** @type {HTMLImageElement} */ (part('backdrop'));
  const toggleButton = /** @type {HTMLElement} */ (root.querySelector('[data-action="toggle"]'));

  let isOpen = false;
  /** @type {Song | null} */
  let song = null;
  /** @type {LyricLine[]} */
  let lines = [];
  /** Phrase affichée dans le bandeau (pour ne reconstruire le DOM qu'au changement). */
  /** @type {LyricLine | null | undefined} */
  let shownLine;
  /** @type {PlayerState | null} */
  let player = null;
  /** @type {JukeboxState | null} */
  let jukebox = null;
  let frame = 0;
  /** @type {ReturnType<typeof setTimeout> | undefined} */
  let idleTimer;
  /** @type {WakeLockSentinel | null} */
  let wakeLock = null;

  /** Empêche la mise en veille de l'écran (API absente ou refusée : sans conséquence). */
  async function keepAwake() {
    try {
      wakeLock = (await navigator.wakeLock?.request('screen')) ?? null;
    } catch (error) {
      console.warn(error);
    }
  }

  function releaseWakeLock() {
    wakeLock?.release().catch(console.warn);
    wakeLock = null;
  }

  /** Montre les commandes et le curseur, puis les masque après un moment d'inactivité. */
  function showControls() {
    root.classList.remove('is-idle');
    clearTimeout(idleTimer);
    idleTimer = setTimeout(() => root.classList.add('is-idle'), CONTROLS_HIDE_MS);
  }

  /**
   * @param {HTMLImageElement} image
   * @param {string | null} url
   */
  function setImage(image, url) {
    image.src = url ?? PLACEHOLDER_COVER;
  }

  /** Carte et rappel : pochette, artiste, titre, informations (telles que dans le fichier). */
  function renderCard() {
    if (!song) return;
    const artist = song.artist ?? t('songs.unknownArtist');
    const title = song.title ?? t('songs.unknownTitle');
    setImage(/** @type {HTMLImageElement} */ (part('card-cover')), coverUrl(song));
    setImage(/** @type {HTMLImageElement} */ (part('recall-cover')), coverUrl(song));
    part('card-artist').textContent = artist;
    part('card-title').textContent = title;
    part('card-meta').textContent = metaParts(song).join(META_SEPARATOR);
    part('recall-artist').textContent = artist;
    part('recall-title').textContent = title;
  }

  /** Fond : vidéo lisible, sinon image [BG], sinon pochette agrandie, sinon noir. */
  /**
   * @param {{ isVideoBroken?: boolean }} [options]  isVideoBroken : la vidéo n'a pas pu être décodée.
   */
  function renderBackdrop(options) {
    if (!song) return;
    const kind = backdropKind(song, options);
    video.hidden = kind !== 'video';
    backdrop.hidden = kind !== 'background' && kind !== 'cover';
    backdrop.classList.toggle('is-cover', kind === 'cover');
    if (kind === 'video') {
      video.src = videoUrl(song);
      video.load();
    } else {
      unloadVideo();
    }
    if (kind === 'background') backdrop.src = backgroundUrl(song) ?? '';
    if (kind === 'cover') backdrop.src = coverUrl(song) ?? '';
  }

  /** Libère le fichier vidéo (connexion, verrou du fichier sous Windows). */
  function unloadVideo() {
    video.pause();
    video.removeAttribute('src');
    video.load();
  }

  /**
   * Paroles de la chanson ; en cas d'erreur, pas de bandeau.
   * @param {Song} target
   */
  async function loadLyrics(target) {
    try {
      const { data } = await getSongLyrics(target.id);
      if (song !== target) return; // autre chanson entre-temps
      lines = data.lines;
      shownLine = undefined; // redessine le bandeau (1re phrase pendant l'intro)
    } catch (error) {
      console.error(error);
    }
  }

  /** @param {Song} next */
  function showSong(next) {
    song = next;
    lines = [];
    shownLine = undefined; // force l'affichage de la 1re phrase pendant l'intro
    renderLine(part('band-current'), null); // pas de paroles de la chanson précédente
    renderLine(part('band-next'), null);
    renderCard();
    renderBackdrop();
    loadLyrics(next);
  }

  /**
   * Une phrase, une syllabe par <span> (texte tel qu'écrit : espaces compris).
   * @param {HTMLElement} container
   * @param {LyricLine | null} line
   */
  function renderLine(container, line) {
    container.classList.toggle('is-p1', line?.player === 1);
    container.classList.toggle('is-p2', line?.player === 2);
    container.replaceChildren(
      ...(line?.syllables ?? []).map((syllable) => {
        const span = document.createElement('span');
        span.textContent = syllable.text;
        return span;
      }),
    );
  }

  /** @param {number} time */
  function renderBand(time) {
    const { current, next } = bandLines(lines, time);
    const currentContainer = part('band-current');
    if (current !== shownLine) {
      shownLine = current;
      renderLine(currentContainer, current);
      renderLine(part('band-next'), next);
    }
    part('band').hidden = lines.length === 0;
    if (!current) return;
    current.syllables.forEach((syllable, index) => {
      const state = syllableState(syllable, time);
      const span = currentContainer.children[index];
      span?.classList.toggle('is-sung', state === 'sung');
      span?.classList.toggle('is-active', state === 'active');
    });
  }

  /**
   * Cale la vidéo sur la musique (#VIDEOGAP), et la met en pause avec elle.
   * @param {number} time  Position de l'audio (s).
   */
  function syncVideo(time) {
    if (!song || video.hidden || !player) return;
    const target = videoTimeFor(time, song.videoGap);
    if (target < 0) {
      video.pause(); // la vidéo commence après la musique
      return;
    }
    if (needsVideoResync(video.currentTime, target)) video.currentTime = target;
    const isPlaying = player.status === 'playing';
    if (isPlaying && video.paused) video.play().catch(console.warn);
    if (!isPlaying && !video.paused) video.pause();
  }

  /** Suivi image par image : paroles, vidéo, carte, progression. */
  function tick() {
    if (!isOpen) return;
    if (song && player?.song?.id === song.id) {
      const time = getCurrentTime();
      const { start, end } = player.window;
      renderBand(time);
      syncVideo(time);
      root.classList.toggle('is-recall', cardPhase(time - start, !video.hidden) === 'recall');
      part('progress').style.width = `${songFraction(time - start, end - start) * 100}%`;
    }
    frame = requestAnimationFrame(tick);
  }

  function renderCounter() {
    if (!jukebox?.active) return;
    part('counter').textContent = t('jukebox.screenCounter', {
      mode: t(jukebox.mode === 'full' ? 'jukebox.modeFullShort' : 'jukebox.modePreviewShort'),
      index: jukebox.index + 1,
      total: jukebox.total,
    });
  }

  function renderToggle() {
    const status = player?.status ?? 'loading';
    const isPlaying = status === 'playing';
    toggleButton.dataset.state = status === 'loading' ? 'loading' : isPlaying ? 'pause' : 'play';
    const label = t(isPlaying ? 'player.pause' : 'player.resume');
    toggleButton.setAttribute('aria-label', label);
    toggleButton.title = label;
  }

  function close() {
    if (!isOpen) return;
    isOpen = false;
    cancelAnimationFrame(frame);
    clearTimeout(idleTimer);
    releaseWakeLock();
    unloadVideo();
    root.hidden = true;
    root.classList.remove('is-recall', 'is-idle');
    song = null;
    if (document.fullscreenElement) document.exitFullscreen().catch(console.warn);
  }

  /** @type {Record<string, () => void>} */
  const KEY_ACTIONS = { ' ': onToggle, ArrowLeft: onPrevious, ArrowRight: onNext };

  /** Quitte l'écran : le Juke box continue dans la barre de lecture. */
  function exit() {
    close();
    onExit();
  }

  document.addEventListener('keydown', (event) => {
    if (!isOpen) return;
    // En vrai plein écran, Échap est géré par le navigateur (voir « fullscreenchange »).
    // Plein écran refusé : l'écran couvre seulement la page, Échap doit quand même en sortir.
    if (event.key === 'Escape' && !document.fullscreenElement) {
      event.stopImmediatePropagation(); // sinon Échap arrêterait aussi le Juke box (main.js)
      exit();
      return;
    }
    const action = KEY_ACTIONS[event.key];
    if (!action) return;
    event.preventDefault();
    showControls();
    action();
  });
  document.addEventListener('fullscreenchange', () => {
    if (document.fullscreenElement || !isOpen) return;
    exit(); // Échap en plein écran
  });
  document.addEventListener('visibilitychange', () => {
    if (isOpen && document.visibilityState === 'visible' && wakeLock?.released !== false) {
      keepAwake(); // le navigateur relâche l'anti-veille quand l'onglet est masqué
    }
  });
  // Vidéo annoncée lisible (extension) mais que le navigateur ne décode pas (ex. HEVC) :
  // on retombe sur l'image de fond ou la pochette, et la carte reste en grand.
  video.addEventListener('error', () => {
    if (isOpen && video.hasAttribute('src')) renderBackdrop({ isVideoBroken: true });
  });
  root.addEventListener('mousemove', showControls);
  /** @type {Record<string, () => void>} */
  const BUTTON_ACTIONS = { previous: onPrevious, next: onNext, toggle: onToggle };
  root.addEventListener('click', (event) => {
    const button = /** @type {HTMLElement} */ (event.target).closest('[data-action]');
    const name = button instanceof HTMLElement ? (button.dataset.action ?? '') : '';
    if (name === 'exit') {
      exit();
    } else {
      BUTTON_ACTIONS[name]?.();
    }
  });

  return {
    /**
     * Passe en plein écran. À appeler pendant un geste de l'utilisateur (clic), sinon le
     * navigateur refuse le plein écran.
     */
    open() {
      if (isOpen) return;
      isOpen = true;
      root.hidden = false;
      root.requestFullscreen().catch(console.warn);
      keepAwake();
      showControls();
      frame = requestAnimationFrame(tick);
    },

    close,

    isOpen: () => isOpen,

    /**
     * Suit le lecteur et le Juke box ; le Juke box arrêté ferme l'écran.
     * @param {PlayerState} playerState
     * @param {JukeboxState} jukeboxState
     */
    render(playerState, jukeboxState) {
      player = playerState;
      jukebox = jukeboxState;
      if (!isOpen) return;
      if (!jukeboxState.active) {
        close();
        return;
      }
      if (playerState.song && playerState.song.id !== song?.id) showSong(playerState.song);
      renderCounter();
      renderToggle();
    },

    /** Retraduit les textes (changement de langue). */
    refresh() {
      renderCounter();
      renderToggle();
      renderCard();
    },
  };
}
