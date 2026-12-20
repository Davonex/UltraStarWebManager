// @ts-check
/**
 * Liste des chansons, en vignettes (cartes avec pochette) ou en tableau, affichée par pages
 * au fil du défilement pour rester fluide avec des milliers de chansons.
 * @module songGrid
 */
import { coverUrl } from './api.js';
import { t } from './i18n.js';
import { warningMessageKey } from './songFilters.js';
import { columnSortState } from './songViewCore.js';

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
/** @typedef {import('./songViewCore.js').ViewMode} ViewMode */
/** @typedef {import('./songViewCore.js').SortColumn} SortColumn */
/** @typedef {import('./songFilters.js').SortKey} SortKey */

/**
 * Indicateurs d'une chanson : vidéo, puis avertissements (outils), puis duo, puis piste
 * instrumentale (#INSTRUMENTAL).
 * @param {HTMLElement} flags
 * @param {Song} song
 */
function fillFlags(flags, song) {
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
  if (song.hasInstrumental) {
    flags.append(roundFlag('music-note', 'is-instrumental', t('songs.hasInstrumental')));
  }
}

/**
 * Pochette d'une chanson, avec image de remplacement si absente ou illisible.
 * @param {HTMLImageElement} img
 * @param {Song} song
 * @param {string} alt
 */
function fillCover(img, song, alt) {
  img.alt = alt;
  img.addEventListener(
    'error',
    () => {
      img.src = PLACEHOLDER_COVER;
    },
    { once: true },
  );
  img.src = coverUrl(song) ?? PLACEHOLDER_COVER;
}

/**
 * Liste des chansons en vignettes (grille) ou en tableau, rendue par pages au défilement.
 * @param {object} elements
 * @param {HTMLElement} elements.container  Rangée Bootstrap qui reçoit les cartes.
 * @param {HTMLElement} elements.table      Bloc du tableau (contient <thead> et <tbody>).
 * @param {HTMLElement} elements.sentinel   Élément observé en bas de liste.
 * @param {HTMLTemplateElement} elements.cardTemplate  Modèle d'une carte.
 * @param {HTMLTemplateElement} elements.rowTemplate   Modèle d'une ligne du tableau.
 * @param {(songId: string) => void} elements.onPreview  Clic sur le bouton de lecture.
 * @param {(songId: string) => void} elements.onInfo     Clic sur le bouton « i ».
 * @param {(songId: string, button: HTMLElement) => void} [elements.onPlaylists]  Clic sur le
 *   bouton playlist (visible seulement après setPlaylistButtons(true)).
 * @param {(column: SortColumn) => void} [elements.onSort]  Clic sur un en-tête du tableau.
 */
