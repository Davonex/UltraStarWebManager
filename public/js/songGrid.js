// @ts-check
/**
 * Grille des chansons (cartes avec pochette), affichée par pages au fil du défilement
 * pour rester fluide avec des milliers de chansons.
 * @module songGrid
 */
import { coverUrl } from './api.js';
import { t } from './i18n.js';
import { warningMessageKey } from './songFilters.js';

/** Nombre de cartes ajoutées à chaque page. */
const PAGE_SIZE = 96;
/** Distance avant le bas de page à partir de laquelle on charge la suite. */
const PRELOAD_MARGIN = '800px';
const PLACEHOLDER_COVER = '/img/no-cover.svg';
/** Icône « vidéo » d'UltraStar-Manager (voir public/img/vendor/ultrastar-manager/README.md). */
const VIDEO_ICON = '/img/vendor/ultrastar-manager/video.png';

/** @typedef {import('./api.js').Song} Song */
/** @typedef {import('./api.js').SongWarning} SongWarning */

/**
 * Texte traduit d'un avertissement, avec repli sur le message anglais du serveur.
 * @param {SongWarning} warning
 * @returns {string}
 */
function warningText(warning) {
  const key = warningMessageKey(warning);
  const text = t(key, warning.params);
  return text === key ? warning.message : text;
}

/** Sprite des icônes Bootstrap (sous-ensemble local). */
const ICONS = '/img/vendor/bootstrap-icons/icons.svg';

/**
 * Indicateur rond de la colonne de droite (avertissements, duo) : une icône, sans chiffre ;
 * le détail est dans l'infobulle et le libellé lu par les lecteurs d'écran.
 * @param {string} icon  Identifiant dans le sprite (« tools », « people-fill »).
 * @param {string} className
 * @param {string} label
 */
function roundFlag(icon, className, label) {
  const flag = document.createElement('span');
  flag.className = `song-flag ${className}`;
  flag.setAttribute('role', 'img');
  flag.setAttribute('aria-label', label);
  flag.title = label;
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('class', 'bi');
  svg.setAttribute('aria-hidden', 'true');
  const use = document.createElementNS('http://www.w3.org/2000/svg', 'use');
  use.setAttribute('href', `${ICONS}#${icon}`);
  svg.append(use);
  flag.append(svg);
  return flag;
}

/** @typedef {import('./previewPlayer.js').PlayerStatus} PlayerStatus */

/**
 * @param {object} elements
 * @param {HTMLElement} elements.container  Rangée Bootstrap qui reçoit les cartes.
 * @param {HTMLElement} elements.sentinel   Élément observé en bas de grille.
 * @param {HTMLTemplateElement} elements.template  Modèle d'une carte.
 * @param {(songId: string) => void} elements.onPreview  Clic sur le bouton de lecture.
 * @param {(songId: string) => void} elements.onInfo     Clic sur le bouton « i ».
 * @param {(songId: string, button: HTMLElement) => void} [elements.onPlaylists]  Clic sur le
 *   bouton playlist (visible seulement après setPlaylistButtons(true)).
 */
