// @ts-check
/**
 * Point d'entrée du navigateur : assemble i18n, état du serveur, filtres et grille.
 * @module main
 */
import {
  coverUrl,
  facetImageUrl,
  getFacetImages,
  getHealth,
  getMe,
  getPlaylists,
  getSongs,
  getUsdxLog,
  getUsdxStats,
  rescanCatalog,
  syncAllPlaylist,
} from './api.js';
import { createAuthView } from './authView.js';
import { createBackupsView } from './backupsView.js';
import { createBulkAudioTool } from './bulkAudioTool.js';
import { createBulkDuplicatesTool } from './bulkDuplicatesTool.js';
import { createBulkFormatTool } from './bulkFormatTool.js';
import { createBulkInstrumentalTool } from './bulkInstrumentalTool.js';
import { createBulkMp3Tool } from './bulkMp3Tool.js';
import { createBulkPlaylistTool } from './bulkPlaylistTool.js';
import { createBulkRenameTool } from './bulkRenameTool.js';
import { createBulkReplayGainTool } from './bulkReplayGainTool.js';
import { createBulkTools } from './bulkTools.js';
import { createBulkVideoTool } from './bulkVideoTool.js';
import { createCardPlaylistPopup } from './cardPlaylistPopup.js';
import { difficultyRanks, withDifficultyLevels } from './difficulty.js';
import { createFiltersView } from './filtersView.js';
import { getLanguage, initI18n, onLanguageChange, t } from './i18n.js';
import { createInviteView } from './inviteView.js';
import { createJukebox } from './jukebox.js';
import { createJukeboxDialog } from './jukeboxDialog.js';
import { createJukeboxScreen } from './jukeboxScreen.js';
import { initLanguageMenu } from './languageSelector.js';
import { createLyricsView } from './lyricsView.js';
import { createPlayerBar } from './playerBar.js';
import { pickMosaicSongs } from './playlistCovers.js';
import { createPlaylistCreateDialog } from './playlistCreateDialog.js';
import { createPlaylistEditor } from './playlistEditor.js';
import { createPlaylistMenu } from './playlistMenu.js';
import { createPreferencesView } from './preferencesView.js';
import { createPreviewPlayer } from './previewPlayer.js';
import { createSongDetailsView } from './songDetails.js';
import {
  criteriaFromParams,
  criteriaToParams,
  defaultCriteria,
  facetOptions,
  filterSongs,
  normalizeText,
  sortSongs,
} from './songFilters.js';
import { createSongGrid } from './songGrid.js';
import { parseViewMode, sortForColumn, VIEW_STORAGE_KEY } from './songViewCore.js';
import { createUsdxLogView } from './usdxLogView.js';
import { createVideoPanel } from './videoPanel.js';

/**
 * @template {HTMLElement} T
 * @param {string} id
 * @returns {T}
 */
const byId = (id) => /** @type {T} */ (document.getElementById(id));

const statusBadge = byId('server-status');
const resultsCount = byId('results-count');
const resultsCountShort = byId('results-count-short');

const videoPanel = createVideoPanel(byId('video-panel'));
const videoSwitch = /** @type {HTMLInputElement} */ (byId('video-switch'));
const rescanButton = /** @type {HTMLButtonElement} */ (byId('rescan-button'));
const bulkButton = /** @type {HTMLButtonElement} */ (byId('bulk-button'));
/** Menu principal (hamburger) : entrées visibles selon le niveau d'accès (data-requires). */
const mainMenu = byId('main-menu');
const mainMenuAlert = /** @type {HTMLElement} */ (
  byId('main-menu-button').querySelector('[data-part="alert"]')
);
const sortPlayedItem = /** @type {HTMLElement} */ (
  document.querySelector('[data-part="sort-played"]')
);
const playlistChip = /** @type {HTMLElement} */ (document.querySelector('[data-facet="playlist"]'));
/** Niveaux d'accès, du plus faible au plus fort (comme côté serveur). */
const ROLE_ORDER = ['read', 'write', 'admin'];

/**
 * Met à jour la barre de lecture (avec l'état du bouton vidéo).
 * @param {import('./previewPlayer.js').PlayerState} playerState
 */
function renderPlayerBar(playerState) {
  playerBar.render(
    playerState,
    {
      available: videoPanel.isAvailable(playerState.song),
      enabled: videoPanel.isEnabled(),
    },
    jukebox.getState(),
  );
}

const player = createPreviewPlayer(/** @type {HTMLAudioElement} */ (byId('preview-player')), {
  onChange(playerState) {
    grid.setPlayback(playerState.song?.id ?? null, playerState.status);
    // Écran « Soirée » ouvert : la vidéo de la barre est déchargée (pas de double lecture).
    videoPanel.sync(jukeboxScreen.isOpen() ? { ...playerState, song: null } : playerState);
    jukeboxScreen.render(playerState, jukebox.getState());
    renderPlayerBar(playerState);
  },
  // Le Juke box enchaîne : fin d'une chanson → pause puis suivante ; échec → suivante.
  onEnded: (song) => jukebox.handleEnded(song),
  onFailed: (song) => jukebox.handleFailed(song),
});

