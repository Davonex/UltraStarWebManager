// @ts-check
/**
 * Fenêtre « Paroles » : toutes les phrases de la chanson, et pendant la lecture la syllabe
 * chantée mise en surbrillance au moment prévu par le fichier (BPM, #GAP). On voit ainsi
 * tout de suite si les paroles sont en avance ou en retard sur la musique.
 *
 * - Lecture de la chanson ENTIÈRE, avec son propre <audio> (le lecteur de la page ne joue
 *   qu'un extrait de 30 s ; il est arrêté à l'ouverture, voir onBeforePlay).
 * - La phrase en cours reste en haut de la zone des paroles (la précédente juste au-dessus).
 * - Suivi image par image (requestAnimationFrame) : l'événement timeupdate n'arrive que
 *   4 fois par seconde, trop peu pour des syllabes de 100 ms.
 * - Clic sur une phrase : lecture à partir d'une seconde avant elle.
 * - Décalage testé (± 10 / 50 ms) : les paroles avancent ou reculent sans rien écrire ;
 *   « Appliquer au GAP » enregistre #GAP + décalage (niveau écriture, sauvegarde avant).
 * - Vidéo (interrupteur, si la chanson en a une lisible) : sans le son, calée sur la musique
 *   comme UltraStar Deluxe (vidéo = musique + #VIDEOGAP), recalée dès qu'elle dérive de plus
 *   de 120 ms. Son propre décalage testé (± 0,1 / 0,5 s), puis « Appliquer au VIDEOGAP ».
 * - Instrumental (interrupteur, si la chanson a une piste #INSTRUMENTAL) : joue la version
 *   sans la voix, au même instant de la chanson ; le choix reste d'une chanson à l'autre.
 *
 * @module lyricsView
 */
import {
  ApiError,
  audioUrl,
  getSongLyrics,
  instrumentalUrl,
  updateSongHeaders,
  videoUrl,
} from './api.js';
import { getLanguage, t } from './i18n.js';
import {
  activeLineIndex,
  formatOffset,
  formatSecondsOffset,
  lyricsTrack,
  shiftedGap,
  shiftedVideoGap,
  syllableState,
} from './lyricsCore.js';
import { formatTime, videoMimeType, videoTimeFor } from './previewCore.js';

/** @typedef {import('./api.js').Song} Song */
/** @typedef {import('./api.js').Lyrics} Lyrics */

/** Écart toléré entre la vidéo et la musique avant de la recaler (s). */
const VIDEO_TOLERANCE_S = 0.12;

/** Avance de lecture au clic sur une phrase (s). */
const LEAD_IN_S = 1;

/** @param {unknown} error */
const codeOf = (error) => (error instanceof ApiError ? error.code : 'NETWORK_ERROR');

/**
 * @param {string} tag
 * @param {string} [className]
 * @param {string} [text]
 */
function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

/**
 * @param {object} options
 * @param {HTMLElement} options.modal  Fenêtre #lyrics-modal.
 * @param {() => void} options.onBeforePlay  Arrête les autres lectures (extrait de la page).
 * @param {() => boolean} options.canEdit  Niveau écriture (bouton « Appliquer au GAP »).
 * @param {(song: Song) => void} options.onSongUpdated  Après l'écriture de #GAP.
 * @param {(song: Song) => void} options.onClosed  Fenêtre fermée (retour à la fiche).
 */