export function createSongGrid({
  container,
  sentinel,
  template,
  onPreview,
  onInfo,
  onPlaylists = () => {},
}) {
  /** @type {readonly Song[]} */
  let songs = [];
  let rendered = 0;
  /** @type {{ songId: string | null, status: PlayerStatus }} */
  let playback = { songId: null, status: 'idle' };

  /**
   * Met à jour le bouton et le style d'une carte selon l'état de lecture.
   * @param {HTMLElement} card
   * @param {PlayerStatus} status
   */
  function applyPlayback(card, status) {
    const button = /** @type {HTMLButtonElement | null} */ (card.querySelector('.song-play'));
    if (!button || button.disabled) return;
    const isPlaying = status === 'playing';
    card.classList.toggle('is-playing', status !== 'idle');
    button.dataset.state = status === 'loading' ? 'loading' : isPlaying ? 'pause' : 'play';
    const title = card.querySelector('.song-title')?.textContent ?? '';
    const label = t(isPlaying ? 'player.pauseSong' : 'player.playSong', { title });
    button.setAttribute('aria-label', label);
    button.title = label;
  }

  container.addEventListener('click', (event) => {
    const button = /** @type {HTMLElement} */ (event.target).closest('[data-action]');
    const card = button?.closest('.song-card');
    if (
      !(button instanceof HTMLElement) ||
      !(card instanceof HTMLElement) ||
      !card.dataset.songId
    ) {
      return;
    }
    if (button.dataset.action === 'preview') onPreview(card.dataset.songId);
    if (button.dataset.action === 'info') onInfo(card.dataset.songId);
    if (button.dataset.action === 'playlists') onPlaylists(card.dataset.songId, button);
  });

  /**
   * @param {Song} song
   * @returns {DocumentFragment}
   */
  function createCard(song) {
    const fragment = /** @type {DocumentFragment} */ (template.content.cloneNode(true));
    const card = /** @type {HTMLElement} */ (fragment.querySelector('.song-card'));
    const img = /** @type {HTMLImageElement} */ (fragment.querySelector('.song-cover'));
    const title = /** @type {HTMLElement} */ (fragment.querySelector('.song-title'));
    const artist = /** @type {HTMLElement} */ (fragment.querySelector('.song-artist'));
    const flags = /** @type {HTMLElement} */ (fragment.querySelector('.song-flags'));

    card.dataset.songId = song.id;
    title.textContent = song.title ?? t('songs.unknownTitle');
    title.title = title.textContent;
    artist.textContent = song.artist ?? t('songs.unknownArtist');
    artist.title = artist.textContent;
    const year = /** @type {HTMLElement} */ (fragment.querySelector('.song-year'));
    if (song.year) year.textContent = String(song.year);
    else year.remove();

    img.alt = t('songs.coverAlt', { title: title.textContent, artist: artist.textContent });
    img.addEventListener(
      'error',
      () => {
        img.src = PLACEHOLDER_COVER;
      },
      { once: true },
    );
    img.src = coverUrl(song) ?? PLACEHOLDER_COVER;

    const infoButton = /** @type {HTMLElement} */ (fragment.querySelector('.song-info'));
    infoButton.setAttribute('aria-label', t('details.open', { title: title.textContent }));
    infoButton.title = t('details.title');
    const playlistsButton = /** @type {HTMLElement} */ (fragment.querySelector('.song-playlists'));
    playlistsButton.setAttribute('aria-label', t('playlists.forSong', { song: title.textContent }));
    playlistsButton.title = t('playlists.cardButton');

    if (song.files.video) {
      const icon = document.createElement('img');
      icon.className = 'song-video-icon';
      icon.src = VIDEO_ICON;
      icon.alt = t('songs.hasVideo');
      icon.title = icon.alt;
      icon.width = 16;
      icon.height = 16;
      flags.append(icon);
    }

    const playButton = /** @type {HTMLButtonElement} */ (fragment.querySelector('.song-play'));
    if (song.files.audio) {
      applyPlayback(card, playback.songId === song.id ? playback.status : 'idle');
    } else {
      playButton.disabled = true;
      playButton.title = t('player.noAudio');
      playButton.setAttribute('aria-label', playButton.title);
    }

    // Sous l'icône vidéo : avertissements (outils), puis duo.
    if (song.warnings.length > 0) {
      flags.append(
        roundFlag(
          'tools',
          'is-warning',
          [
            t('songs.warningsFlag', { count: song.warnings.length }),
            ...song.warnings.map(warningText),
          ].join('\n'),
        ),
      );
    }
    if (song.isDuet) flags.append(roundFlag('people-fill', 'is-duet', t('songs.duet')));
    return fragment;
  }

  function renderNextPage() {
    if (rendered >= songs.length) return;
    const page = songs.slice(rendered, rendered + PAGE_SIZE);
    const fragment = document.createDocumentFragment();
    for (const song of page) fragment.append(createCard(song));
    container.append(fragment);
    rendered += page.length;
  }

  const observer = new IntersectionObserver(
    (entries) => {
      if (entries.some((entry) => entry.isIntersecting)) renderNextPage();
    },
    { rootMargin: PRELOAD_MARGIN },
  );
  observer.observe(sentinel);

  /**
   * @param {string} text
   * @param {string} className
   */
  function showMessage(text, className) {
    const message = document.createElement('p');
    message.className = `col-12 ${className}`;
    message.textContent = text;
    container.replaceChildren(message);
  }

  return {
    /**
     * Montre ou cache le bouton playlist des vignettes (niveau écriture, playlists configurées).
     * @param {boolean} visible
     */
    setPlaylistButtons(visible) {
      container.classList.toggle('can-edit-playlists', visible);
    },

    /**
     * Affiche une nouvelle liste (repart du haut).
     * @param {readonly Song[]} list
     */
    render(list) {
      songs = list;
      rendered = 0;
      container.replaceChildren();
      if (list.length === 0) {
        showMessage(t('songs.noResults'), 'text-body-secondary');
        return;
      }
      renderNextPage();
    },

    /**
     * Reflète l'état du lecteur sur les cartes affichées.
     * @param {string | null} songId
     * @param {PlayerStatus} status
     */
    setPlayback(songId, status) {
      const previous = playback.songId;
      playback = { songId, status };
      for (const id of new Set([previous, songId])) {
        if (!id) continue;
        const card = container.querySelector(`.song-card[data-song-id="${CSS.escape(id)}"]`);
        if (card instanceof HTMLElement) applyPlayback(card, id === songId ? status : 'idle');
      }
    },

    /** @param {string} text */
    showError(text) {
      songs = [];
      rendered = 0;
      showMessage(text, 'text-danger');
    },
  };
}