/** Juke box : enchaîne les chansons d'une playlist ou de la liste affichée. */
const jukebox = createJukebox({
  player,
  getSong: (id) => state.songs.find((s) => s.id === id),
  onChange(jukeboxState) {
    renderPlayerBar(player.getState());
    jukeboxScreen.render(player.getState(), jukeboxState);
  },
});

/** Écran « Soirée » du Juke box (plein écran). */
const jukeboxScreen = createJukeboxScreen(byId('jukebox-screen'), {
  getCurrentTime: () => player.currentTime(),
  onPrevious: () => jukebox.previous(),
  onNext: () => jukebox.next(),
  onToggle() {
    const { song } = player.getState();
    if (song) player.toggle(song);
  },
  onExit() {
    // Sortie du plein écran : le Juke box continue dans la barre de lecture.
    if (jukebox.isActive()) jukebox.setPresentation('bar');
    renderPlayerBar(player.getState());
    videoPanel.sync(player.getState());
  },
});

/** Arrête ce qui joue : le Juke box s'il tourne, sinon l'aperçu en cours. */
function stopPlayback() {
  if (jukebox.isActive()) jukebox.stop();
  else player.stop();
}

/**
 * Aperçu d'une chanson (vignette, fiche). Le lecteur est partagé : il arrête le Juke box.
 * @param {Song} song
 */
function previewSong(song) {
  if (jukebox.isActive()) jukebox.stop();
  player.toggle(song);
}

const playerBar = createPlayerBar(byId('player-bar'), {
  onToggle() {
    const { song } = player.getState();
    if (song) player.toggle(song);
  },
  onStop: stopPlayback,
  onPrevious: () => jukebox.previous(),
  onNext: () => jukebox.next(),
  onModeToggle() {
    jukebox.setMode(jukebox.getState().mode === 'full' ? 'preview' : 'full');
  },
  onFullscreen() {
    jukeboxScreen.open();
    jukebox.setPresentation('screen');
    videoPanel.sync({ ...player.getState(), song: null });
  },
  onVolume: (volume) => player.setVolume(volume),
  onSeek: (seconds) => player.seek(seconds),
  onToggleVideo() {
    videoPanel.toggle();
    videoSwitch.checked = videoPanel.isEnabled();
    renderPlayerBar(player.getState());
  },
});

const grid = createSongGrid({
  container: byId('song-grid'),
  table: byId('song-table'),
  sentinel: byId('song-grid-sentinel'),
  cardTemplate: /** @type {HTMLTemplateElement} */ (byId('song-card-template')),
  rowTemplate: /** @type {HTMLTemplateElement} */ (byId('song-row-template')),
  onPreview(songId) {
    const song = state.songs.find((s) => s.id === songId);
    if (song) previewSong(song);
  },
  onInfo(songId) {
    const song = state.songs.find((s) => s.id === songId);
    if (song) songDetails.open(song);
  },
  onPlaylists(songId, button) {
    const song = state.songs.find((s) => s.id === songId);
    if (song) cardPlaylistPopup.toggle(button, song);
  },
  // En-têtes du tableau : même effet que le menu Tri (critère sort, URL, menu à jour).
  onSort(column) {
    state.criteria = { ...state.criteria, sort: sortForColumn(column, state.criteria.sort) };
    applyFilters();
  },
});

/**
 * Bouton Vignettes / Tableau : applique le mode mémorisé, puis l'enregistre à chaque clic.
 * localStorage peut être bloqué par le navigateur : on garde alors les vignettes.
 */
function setupViewToggle() {
  const buttons = /** @type {HTMLElement[]} */ ([...document.querySelectorAll('[data-view]')]);
  /** @param {import('./songViewCore.js').ViewMode} mode */
  const show = (mode) => {
    grid.setView(mode);
    for (const button of buttons) {
      const isCurrent = button.dataset.view === mode;
      button.classList.toggle('active', isCurrent);
      button.setAttribute('aria-pressed', String(isCurrent));
    }
  };
  let saved = null;
  try {
    saved = localStorage.getItem(VIEW_STORAGE_KEY);
  } catch {
    // stockage indisponible : mode par défaut
  }
  show(parseViewMode(saved));
  for (const button of buttons) {
    button.addEventListener('click', () => {
      const mode = parseViewMode(button.dataset.view);
      show(mode);
      try {
        localStorage.setItem(VIEW_STORAGE_KEY, mode);
      } catch {
        // stockage indisponible : le choix vaut jusqu'au rechargement
      }
    });
  }
}