export function createLyricsView({ modal, onBeforePlay, canEdit, onSongUpdated, onClosed }) {
  /** @param {string} name */
  const part = (name) => /** @type {any} */ (modal.querySelector(`[data-part="${name}"]`));
  // Lecteur de cette fenêtre, distinct de l'extrait de 30 s de la page.
  const audio = new Audio();
  audio.preload = 'metadata';
  /** @type {HTMLElement} */ const subtitle = part('subtitle');
  /** @type {HTMLButtonElement} */ const playButton = part('play');
  /** @type {HTMLInputElement} */ const seek = part('seek');
  /** @type {HTMLElement} */ const time = part('time');
  /** @type {HTMLElement} */ const offsetValue = part('offset-value');
  /** @type {HTMLButtonElement} */ const applyButton = part('offset-apply');
  /** @type {HTMLElement} */ const offsetInfo = part('offset-info');
  /** @type {HTMLElement} */ const status = part('status');
  /** @type {HTMLElement} */ const text = part('text');
  /** @type {HTMLElement} */ const videoSwitchWrap = part('video-switch-wrap');
  /** @type {HTMLInputElement} */ const videoSwitch = part('video-switch');
  /** @type {HTMLElement} */ const instrumentalSwitchWrap = part('instrumental-switch-wrap');
  /** @type {HTMLInputElement} */ const instrumentalSwitch = part('instrumental-switch');
  /** @type {HTMLElement} */ const videoArea = part('video-area');
  /** @type {HTMLElement} */ const videoOffsetValue = part('video-offset-value');
  /** @type {HTMLElement} */ const videoOffsetInfo = part('video-offset-info');
  /** @type {HTMLButtonElement} */ const videoApplyButton = part('video-offset-apply');
  // Vidéo sans le son (créée ici : pas de sous-titres à proposer pour un clip muet).
  const video = document.createElement('video');
  video.className = 'lyrics-video';
  video.muted = true;
  video.playsInline = true;
  video.preload = 'metadata';
  /** @type {HTMLElement} */ (part('video-frame')).append(video);
  const bootstrapModal = /** @type {any} */ (globalThis).bootstrap.Modal.getOrCreateInstance(modal);

  /** @type {Song | null} */
  let song = null;
  /** @type {Lyrics | null} */
  let lyrics = null;
  /** Décalage testé (ms). */
  let offsetMs = 0;
  /** Décalage vidéo testé (s), et vidéo affichée (gardé d'une chanson à l'autre). */
  let videoOffset = 0;
  let videoOn = false;
  /** Piste instrumentale demandée (gardé d'une chanson à l'autre). */
  let instrumentalOn = false;
  /** Phrases et syllabes affichées, avec leur dernier état (ne toucher au DOM qu'au changement). */
  /** @type {{ node: HTMLElement, spans: { node: HTMLElement, state: string }[] }[]} */
  let rendered = [];
  let activeLine = -2;
  let frame = 0;
  let message = '';
  let busy = false;

  /** Position de l'audio ramenée au temps du fichier (décalage testé retiré). */
  const songTime = () => audio.currentTime - offsetMs / 1000;

  function renderControls() {
    const playing = !audio.paused && !audio.ended;
    playButton.textContent = t(playing ? 'lyrics.pause' : 'lyrics.play');
    playButton.disabled = !lyrics || lyrics.lines.length === 0;
    const duration = Number.isFinite(audio.duration) ? audio.duration : 0;
    seek.max = String(duration || 1);
    seek.value = String(audio.currentTime);
    seek.disabled = !duration;
    time.textContent = `${formatTime(audio.currentTime)} / ${formatTime(duration)}`;
    offsetValue.textContent = formatOffset(offsetMs);
    const gap = lyrics?.gap ?? 0;
    offsetInfo.textContent =
      offsetMs === 0
        ? t('lyrics.gapNow', { gap: Math.round(gap) })
        : t('lyrics.gapTest', { gap: Math.round(gap), next: shiftedGap(gap, offsetMs) });
    applyButton.hidden = !canEdit() || offsetMs === 0;
    applyButton.disabled = busy;
    status.textContent = message;
    instrumentalSwitchWrap.hidden = !song?.files.instrumental;
    instrumentalSwitch.checked = instrumentalOn;
    renderVideoControls();
  }

  /**
   * Adresse de la piste à jouer (instrumentale ou complète).
   * @param {Song} target
   */
  const trackUrl = (target) =>
    lyricsTrack(target, instrumentalOn) === 'instrumental'
      ? instrumentalUrl(target)
      : audioUrl(target);

  /**
   * Change de piste au même instant de la chanson, et reprend la lecture si elle était en
   * cours (les deux pistes sont supposées commencer ensemble, comme les fichiers [INSTR]).
   */
  function switchTrack() {
    if (!song) return;
    const url = trackUrl(song);
    if (audio.getAttribute('src') === url) return;
    const position = audio.currentTime;
    const wasPlaying = !audio.paused && !audio.ended;
    audio.src = url;
    audio.addEventListener(
      'loadedmetadata',
      () => {
        audio.currentTime = position;
        if (wasPlaying) play();
      },
      { once: true },
    );
  }

  /** Vidéo lisible par le navigateur ? */
  const hasVideo = () => Boolean(song && videoMimeType(song.files.video));

  function renderVideoControls() {
    videoSwitchWrap.hidden = !hasVideo();
    videoSwitch.checked = videoOn;
    const shown = videoOn && hasVideo();
    videoArea.hidden = !shown;
    modal.classList.toggle('has-video', shown);
    const gap = song?.videoGap ?? 0;
    const locale = getLanguage();
    videoOffsetValue.textContent = formatSecondsOffset(videoOffset, locale);
    /** @param {number} value */
    const seconds = (value) => value.toLocaleString(locale, { maximumFractionDigits: 3 });
    videoOffsetInfo.textContent =
      videoOffset === 0
        ? t('lyrics.videoGapNow', { gap: seconds(gap) })
        : t('lyrics.videoGapTest', {
            gap: seconds(gap),
            next: seconds(shiftedVideoGap(gap, videoOffset)),
          });
    videoApplyButton.hidden = !canEdit() || videoOffset === 0;
    videoApplyButton.disabled = busy;
  }

  /** Charge (ou décharge) la vidéo selon l'interrupteur. */
  function loadVideo() {
    if (videoOn && song && hasVideo()) {
      const url = videoUrl(song);
      if (video.getAttribute('src') !== url) video.src = url;
    } else if (video.hasAttribute('src')) {
      video.pause();
      video.removeAttribute('src');
      video.load();
    }
  }

  /** Cale la vidéo sur la musique : vidéo = musique + #VIDEOGAP + décalage testé. */
  function alignVideo() {
    if (!videoOn || !song || video.readyState < HTMLMediaElement.HAVE_METADATA) return;
    const target = videoTimeFor(audio.currentTime, song.videoGap + videoOffset);
    if (target < 0 || (Number.isFinite(video.duration) && target >= video.duration)) {
      // Avant le début (VIDEOGAP négatif) ou après la fin : image figée.
      if (!video.paused) video.pause();
      if (target < 0 && video.currentTime !== 0) video.currentTime = 0;
      return;
    }
    if (Math.abs(video.currentTime - target) > VIDEO_TOLERANCE_S) video.currentTime = target;
    const playing = !audio.paused && !audio.ended;
    if (playing && video.paused) video.play().catch(() => {});
    if (!playing && !video.paused) video.pause();
  }

  /** Met à jour l'état des syllabes et fait défiler jusqu'à la phrase en cours. */
  function renderTime() {
    if (!lyrics) return;
    const now = songTime();
    lyrics.lines.forEach((line, i) => {
      line.syllables.forEach((syllable, j) => {
        const state = syllableState(syllable, now);
        const span = rendered[i].spans[j];
        if (span.state === state) return;
        span.node.classList.remove(`is-${span.state}`);
        span.node.classList.add(`is-${state}`);
        span.state = state;
      });
    });
    const index = activeLineIndex(lyrics.lines, now);
    if (index !== activeLine) {
      rendered[activeLine]?.node.classList.remove('is-active');
      rendered[index]?.node.classList.add('is-active');
      // Phrase en cours en haut de la zone, la précédente encore visible au-dessus. Seule la
      // zone des paroles défile (scrollIntoView ferait aussi défiler la fenêtre).
      const anchor = rendered[index - 1]?.node ?? rendered[index]?.node;
      if (anchor) text.scrollTo({ top: Math.max(0, anchor.offsetTop - 8), behavior: 'smooth' });
      activeLine = index;
    }
  }

  function tick() {
    renderTime();
    alignVideo();
    seek.value = String(audio.currentTime);
    time.textContent = `${formatTime(audio.currentTime)} / ${formatTime(audio.duration)}`;
    frame = requestAnimationFrame(tick);
  }

  function renderLyrics() {
    activeLine = -2;
    if (!lyrics || lyrics.lines.length === 0) {
      rendered = [];
      text.replaceChildren(el('p', 'text-body-secondary', t('lyrics.empty')));
      return;
    }
    rendered = lyrics.lines.map((line) => {
      const node = /** @type {HTMLButtonElement} */ (
        el('button', `lyrics-line${line.player ? ` is-p${line.player}` : ''}`)
      );
      node.type = 'button';
      node.title = t('lyrics.jump', { time: formatTime(line.start) });
      if (line.player) node.append(el('span', 'lyrics-singer', `P${line.player}`));
      const spans = line.syllables.map((syllable) => {
        const span = el('span', `lyrics-syllable is-upcoming is-${syllable.type}`, syllable.text);
        node.append(span);
        return { node: span, state: 'upcoming' };
      });
      node.addEventListener('click', () => playFrom(line.start - LEAD_IN_S));
      return { node, spans };
    });
    text.replaceChildren(...rendered.map((r) => r.node));
    renderTime();
  }

  /** @param {number} position  Temps du fichier (s). */
  function playFrom(position) {
    audio.currentTime = Math.max(0, position + offsetMs / 1000);
    renderTime();
    if (audio.paused) play();
  }

  function play() {
    onBeforePlay();
    audio.play().catch((error) => {
      console.error(error);
      const isInstrumental = song && lyricsTrack(song, instrumentalOn) === 'instrumental';
      message = t(isInstrumental ? 'errors.INSTRUMENTAL_NOT_FOUND' : 'errors.AUDIO_NOT_FOUND');
      renderControls();
    });
  }

  /** @param {number} delta  ms */
  function nudge(delta) {
    offsetMs += delta;
    message = '';
    renderControls();
    renderTime();
  }

  /** @param {number} delta  s */
  function nudgeVideo(delta) {
    videoOffset = Math.round((videoOffset + delta) * 1000) / 1000;
    message = '';
    renderControls();
    alignVideo();
  }

  async function applyVideoGap() {
    if (!song || videoOffset === 0) return;
    busy = true;
    renderControls();
    const next = shiftedVideoGap(song.videoGap, videoOffset);
    try {
      const { data } = await updateSongHeaders(song.id, {
        values: { VIDEOGAP: String(next) },
        expectedModifiedAt: song.modifiedAt,
      });
      song = data.song;
      onSongUpdated(data.song);
      videoOffset = 0;
      message = t('lyrics.videoGapSaved', {
        gap: next.toLocaleString(getLanguage(), { maximumFractionDigits: 3 }),
      });
    } catch (error) {
      console.error(error);
      message = t(`errors.${codeOf(error)}`);
    } finally {
      busy = false;
      renderControls();
      alignVideo();
    }
  }

  async function applyGap() {
    if (!song || !lyrics || offsetMs === 0) return;
    busy = true;
    renderControls();
    const next = shiftedGap(lyrics.gap, offsetMs);
    try {
      const { data } = await updateSongHeaders(song.id, {
        values: { GAP: String(next) },
        expectedModifiedAt: song.modifiedAt,
      });
      song = data.song;
      onSongUpdated(data.song);
      lyrics = (await getSongLyrics(song.id)).data;
      offsetMs = 0;
      message = t('lyrics.gapSaved', { gap: next });
      renderLyrics();
    } catch (error) {
      console.error(error);
      message = t(`errors.${codeOf(error)}`);
    } finally {
      busy = false;
      renderControls();
    }
  }

  playButton.addEventListener('click', () => (audio.paused ? play() : audio.pause()));
  seek.addEventListener('input', () => {
    audio.currentTime = Number(seek.value);
    renderTime();
  });
  for (const button of modal.querySelectorAll('[data-offset]')) {
    button.addEventListener('click', () => {
      const value = /** @type {HTMLElement} */ (button).dataset.offset;
      if (value === 'reset') nudge(-offsetMs);
      else nudge(Number(value));
    });
  }
  applyButton.addEventListener('click', applyGap);
  for (const button of modal.querySelectorAll('[data-video-offset]')) {
    button.addEventListener('click', () => {
      const value = /** @type {HTMLElement} */ (button).dataset.videoOffset;
      nudgeVideo(value === 'reset' ? -videoOffset : Number(value));
    });
  }
  videoApplyButton.addEventListener('click', applyVideoGap);
  videoSwitch.addEventListener('change', () => {
    videoOn = videoSwitch.checked;
    loadVideo();
    renderControls();
  });
  instrumentalSwitch.addEventListener('change', () => {
    instrumentalOn = instrumentalSwitch.checked;
    switchTrack();
    renderControls();
  });
  video.addEventListener('loadedmetadata', alignVideo);
  audio.addEventListener('play', () => {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(tick);
    renderControls();
  });
  for (const type of ['pause', 'ended', 'loadedmetadata', 'seeked']) {
    audio.addEventListener(type, () => {
      if (type !== 'seeked' && audio.paused) cancelAnimationFrame(frame);
      renderControls();
      renderTime();
      alignVideo();
    });
  }
  modal.addEventListener('hidden.bs.modal', () => {
    cancelAnimationFrame(frame);
    audio.pause();
    audio.removeAttribute('src');
    audio.load();
    const closed = song;
    song = null;
    lyrics = null;
    loadVideo(); // plus de chanson : la vidéo est déchargée
    if (closed) onClosed(closed);
  });

  return {
    /**
     * Ouvre la fenêtre sur une chanson et charge ses paroles.
     * @param {Song} target
     */
    async open(target) {
      song = target;
      lyrics = null;
      offsetMs = 0;
      videoOffset = 0;
      loadVideo();
      message = t('lyrics.loading');
      subtitle.textContent = [target.title, target.artist].filter(Boolean).join(' – ');
      text.replaceChildren();
      audio.src = trackUrl(target);
      renderControls();
      bootstrapModal.show();
      try {
        const { data } = await getSongLyrics(target.id);
        if (song !== target) return; // fenêtre fermée ou autre chanson entre-temps
        lyrics = data;
        message = data.tempoChanges ? t('lyrics.tempoChanges') : '';
      } catch (error) {
        console.error(error);
        message = t(`errors.${codeOf(error)}`);
      }
      renderLyrics();
      renderControls();
    },

    /** Re-rendu des textes (changement de langue). */
    refresh() {
      if (!song) return;
      renderLyrics();
      renderControls();
    },
  };
}