export function createSongGrid({
  container,
  table,
  sentinel,
  cardTemplate,
  rowTemplate,
  onPreview,
  onInfo,
  onPlaylists = () => {},
  onSort = () => {},
}) {
  const tableBody = /** @type {HTMLElement} */ (table.querySelector('tbody'));
  const sortHeaders = /** @type {HTMLElement[]} */ ([
    ...table.querySelectorAll('[data-sort-column]'),
  ]);
  /** @type {readonly Song[]} */
  let songs = [];
  let rendered = 0;
  /** @type {ViewMode} */
  let view = 'grid';
  /** @type {{ songId: string | null, status: PlayerStatus }} */
  let playback = { songId: null, status: 'idle' };

  /** Conteneur des éléments de la vue affichée. */
  const itemsContainer = () => (view === 'table' ? tableBody : container);

  /**
   * Met à jour le bouton et le style d'une carte ou d'une ligne selon l'état de lecture.
   * @param {HTMLElement} item
   * @param {PlayerStatus} status
   */
  function applyPlayback(item, status) {
    const button = /** @type {HTMLButtonElement | null} */ (item.querySelector('.song-play'));
    if (!button || button.disabled) return;
    const isPlaying = status === 'playing';
    item.classList.toggle('is-playing', status !== 'idle');
    button.dataset.state = status === 'loading' ? 'loading' : isPlaying ? 'pause' : 'play';
    const title = item.querySelector('.song-title')?.textContent ?? '';
    const label = t(isPlaying ? 'player.pauseSong' : 'player.playSong', { title });
    button.setAttribute('aria-label', label);
    button.title = label;
  }

  /** @param {MouseEvent} event */
  function handleClick(event) {
    const target = /** @type {HTMLElement} */ (event.target);
    const header = target.closest('.song-sort')?.closest('[data-sort-column]');
    if (header instanceof HTMLElement) {
      onSort(/** @type {SortColumn} */ (header.dataset.sortColumn));
      return;
    }
    const button = target.closest('[data-action]');
    const item = button?.closest('.song-item');
    if (
      !(button instanceof HTMLElement) ||
      !(item instanceof HTMLElement) ||
      !item.dataset.songId
    ) {
      return;
    }
    if (button.dataset.action === 'preview') onPreview(item.dataset.songId);
    if (button.dataset.action === 'info') onInfo(item.dataset.songId);
    if (button.dataset.action === 'playlists') onPlaylists(item.dataset.songId, button);
  }
  container.addEventListener('click', handleClick);
  table.addEventListener('click', handleClick);

  /**
   * Remplit les parties communes à la carte et à la ligne (mêmes classes dans les modèles).
   * @param {DocumentFragment} fragment
   * @param {Song} song
   */
  function fillSongItem(fragment, song) {
    const item = /** @type {HTMLElement} */ (fragment.querySelector('.song-item'));
    const title = /** @type {HTMLElement} */ (fragment.querySelector('.song-title'));
    const artist = /** @type {HTMLElement} */ (fragment.querySelector('.song-artist'));
    const year = /** @type {HTMLElement} */ (fragment.querySelector('.song-year'));

    item.dataset.songId = song.id;
    title.textContent = song.title ?? t('songs.unknownTitle');
    title.title = title.textContent;
    artist.textContent = song.artist ?? t('songs.unknownArtist');
    artist.title = artist.textContent;
    year.textContent = song.year ? String(song.year) : '';
    fillCover(
      /** @type {HTMLImageElement} */ (fragment.querySelector('.song-cover')),
      song,
      t('songs.coverAlt', { title: title.textContent, artist: artist.textContent }),
    );

    const infoButton = /** @type {HTMLElement} */ (fragment.querySelector('.song-info'));
    infoButton.setAttribute('aria-label', t('details.open', { title: title.textContent }));
    infoButton.title = t('details.title');
    const playlistsButton = /** @type {HTMLElement} */ (fragment.querySelector('.song-playlists'));
    playlistsButton.setAttribute('aria-label', t('playlists.forSong', { song: title.textContent }));
    playlistsButton.title = t('playlists.cardButton');

    fillFlags(/** @type {HTMLElement} */ (fragment.querySelector('.song-flags')), song);

    const playButton = /** @type {HTMLButtonElement} */ (fragment.querySelector('.song-play'));
    if (song.files.audio) {
      applyPlayback(item, playback.songId === song.id ? playback.status : 'idle');
    } else {
      playButton.disabled = true;
      playButton.title = t('player.noAudio');
      playButton.setAttribute('aria-label', playButton.title);
    }
  }

  /**
   * Carte (vue vignettes) ou ligne (vue tableau) d'une chanson.
   * @param {Song} song
   * @returns {DocumentFragment}
   */
  function createItem(song) {
    const template = view === 'table' ? rowTemplate : cardTemplate;
    const fragment = /** @type {DocumentFragment} */ (template.content.cloneNode(true));
    fillSongItem(fragment, song);
    // Sans année : la carte retire la ligne, le tableau garde sa cellule (colonnes alignées).
    if (view === 'grid' && !song.year) fragment.querySelector('.song-year')?.remove();
    return fragment;
  }

  function renderNextPage() {
    if (rendered >= songs.length) return;
    const page = songs.slice(rendered, rendered + PAGE_SIZE);
    const fragment = document.createDocumentFragment();
    for (const song of page) fragment.append(createItem(song));
    itemsContainer().append(fragment);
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
   * Montre la grille ou le tableau. Les messages (aucun résultat, erreur) sont toujours dans la
   * grille : le tableau vide, avec ses seuls en-têtes, reste caché.
   * @param {boolean} isMessage
   */
  function showContainer(isMessage) {
    const isTable = view === 'table' && !isMessage;
    table.hidden = !isTable;
    container.hidden = isTable;
  }

  /**
   * @param {string} text
   * @param {string} className
   */
  function showMessage(text, className) {
    const message = document.createElement('p');
    message.className = `col-12 ${className}`;
    message.textContent = text;
    tableBody.replaceChildren();
    container.replaceChildren(message);
    showContainer(true);
  }

  /**
   * Affiche une nouvelle liste (repart du haut).
   * @param {readonly Song[]} list
   */
  function render(list) {
    songs = list;
    rendered = 0;
    if (list.length === 0) {
      showMessage(t('songs.noResults'), 'text-body-secondary');
      return;
    }
    container.replaceChildren();
    tableBody.replaceChildren();
    showContainer(false);
    renderNextPage();
    // Si le repère de bas de liste était déjà visible (page raccourcie, défilement calé en bas),
    // l'observateur ne signalerait aucun changement : on le relance pour charger la suite.
    observer.unobserve(sentinel);
    observer.observe(sentinel);
  }

  return {
    render,

    /**
     * Montre ou cache le bouton playlist des chansons (niveau écriture, playlists configurées).
     * @param {boolean} visible
     */
    setPlaylistButtons(visible) {
      container.classList.toggle('can-edit-playlists', visible);
      table.classList.toggle('can-edit-playlists', visible);
    },

    /**
     * Passe en vignettes ou en tableau et redessine la liste courante depuis le haut.
     * @param {ViewMode} mode
     */
    setView(mode) {
      if (mode === view) return;
      view = mode;
      // Liste vide : un message (aucun résultat, erreur) est affiché, on le garde.
      if (songs.length === 0) showContainer(true);
      else render(songs);
    },

    /**
     * Marque l'en-tête du tableau qui correspond au tri (flèche et aria-sort).
     * @param {SortKey} sort
     */
    setSort(sort) {
      const sortState = columnSortState(sort);
      for (const header of sortHeaders) {
        const isSorted = sortState?.column === header.dataset.sortColumn;
        header.classList.toggle('is-sorted', isSorted);
        if (isSorted && sortState) header.setAttribute('aria-sort', sortState.direction);
        else header.removeAttribute('aria-sort');
        const arrow = sortState?.direction === 'descending' ? 'arrow-down' : 'arrow-up';
        header.querySelector('.song-sort-arrow use')?.setAttribute('href', `${ICONS}#${arrow}`);
      }
    },

    /**
     * Reflète l'état du lecteur sur les chansons affichées.
     * @param {string | null} songId
     * @param {PlayerStatus} status
     */
    setPlayback(songId, status) {
      const previous = playback.songId;
      playback = { songId, status };
      for (const id of new Set([previous, songId])) {
        if (!id) continue;
        const item = itemsContainer().querySelector(`.song-item[data-song-id="${CSS.escape(id)}"]`);
        if (item instanceof HTMLElement) applyPlayback(item, id === songId ? status : 'idle');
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