/**
 * Playlists d'une vignette. La grille n'est redessinée que si le filtre Playlists est actif :
 * sinon les vignettes ne changent pas, et la fenêtre reste ouverte pour cocher plusieurs cases.
 */
const cardPlaylistPopup = createCardPlaylistPopup({
  getPlaylists: () => state.playlists,
  canEdit: () => hasWriteAccess(),
  onChanged(playlist) {
    state.playlists = state.playlists.map((p) => (p.file === playlist.file ? playlist : p));
    linkSongsToPlaylists();
    if (state.criteria.playlist.length > 0) applyFilters();
  },
  async onCreated() {
    await loadPlaylists();
    if (state.criteria.playlist.length > 0) applyFilters();
  },
});

const filters = createFiltersView(
  { form: /** @type {HTMLFormElement} */ (byId('filters')), modal: byId('facet-modal') },
  {
    onChange(criteria) {
      state.criteria = criteria;
      applyFilters();
    },
    // Playlists : toutes, même vides (une playlist tout juste créée n'a aucune chanson).
    getFacetOptions: (key) =>
      facetOptions(
        state.songs,
        state.criteria,
        key,
        getLanguage(),
        key === 'playlist' ? state.playlists.map((p) => p.name) : [],
      ),
    getImageUrl: (key, value) => imageUrlFor(key, value),
    getMosaicUrls: (key, value) => (key === 'playlist' ? playlistCovers(value) : []),
    canCreate: (key) => key === 'playlist' && hasWriteAccess() && state.playlistsConfigured,
    onCreate() {
      // Bootstrap n'empile pas les fenêtres : le filtre se ferme, puis rouvre après.
      byId('facet-modal').addEventListener('hidden.bs.modal', () => playlistCreateDialog.open(), {
        once: true,
      });
      /** @type {any} */ (globalThis).bootstrap.Modal.getOrCreateInstance(
        byId('facet-modal'),
      ).hide();
    },
    getFooterAction: (key, selected) => allPlaylistAction(key, selected),
    // Playlist avec des lignes à réparer : petit bouton sur sa tuile (niveau écriture).
    getOptionAlert(key, value) {
      if (key !== 'playlist' || !hasWriteAccess()) return null;
      const playlist = state.playlists.find((p) => p.name === value);
      const count = playlist ? playlistProblems(playlist) : 0;
      return count > 0 ? t('bulk.playlists.alertCount', { count }) : null;
    },
    onOptionAlert() {
      byId('facet-modal').addEventListener('hidden.bs.modal', () => bulkPlaylistTool.open(), {
        once: true,
      });
      /** @type {any} */ (globalThis).bootstrap.Modal.getOrCreateInstance(
        byId('facet-modal'),
      ).hide();
    },
  },
);

/** Niveau écriture (ou admin) ? */
function hasWriteAccess() {
  return ROLE_ORDER.indexOf(state.role ?? '') >= ROLE_ORDER.indexOf('write');
}

/**
 * « Toutes les chansons » (all.upl) choisie dans le filtre : bouton pour la remettre à jour
 * avec toutes les chansons de la bibliothèque. Premier clic : bilan (+ / −), second clic :
 * écriture (sauvegarde avant).
 * @type {{ plan: { added: number, removed: number, moved: boolean } | null }}
 */
const allPlaylist = { plan: null };

/**
 * @param {import('./songFilters.js').FacetKey} key
 * @param {string[]} selected
 * @returns {import('./filtersView.js').FacetAction | null}
 */
function allPlaylistAction(key, selected) {
  const all = state.playlists.find((p) => p.file.toLowerCase() === 'all.upl');
  if (key !== 'playlist' || !hasWriteAccess() || !all || !selected.includes(all.name)) return null;
  const { plan } = allPlaylist;
  if (!plan) {
    return {
      label: t('filters.allReset'),
      async run() {
        try {
          const { data } = await syncAllPlaylist({ dryRun: true });
          allPlaylist.plan = data;
        } catch (error) {
          console.error(error);
        }
      },
    };
  }
  const changes = plan.added > 0 || plan.removed > 0 || plan.moved;
  return {
    label: changes
      ? t('filters.allConfirm', { added: plan.added, removed: plan.removed })
      : t('filters.allUpToDate'),
    disabled: !changes,
    async run() {
      try {
        await syncAllPlaylist({ dryRun: false });
        allPlaylist.plan = null;
        await loadPlaylists();
        applyFilters();
      } catch (error) {
        console.error(error);
      }
    },
  };
}

/** @typedef {import('./api.js').Song} Song */

const state = {
  /** @type {'connecting' | 'ok' | 'error'} */ server: 'connecting',
  /** @type {string | null} */ version: null,
  /** @type {Song[]} */ songs: [],
  /** Chansons de la liste affichée, dans l'ordre (source « liste affichée » du Juke box). */
  /** @type {string[]} */ visibleIds: [],
  /** @type {string | null} */ catalogError: null,
  criteria: defaultCriteria(),
  /** @type {import('./api.js').Role | null} */ role: null,
  /** Valeurs illustrées (texte normalisé) par facette. @type {Record<string, Set<string>>} */
  facetImages: {},
  /** Playlists .upl (PLAYLIST_DIR). @type {import('./api.js').Playlist[]} */
  playlists: [],
  /** Dossier de playlists configuré (création possible). */
  playlistsConfigured: false,
  /** Passages et scores d'UltraStar Deluxe (Ultrastar.db). @type {import('./api.js').UsdxStats | null} */
  usdxStats: null,
  /** Lignes de playlist refusées par UltraStar Deluxe alors que la chanson existe (journal). */
  usdxPlaylistRejects: 0,
};

/**
 * Code d'erreur traduisible d'une exception.
 * @param {unknown} error
 * @returns {string}
 */
function errorCodeOf(error) {
  return error instanceof Error && 'code' in error ? String(error.code) : 'INTERNAL_ERROR';
}

/** Affiche l'état du serveur dans la langue courante. */
function renderStatus() {
  if (state.server === 'connecting') {
    statusBadge.textContent = t('status.connecting');
    statusBadge.className = 'badge text-bg-secondary';
  } else if (state.server === 'ok') {
    statusBadge.textContent = state.version
      ? t('status.okVersion', { version: state.version })
      : t('status.ok');
    statusBadge.className = 'badge text-bg-success';
  } else {
    statusBadge.textContent = t('status.unreachable');
    statusBadge.className = 'badge text-bg-danger';
  }
  renderMenuAlert();
}

/** Garde les critères dans l'URL : un rechargement ou un favori conserve les filtres. */
function syncUrl() {
  const query = criteriaToParams(state.criteria).toString();
  history.replaceState(null, '', query ? `?${query}` : location.pathname);
}

/** Filtre, trie et affiche les chansons. */
function applyFilters() {
  if (state.catalogError) {
    grid.showError(t(`errors.${state.catalogError}`));
    resultsCount.textContent = '';
    resultsCountShort.textContent = '';
    filters.update(state.criteria, 0);
    return;
  }
  const visible = sortSongs(
    filterSongs(state.songs, state.criteria),
    state.criteria.sort,
    getLanguage(),
  );
  grid.setSort(state.criteria.sort);
  grid.render(visible);
  state.visibleIds = visible.map((song) => song.id);
  resultsCount.textContent = t('songs.shown', {
    count: visible.length,
    total: state.songs.length,
  });
  // Version courte pour téléphone (« shown » et non « count » : pas de pluriel ici)
  resultsCountShort.textContent = t('songs.shownShort', {
    shown: visible.length,
    total: state.songs.length,
  });
  filters.update(state.criteria, visible.length);
  syncUrl();
}

async function checkServer() {
  try {
    const { version } = await getHealth();
    Object.assign(state, { server: 'ok', version });
  } catch (error) {
    console.error(error);
    state.server = 'error';
  }
  renderStatus();
}

async function loadCatalog() {
  try {
    const { data } = await getSongs();
    // Niveau Facile / Moyen / Difficile : par tiers de la bibliothèque (filtre Difficulté).
    state.songs = withDifficultyLevels(data);
    state.catalogError = null;
  } catch (error) {
    console.error(error);
    state.catalogError = errorCodeOf(error);
    if (state.catalogError === 'AUTH_REQUIRED') authView.showLogin(); // session expirée
  }
  if (!state.catalogError) {
    await loadPlaylists(); // relie les chansons à leurs playlists
    await loadUltrastar(); // passages et scores d'UltraStar Deluxe, journal
  }
  // Onglet « Format 1.1.0 » : seulement si l'avertissement est détecté (préférences).
  bulkFormatTool.setVisible(
    state.songs.some((song) => song.warnings.some((w) => w.code === 'FORMAT_OUTDATED')),
  );
  applyFilters();
}

/**
 * Lit Ultrastar.db et Error.log (ULTRASTAR_DIR) : chaque chanson reçoit son nombre de passages
 * et son meilleur score (tri « Les plus chantées »). Facultatif : en cas d'échec, rien ne change.
 */
async function loadUltrastar() {
  const [stats, log] = await Promise.all([
    getUsdxStats().then(({ data }) => data, logAndNull),
    getUsdxLog().then(({ data }) => data, logAndNull),
  ]);
  state.usdxStats = stats;
  const played = stats?.available ? stats.songs : {};
  state.songs = state.songs.map((song) => ({
    ...song,
    timesPlayed: played[song.id]?.timesPlayed ?? 0,
    bestScore: played[song.id]?.scores[0]?.score ?? 0,
  }));
  sortPlayedItem.hidden = !stats?.available;
  usdxLogView.update(log, stats);
  // Même calcul que la réparation des playlists : chanson retrouvée par l'outil, dans une
  // playlist du dossier, et ligne pas déjà comptée comme « écriture différente ».
  /** @param {string} file @param {string} artist @param {string} title */
  const lineKey = (file, artist, title) =>
    `${file.toLowerCase()}\u0000${normalizeText(artist)}\u0000${normalizeText(title)}`;
  const files = new Set(state.playlists.map((p) => p.file.toLowerCase()));
  const misspelled = new Set(
    state.playlists.flatMap((p) =>
      (p.misspelled ?? []).map((e) => lineKey(p.file, e.artist, e.title)),
    ),
  );
  state.usdxPlaylistRejects = (log?.entries ?? []).filter((e) => {
    const miss = e.playlistMiss;
    return (
      miss &&
      e.songId &&
      files.has(miss.file.toLowerCase()) &&
      !misspelled.has(lineKey(miss.file, miss.artist, miss.title))
    );
  }).length;
  renderPlaylistAlert();
}

/**
 * @param {unknown} error
 * @returns {null}
 */
function logAndNull(error) {
  console.error(error);
  return null;
}

/**
 * Charge les playlists et indique à chaque chanson celles qui la contiennent
 * (facette « Playlists »). Sans playlist, la pastille reste cachée.
 */
async function loadPlaylists() {
  try {
    const { data, meta } = await getPlaylists();
    state.playlists = data;
    state.playlistsConfigured = meta.configured;
    playlistMenu.setVisible(meta.configured);
    grid.setPlaylistButtons(meta.configured && hasWriteAccess());
  } catch (error) {
    console.error(error);
    state.playlists = [];
    playlistMenu.setVisible(false);
  }
  linkSongsToPlaylists();
}

/** Indique à chaque chanson les playlists qui la contiennent (facette « Playlists »). */
function linkSongsToPlaylists() {
  /** @type {Map<string, string[]>} */
  const names = new Map();
  for (const playlist of state.playlists) {
    for (const id of playlist.songIds) names.set(id, [...(names.get(id) ?? []), playlist.name]);
  }
  state.songs = state.songs.map((song) => ({ ...song, playlists: names.get(song.id) ?? [] }));
  playlistChip.hidden = state.playlists.length === 0;
  renderPlaylistAlert();
}

/**
 * Pastille « outils n » à côté du filtre Playlists : lignes de playlist sans chanson (niveau
 * écriture) ; un clic ouvre leur réparation.
 */
function renderPlaylistAlert() {
  // Lignes introuvables, plus celles qu'UltraStar Deluxe a refusées (journal) alors que la
  // chanson existe. Compteur sur « Corrections en masse » du menu ; chaque playlist
  // concernée est aussi signalée sur sa vignette, dans le filtre Playlists.
  const broken =
    state.playlists.reduce((n, playlist) => n + playlistProblems(playlist), 0) +
    state.usdxPlaylistRejects;
  const count = /** @type {HTMLElement} */ (bulkButton.querySelector('[data-part="count"]'));
  count.hidden = broken === 0 || !hasWriteAccess();
  count.textContent = String(broken);
  count.title = t('bulk.playlists.alertCount', { count: broken });
  renderMenuAlert();
}

/**
 * Lignes d'une playlist à réparer (introuvables ou d'écriture différente).
 * @param {import('./api.js').Playlist} playlist
 */
function playlistProblems(playlist) {
  return playlist.missing.length + (playlist.misspelled?.length ?? 0);
}

/** Point rouge sur le menu : serveur injoignable, ou playlists à réparer (écriture). */
function renderMenuAlert() {
  const count = /** @type {HTMLElement} */ (bulkButton.querySelector('[data-part="count"]'));
  mainMenuAlert.hidden = state.server !== 'error' && count.hidden;
}

/** Menu « Playlists » de la barre de lecture : ajout / retrait de la chanson en cours. */
const playlistMenu = createPlaylistMenu(
  /** @type {HTMLElement} */ (document.querySelector('.player-playlists')),
  {
    getSong: () => player.getState().song,
    getPlaylists: () => state.playlists,
    canEdit: () => ROLE_ORDER.indexOf(state.role ?? '') >= ROLE_ORDER.indexOf('write'),
    onChanged(playlist) {
      state.playlists = state.playlists.map((p) => (p.file === playlist.file ? playlist : p));
      linkSongsToPlaylists();
      applyFilters();
    },
    async onCreated() {
      await loadPlaylists();
      applyFilters();
    },
  },
);

/**
 * Pochettes de la mosaïque d'une playlist (ses premières chansons avec pochette).
 * @param {string} name
 * @returns {string[]}
 */
function playlistCovers(name) {
  const playlist = state.playlists.find((p) => p.name === name);
  if (!playlist) return [];
  const songsById = new Map(state.songs.map((song) => [song.id, song]));
  return pickMosaicSongs(playlist.songIds, songsById)
    .map((song) => coverUrl(song))
    .filter((url) => url !== null);
}

/**
 * URL de l'image d'une valeur de facette, si UltraStar en fournit une.
 * @param {string} key
 * @param {string} value
 * @returns {string | null}
 */
function imageUrlFor(key, value) {
  return state.facetImages[key]?.has(imageKey(value)) ? facetImageUrl(key, value) : null;
}

/**
 * Clé de comparaison des images : sans casse ni accents, « _ » = espace
 * (« Love Song », « LOVE_SONG » et « love song » sont la même image).
 * @param {string} value
 * @returns {string}
 */
function imageKey(value) {
  return normalizeText(value.replace(/_/g, ' '));
}

const songDetails = createSongDetailsView(
  {
    modal: byId('song-modal'),
    musicBrainzModal: byId('musicbrainz-modal'),
    renameModal: byId('rename-modal'),
  },
  {
    getImageUrl: imageUrlFor,
    onPlay: previewSong,
    canEdit: () => ROLE_ORDER.indexOf(state.role ?? '') >= ROLE_ORDER.indexOf('write'),
    getSuggestions: (header) => suggestionsFor(header),
    onSongUpdated(song) {
      // La chanson revient du serveur sans ses playlists : on garde celles déjà connues.
      state.songs = state.songs.map((s) =>
        s.id === song.id
          ? {
              ...song,
              playlists: s.playlists,
              timesPlayed: s.timesPlayed,
              bestScore: s.bestScore,
              difficultyLevel: s.difficultyLevel,
            }
          : s,
      );
      applyFilters();
    },
    // Renommage : la lecture est arrêtée (fichiers libérés sous Windows), puis la liste est
    // rechargée, car les identifiants des chansons dépendent de leur chemin.
    onBeforeApply: stopPlayback,
    getUltrastarStats: (songId) =>
      state.usdxStats?.available ? (state.usdxStats.songs[songId] ?? null) : undefined,
    canDelete: () => state.role === 'admin',
    onDeleted: loadCatalog,
    async onRenamed(songId) {
      await loadCatalog();
      return state.songs.find((s) => s.id === songId) ?? null;
    },
    onLyrics: (song) => lyricsView.open(song),
    getDifficultyRanks: (song) => difficultyRanks(state.songs, song),
  },
);

/** Nouvelle playlist (depuis le filtre Playlists) : à la fermeture, retour au filtre. */
const playlistCreateDialog = createPlaylistCreateDialog({
  modal: byId('playlist-create-modal'),
  async onCreated() {
    await loadPlaylists();
    applyFilters();
  },
  onClosed: () => filters.open('playlist'),
});
// Filtre fermé : un bilan « Toutes les chansons » en attente est abandonné.
byId('facet-modal').addEventListener('hidden.bs.modal', () => {
  allPlaylist.plan = null;
});

/** Fenêtre de lancement du Juke box (bouton à côté du nombre de chansons). */
const jukeboxDialog = createJukeboxDialog(byId('jukebox-modal'), {
  getPlaylists: () => state.playlists,
  getVisibleIds: () => state.visibleIds,
  onStart(options) {
    // Plein écran demandé tout de suite : le navigateur l'exige pendant le clic.
    if (options.presentation === 'screen') jukeboxScreen.open();
    jukebox.start(options);
  },
});
byId('jukebox-button').addEventListener('click', () => jukeboxDialog.open());

/** Paroles synchronisées : à la fermeture, retour à la fiche de la chanson. */
const lyricsView = createLyricsView({
  modal: byId('lyrics-modal'),
  onBeforePlay: stopPlayback,
  canEdit: () => ROLE_ORDER.indexOf(state.role ?? '') >= ROLE_ORDER.indexOf('write'),
  onSongUpdated(song) {
    state.songs = state.songs.map((s) =>
      s.id === song.id
        ? {
            ...song,
            playlists: s.playlists,
            timesPlayed: s.timesPlayed,
            bestScore: s.bestScore,
            difficultyLevel: s.difficultyLevel,
          }
        : s,
    );
    applyFilters();
  },
  onClosed(song) {
    songDetails.open(state.songs.find((s) => s.id === song.id) ?? song);
  },
});

/**
 * Valeurs existantes dans la bibliothèque, proposées lors d'une modification.
 * @param {'EDITION' | 'TAGS' | 'CREATOR' | 'LANGUAGE' | 'GENRE' | 'YEAR' | 'P1' | 'P2'} header
 * @returns {string[]}
 */
function suggestionsFor(header) {
  /** @type {Record<string, (song: Song) => string[]>} */
  const pick = {
    EDITION: (s) => s.editions,
    TAGS: (s) => s.tags,
    CREATOR: (s) => s.creators,
    LANGUAGE: (s) => s.languages,
    GENRE: (s) => s.genres,
  };
  if (!pick[header]) return []; // année, chanteurs : pas de liste proposée
  /** @type {Map<string, string>} */
  const byKey = new Map();
  for (const song of state.songs) {
    for (const value of pick[header](song)) {
      const key = normalizeText(value);
      if (key && !byKey.has(key)) byKey.set(key, value);
    }
  }
  const collator = new Intl.Collator(getLanguage(), { sensitivity: 'base', numeric: true });
  return [...byKey.values()].sort(collator.compare);
}

const authView = createAuthView({
  badge: byId('role-badge'),
  loginButton: /** @type {HTMLButtonElement} */ (byId('login-button')),
  logoutButton: /** @type {HTMLButtonElement} */ (byId('logout-button')),
  modal: byId('login-modal'),
});

/** Interrupteur « Vidéos » : même réglage que le bouton vidéo de la barre de lecture. */
videoSwitch.checked = videoPanel.isEnabled();
videoSwitch.addEventListener('change', () => {
  videoPanel.setEnabled(videoSwitch.checked);
  renderPlayerBar(player.getState());
});

/** Inviter des amis : QR code de l'adresse réseau. */
const inviteView = createInviteView({ modal: byId('invite-modal') });

/** Journal d'UltraStar Deluxe : « Ouvrir la chanson » affiche sa fiche. */
const usdxLogView = createUsdxLogView(
  {
    modal: byId('usdx-log-modal'),
    button: /** @type {HTMLButtonElement} */ (byId('usdx-log-button')),
  },
  {
    getSongLabel(songId) {
      const song = state.songs.find((s) => s.id === songId);
      return song ? `${song.artist ?? ''} - ${song.title ?? ''}` : null;
    },
    onOpenSong(songId) {
      const song = state.songs.find((s) => s.id === songId);
      if (song) songDetails.open(song);
    },
  },
);

/** Corrections en masse : après une conversion, on recharge la liste (avertissements à jour). */
const bulkTools = createBulkTools({ modal: byId('bulk-modal'), onDone: loadCatalog });
const bulkVideoTool = createBulkVideoTool({ modal: byId('bulk-modal'), onDone: loadCatalog });
const bulkAudioTool = createBulkAudioTool({ modal: byId('bulk-modal'), onDone: loadCatalog });
const bulkMp3Tool = createBulkMp3Tool({ modal: byId('bulk-modal'), onDone: loadCatalog });
const bulkFormatTool = createBulkFormatTool({ modal: byId('bulk-modal'), onDone: loadCatalog });
const bulkInstrumentalTool = createBulkInstrumentalTool({
  modal: byId('bulk-modal'),
  onDone: loadCatalog,
});
/** Réparation des playlists : après écriture, catalogue et playlists rechargés. */
const bulkPlaylistTool = createBulkPlaylistTool({
  modal: byId('bulk-modal'),
  getSongs: () => state.songs,
  onDone: loadCatalog,
  onOpenSong(songId) {
    const song = state.songs.find((s) => s.id === songId);
    if (song) songDetails.open(song);
  },
  getPlaylists: () => state.playlists,
  onEdit(file, options) {
    // Bootstrap n'empile pas les fenêtres : on passe des corrections en masse à l'éditeur.
    const bulk = /** @type {any} */ (globalThis).bootstrap.Modal.getOrCreateInstance(
      byId('bulk-modal'),
    );
    byId('bulk-modal').addEventListener(
      'hidden.bs.modal',
      () => playlistEditor.open(file, options),
      {
        once: true,
      },
    );
    bulk.hide();
  },
});
/** Éditeur de playlist : à la fermeture, retour aux corrections en masse (liste à jour). */
const playlistEditor = createPlaylistEditor({
  modal: byId('playlist-editor-modal'),
  getSongs: () => state.songs,
  async onClosed(saved) {
    if (saved) await loadCatalog();
    bulkPlaylistTool.open();
  },
});
/** Renommage selon les normes, en masse (annulable). */
const bulkRenameTool = createBulkRenameTool({ modal: byId('bulk-modal'), onDone: loadCatalog });
/** Doublons de la bibliothèque : rapport seulement. */
const bulkDuplicatesTool = createBulkDuplicatesTool({
  modal: byId('bulk-modal'),
  getSongs: () => state.songs,
  onOpenSong(songId) {
    const song = state.songs.find((s) => s.id === songId);
    if (song) songDetails.open(song);
  },
});
const bulkReplayGainTool = createBulkReplayGainTool({
  modal: byId('bulk-modal'),
  onDone: loadCatalog,
});
/** Préférences (admin) : après enregistrement, la liste est rechargée (avertissements à jour). */
const preferencesView = createPreferencesView({
  modal: byId('preferences-modal'),
  onSaved: loadCatalog,
});
/** Nettoyage des sauvegardes (admin). */
const backupsView = createBackupsView(byId('backups-modal'));
// Menu ⚙ : « Norme de nommage », « Les sauvegardes » ou « Avertissements » ouvre la fenêtre
// sur sa partie.
for (const item of mainMenu.querySelectorAll('[data-preferences-section]')) {
  item.addEventListener('click', () =>
    preferencesView.open(
      /** @type {'naming' | 'backups' | 'warnings'} */ (
        /** @type {HTMLElement} */ (item).dataset.preferencesSection
      ),
    ),
  );
}

/** Bouton « Actualiser » : relit les fichiers .txt et les pochettes des catégories, puis recharge. */
rescanButton.addEventListener('click', async () => {
  rescanButton.disabled = true;
  rescanButton.classList.add('is-busy');
  try {
    const { data } = await rescanCatalog();
    await Promise.all([loadCatalog(), loadFacetImages()]);
    resultsCount.textContent = `${resultsCount.textContent} · ${t('catalog.rescanned', {
      seconds: (data.durationMs / 1000).toLocaleString(getLanguage(), {
        minimumFractionDigits: 1,
        maximumFractionDigits: 1,
      }),
    })}`;
  } catch (error) {
    console.error(error);
    resultsCount.textContent = t(`errors.${errorCodeOf(error)}`);
  } finally {
    rescanButton.disabled = false;
    rescanButton.classList.remove('is-busy');
  }
});

/** Charge la liste des images de catégories (facultatif : sans elle, tuiles avec initiales). */
async function loadFacetImages() {
  try {
    const { data } = await getFacetImages();
    state.facetImages = Object.fromEntries(
      Object.entries(data).map(([key, values]) => [key, new Set(values.map(imageKey))]),
    );
  } catch (error) {
    console.error(error);
  }
}

async function init() {
  await initI18n();
  initLanguageMenu(byId('language-menu'));
  state.criteria = criteriaFromParams(new URLSearchParams(location.search));
  filters.update(state.criteria, 0);
  setupViewToggle();
  renderStatus();

  onLanguageChange(() => {
    cardPlaylistPopup.refresh();
    authView.refresh();
    songDetails.refresh();
    bulkTools.refresh();
    bulkDuplicatesTool.refresh();
    bulkRenameTool.refresh();
    lyricsView.refresh();
    jukeboxDialog.refresh();
    jukeboxScreen.refresh();
    bulkVideoTool.refresh();
    bulkAudioTool.refresh();
    bulkMp3Tool.refresh();
    bulkReplayGainTool.refresh();
    bulkFormatTool.refresh();
    bulkInstrumentalTool.refresh();
    bulkPlaylistTool.refresh();
    playlistEditor.refresh();
    renderPlaylistAlert();
    playlistMenu.refresh();
    preferencesView.refresh();
    backupsView.refresh();
    usdxLogView.refresh();
    inviteView.refresh();
    renderStatus();
    applyFilters();
    renderPlayerBar(player.getState());
  });

  // Échap arrête la preview (sauf pendant la saisie dans la recherche).
  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || event.target instanceof HTMLInputElement) return;
    if (document.body.classList.contains('modal-open')) return; // Échap ferme d'abord la fenêtre ouverte
    if (jukeboxScreen.isOpen()) return; // Échap quitte le plein écran, le Juke box continue
    stopPlayback();
  });
  renderPlayerBar(player.getState());

  // Droits d'accès : sans connexion, on affiche seulement la fenêtre de connexion.
  const loginError = new URLSearchParams(location.search).get('login'); // retour de /login?key=…
  const { data: me } = await getMe();
  state.role = me.role;
  authView.setState(me);
  grid.setPlaylistButtons(state.playlistsConfigured && hasWriteAccess());
  const canWrite = ROLE_ORDER.indexOf(me.role ?? '') >= ROLE_ORDER.indexOf('write');
  rescanButton.hidden = !canWrite;
  bulkButton.hidden = !canWrite;
  // Onglet « Instrumentaux » : un fichier y est effacé, niveau admin.
  bulkInstrumentalTool.setVisible(me.role === 'admin');
  // Entrées réservées à un niveau d'accès (séparateurs compris).
  for (const item of mainMenu.querySelectorAll('[data-requires]')) {
    const needed = /** @type {HTMLElement} */ (item).dataset.requires ?? 'admin';
    /** @type {HTMLElement} */ (item).hidden =
      ROLE_ORDER.indexOf(me.role ?? '') < ROLE_ORDER.indexOf(needed);
  }
  renderPlaylistAlert();
  if (!me.role) {
    await checkServer();
    authView.showLogin(loginError);
    return;
  }
  await Promise.all([checkServer(), loadCatalog(), loadFacetImages()]);
}

init().catch(console.error);
