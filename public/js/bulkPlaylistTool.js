// @ts-check
/**
 * Onglet « Playlists » des corrections en masse (niveau écriture) : lignes de playlist qui ne
 * correspondent à aucune chanson (artiste ou titre renommé, faute de frappe, chanson
 * supprimée).
 *
 * Pour chaque ligne, un choix :
 * - une chanson suggérée (pourcentage de ressemblance ; la meilleure est choisie d'office
 *   quand elle est sûre), ou « Autre chanson… » avec une recherche dans la bibliothèque :
 *   la ligne prend le nom actuel de la chanson ;
 * - « Retirer de la playlist » (chanson supprimée) ;
 * - « Ne rien changer ».
 * Quand c'est la chanson qui est mal écrite (« Jones- »), « Corriger la chanson » lui donne
 * l'écriture de la playlist (sauvegarde ; les autres playlists suivent) : la ligne est alors
 * retrouvée sans toucher à la playlist.
 * Application : une écriture par playlist, sauvegardée avant, refusée si elle a changé.
 *
 * Journal d'UltraStar Deluxe (dernière session, si ULTRASTAR_DIR est configuré) : une ligne
 * qu'il n'a pas trouvée est marquée « signalée par UltraStar Deluxe » ; si l'outil retrouve
 * pourtant la chanson, elle est listée à part (« refusées par UltraStar Deluxe ») avec un
 * lien vers sa fiche : c'est la chanson qui pose problème (fichier audio, en-tête…).
 *
 * Copies d'UltraStar Deluxe : il lit ses propres playlists (ULTRASTAR_DIR/playlists). Les
 * copies différentes de celles du dossier sont listées (« pas à jour ») ; les lignes de son
 * journal qui viennent d'une ancienne copie ne sont pas présentées comme des refus.
 *
 * Lignes répétées (même texte plusieurs fois) : « Retirer les doublons » garde la première.
 * Lignes « Artiste - Titre » (tiret au lieu de « : ») : illisibles pour UltraStar Deluxe ;
 * la chanson retrouvée est proposée, la ligne est réécrite au bon format.
 *
 * @module bulkPlaylistTool
 */
import { ApiError, bulkRepairPlaylists, syncAllPlaylist, updateSongHeaders } from './api.js';
import { getLanguage, t } from './i18n.js';

/** @typedef {import('./api.js').BrokenPlaylist} BrokenPlaylist */
/** @typedef {import('./api.js').PlaylistSuggestion} PlaylistSuggestion */
/** @typedef {import('./api.js').UsdxRejectedLine} UsdxRejectedLine */
/** @typedef {import('./api.js').UsdxPlaylistCopy} UsdxPlaylistCopy */
/** @typedef {import('./api.js').Song} Song */

/** Score à partir duquel la meilleure suggestion est choisie d'office. */
const AUTO_SCORE = 85;
/** Valeurs spéciales du choix. */
const KEEP = 'keep';
const REMOVE = 'remove';
const OTHER = 'other';
/** Ligne répétée : retirer les répétitions, garder la première. */
const REPEATS = 'repeats';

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
 * « 2026-11-28 10:00:05 » (heure du PC) → date lisible dans la langue de l'interface.
 * @param {string | null} time
 */
function formatLogDate(time) {
  if (!time) return '—';
  const date = new Date(time.replace(' ', 'T'));
  return Number.isNaN(date.getTime()) ? time : date.toLocaleString(getLanguage());
}

/** @param {{ artist: string | null, title: string | null }} song */
const songLabel = (song) => `${song.artist ?? ''} : ${song.title ?? ''}`;

/**
 * @param {object} options
 * @param {HTMLElement} options.modal  Fenêtre #bulk-modal.
 * @param {() => Song[]} options.getSongs  Chansons de la bibliothèque (« Autre chanson… »).
 * @param {() => Promise<void>} options.onDone  Après une écriture (recharger catalogue et playlists).
 * @param {(songId: string) => void} options.onOpenSong  Ouvre la fiche d'une chanson.
 * @param {() => { file: string, name: string }[]} options.getPlaylists  Toutes les playlists.
 * @param {(file: string, options?: { problemsOnly?: boolean, search?: string }) => void} options.onEdit
 *   Ouvre l'éditeur d'une playlist.
 */
export function createBulkPlaylistTool({
  modal,
  getSongs,
  onDone,
  onOpenSong,
  getPlaylists,
  onEdit,
}) {
  const tool = /** @type {HTMLElement} */ (modal.querySelector('[data-bulk-tool="playlists"]'));
  const tab = /** @type {HTMLButtonElement} */ (modal.querySelector('#bulk-tab-playlists'));
  /** @param {string} name */
  const part = (name) => /** @type {any} */ (tool.querySelector(`[data-part="${name}"]`));
  /** @type {HTMLButtonElement} */ const simulateButton = part('simulate');
  /** @type {HTMLButtonElement} */ const applyButton = part('apply');
  /** @type {HTMLElement} */ const status = part('status');
  /** @type {HTMLElement} */ const list = part('list');
  /** @type {HTMLUListElement} */ const errorList = part('errors');
  const datalist = /** @type {HTMLDataListElement} */ (
    tool.querySelector('#playlist-song-options')
  );
  /** @type {HTMLElement} */ const allSync = part('all-sync');

  /**
   * Playlist de toutes les chansons : bilan en attente de confirmation, et message.
   * @type {{ plan: { created: boolean, added: number, removed: number, moved: boolean } | null,
   *   text: string, busy: boolean }}
   */
  const allState = { plan: null, text: '', busy: false };

  /** Lien discret « Créer / mettre à jour la playlist de toutes les chansons ». */
  function renderAllSync() {
    allSync.hidden = !state.configured;
    /** @param {string} text @param {string} className @param {() => void} action */
    const link = (text, className, action) => {
      const button = /** @type {HTMLButtonElement} */ (
        el('button', `btn btn-link btn-sm p-0 ${className}`, text)
      );
      button.type = 'button';
      button.disabled = allState.busy;
      button.addEventListener('click', action);
      return button;
    };
    if (allState.plan) {
      const { created, added, removed, moved } = allState.plan;
      const changes = created || added > 0 || removed > 0 || moved;
      allSync.replaceChildren(
        el(
          'span',
          'text-body-secondary',
          created
            ? t('bulk.playlists.allCreate', { count: added })
            : changes
              ? t('bulk.playlists.allUpdate', { added, removed })
              : t('bulk.playlists.allUpToDate'),
        ),
        ...(changes ? [link(t('bulk.playlists.allConfirm'), '', () => syncAll(false))] : []),
        link(t('video.cancel'), 'text-body-secondary', () => {
          allState.plan = null;
          renderAllSync();
        }),
      );
      return;
    }
    allSync.replaceChildren(
      link(t('bulk.playlists.allSync'), 'text-body-secondary', () => syncAll(true)),
      ...(allState.text ? [el('span', 'text-body-secondary', allState.text)] : []),
    );
  }

  /**
   * @param {boolean} dryRun  true : bilan ; false : écriture (sauvegarde avant).
   */
  async function syncAll(dryRun) {
    allState.busy = true;
    renderAllSync();
    try {
      const { data } = await syncAllPlaylist({ dryRun });
      if (dryRun) {
        allState.plan = data;
      } else {
        allState.plan = null;
        allState.text = t('bulk.playlists.allDone', { file: data.file });
        await onDone();
        await simulate(true);
      }
    } catch (error) {
      console.error(error);
      allState.plan = null;
      allState.text = t(`errors.${codeOf(error)}`);
    } finally {
      allState.busy = false;
    }
    renderAllSync();
  }

  /**
   * Choix de chaque ligne, par clé « fichier \0 artiste \0 titre » : id de chanson, KEEP,
   * REMOVE ou OTHER (avec `other` = texte saisi).
   * @type {{
   *   phase: 'idle' | 'simulating' | 'ready' | 'applying' | 'done' | 'failed',
   *   configured: boolean,
   *   playlists: BrokenPlaylist[],
   *   usdxRejected: UsdxRejectedLine[],
   *   usdxStale: Omit<UsdxRejectedLine, 'songId'>[],
   *   usdxCopies: UsdxPlaylistCopy[],
   *   logStartedAt: string | null,
   *   choices: Map<string, { value: string, other: string }>,
   *   results: { file: string, status: string, code?: string, replaced?: number, removed?: number }[],
   *   errorCode: string | null,
   *   message: string | null,
   * }}
   */
  const state = {
    phase: 'idle',
    configured: true,
    playlists: [],
    usdxRejected: [],
    usdxStale: [],
    usdxCopies: [],
    logStartedAt: null,
    choices: new Map(),
    results: [],
    errorCode: null,
    message: null,
  };

  /** @param {string} file @param {{ artist: string, title: string, line?: string }} entry */
  const keyOf = (file, entry) =>
    `${file}\u0000${entry.line ?? ''}\u0000${entry.artist}\u0000${entry.title}`;

  /** Chansons par libellé « Artiste : Titre » (recherche « Autre chanson… »). */
  function songsByLabel() {
    /** @type {Map<string, string>} */
    const map = new Map();
    for (const song of getSongs()) if (song.artist && song.title) map.set(songLabel(song), song.id);
    return map;
  }

  function fillDatalist() {
    datalist.replaceChildren(
      ...[...songsByLabel().keys()].sort().map((label) => {
        const option = document.createElement('option');
        option.value = label;
        return option;
      }),
    );
  }

  /**
   * Chanson choisie pour une ligne : id, null pour retirer, undefined pour ne rien changer.
   * @param {string} key
   * @param {Map<string, string>} labels
   * @returns {string | null | undefined}
   */
  function resolvedChoice(key, labels) {
    const choice = state.choices.get(key);
    if (!choice || choice.value === KEEP) return undefined;
    if (choice.value === REMOVE) return null;
    if (choice.value === OTHER) return labels.get(choice.other.trim()) ?? undefined;
    return choice.value;
  }

  /** Changements à envoyer, par playlist. */
  function plannedChanges() {
    const labels = songsByLabel();
    return state.playlists
      .map((playlist) => ({
        file: playlist.file,
        expectedModifiedAt: playlist.modifiedAt,
        changes: playlist.missing.flatMap((entry) => {
          const key = keyOf(playlist.file, entry);
          if (state.choices.get(key)?.value === REPEATS) {
            return [{ artist: entry.artist, title: entry.title, songId: null, keepFirst: true }];
          }
          const songId = resolvedChoice(key, labels);
          if (songId === undefined) return [];
          // Ligne mal formée : désignée par son texte exact.
          const line = entry.line ? { line: entry.line } : {};
          return [{ artist: entry.artist, title: entry.title, songId, ...line }];
        }),
      }))
      .filter((item) => item.changes.length > 0);
  }

  /**
   * « Corriger la chanson » : la chanson prend l'écriture de la playlist (artiste et/ou
   * titre), ce qui répare la ligne sans toucher à cette playlist.
   * @param {{ artist: string, title: string }} entry
   * @param {PlaylistSuggestion} suggestion
   */
  async function fixSong(entry, suggestion) {
    /** @type {Record<string, string>} */
    const values = {};
    if (entry.artist.trim() !== suggestion.artist) values.ARTIST = entry.artist.trim();
    if (entry.title.trim() !== suggestion.title) values.TITLE = entry.title.trim();
    if (Object.keys(values).length === 0) return;
    state.phase = 'applying';
    render();
    try {
      await updateSongHeaders(suggestion.id, {
        values,
        expectedModifiedAt: suggestion.modifiedAt,
      });
      state.message = t('bulk.playlists.songFixed', { song: songLabel(entry) });
      await onDone();
      await simulate(true);
      return;
    } catch (error) {
      console.error(error);
      Object.assign(state, { phase: 'ready', message: t(`errors.${codeOf(error)}`) });
    }
    render();
  }

  /**
   * Une ligne cassée : texte de la playlist, choix, recherche éventuelle, correction de la
   * chanson.
   * @param {BrokenPlaylist} playlist
   * @param {BrokenPlaylist['missing'][number]} entry
   */
  function entryRow(playlist, entry) {
    if (entry.repeated) return repeatedRow(playlist, entry);
    const key = keyOf(playlist.file, entry);
    const choice = state.choices.get(key) ?? { value: KEEP, other: '' };
    const busy = state.phase === 'applying' || state.phase === 'simulating';
    const row = el('li', 'list-group-item');
    // Ligne mal formée : son texte tel qu'écrit dans le fichier.
    const head = el('div', 'fw-semibold text-break', entry.line ?? songLabel(entry));
    if (entry.spelling) {
      head.append(' ', el('span', 'badge text-bg-warning fw-normal', t('bulk.playlists.spelling')));
    }
    if (entry.duplicate) {
      head.append(
        ' ',
        el('span', 'badge text-bg-secondary fw-normal', t('bulk.playlists.duplicate')),
      );
    }
    if (entry.fromLog) {
      head.append(' ', el('span', 'badge text-bg-warning fw-normal', t('bulk.playlists.fromLog')));
    }
    if (entry.separator) {
      head.append(
        ' ',
        el('span', 'badge text-bg-warning fw-normal', t('bulk.playlists.separator')),
      );
    }
    row.append(head);

    const controls = el('div', 'd-flex flex-wrap align-items-center gap-2 mt-1');
    const select = /** @type {HTMLSelectElement} */ (
      el('select', 'form-select form-select-sm w-auto mw-100')
    );
    select.setAttribute('aria-label', t('bulk.playlists.choice', { song: songLabel(entry) }));
    select.disabled = busy;
    /** @param {string} value @param {string} label */
    const option = (value, label) => {
      const node = /** @type {HTMLOptionElement} */ (el('option', '', label));
      node.value = value;
      node.selected = choice.value === value;
      return node;
    };
    for (const suggestion of entry.suggestions) {
      select.append(
        option(
          suggestion.id,
          entry.spelling
            ? t('bulk.playlists.fixSpelling', { song: songLabel(suggestion) })
            : t('bulk.playlists.replaceBy', {
                song: songLabel(suggestion),
                score: suggestion.score,
              }),
        ),
      );
    }
    select.append(
      option(OTHER, t('bulk.playlists.other')),
      option(REMOVE, t('bulk.playlists.remove')),
      option(KEEP, t('bulk.playlists.keep')),
    );
    select.addEventListener('change', () => {
      state.choices.set(key, { value: select.value, other: choice.other });
      render();
    });
    controls.append(select);

    if (choice.value === OTHER) {
      const input = /** @type {HTMLInputElement} */ (
        el('input', 'form-control form-control-sm w-auto flex-grow-1')
      );
      input.type = 'search';
      input.setAttribute('list', 'playlist-song-options');
      input.placeholder = t('bulk.playlists.search');
      input.setAttribute('aria-label', t('bulk.playlists.search'));
      input.value = choice.other;
      input.disabled = busy;
      input.addEventListener('change', () => {
        state.choices.set(key, { value: OTHER, other: input.value });
        render();
      });
      controls.append(input);
      if (choice.other && !songsByLabel().has(choice.other.trim())) {
        controls.append(el('span', 'small text-danger', t('bulk.playlists.unknownSong')));
      }
    }

    // La chanson choisie est mal écrite ? Lui donner l'écriture de la playlist.
    const chosen = entry.suggestions.find((s) => s.id === choice.value);
    if (chosen?.canFixSong && songLabel(chosen) !== songLabel(entry)) {
      const fix = /** @type {HTMLButtonElement} */ (
        el('button', 'btn btn-sm btn-outline-secondary')
      );
      fix.type = 'button';
      fix.disabled = busy;
      fix.textContent = t('bulk.playlists.fixSong');
      fix.title = t('bulk.playlists.fixSongHint', { song: songLabel(entry) });
      fix.addEventListener('click', () => fixSong(entry, chosen));
      controls.append(fix);
    }
    if (entry.suggestions.length === 0) {
      controls.append(el('span', 'small text-body-secondary', t('bulk.playlists.noSuggestion')));
    }
    row.append(controls);
    return row;
  }

  /**
   * Ligne présente plusieurs fois : retirer les répétitions (la première reste) ou rien.
   * @param {BrokenPlaylist} playlist
   * @param {{ artist: string, title: string, repeated?: number }} entry
   */
  function repeatedRow(playlist, entry) {
    const key = keyOf(playlist.file, entry);
    const choice = state.choices.get(key) ?? { value: REPEATS, other: '' };
    const row = el('li', 'list-group-item');
    const head = el('div', 'fw-semibold text-break', songLabel(entry));
    head.append(
      ' ',
      el(
        'span',
        'badge text-bg-secondary fw-normal',
        t('bulk.playlists.repeated', { count: entry.repeated ?? 0 }),
      ),
    );
    const select = /** @type {HTMLSelectElement} */ (
      el('select', 'form-select form-select-sm w-auto mw-100 mt-1')
    );
    select.setAttribute('aria-label', t('bulk.playlists.choice', { song: songLabel(entry) }));
    select.disabled = state.phase === 'applying' || state.phase === 'simulating';
    for (const [value, label] of [
      [REPEATS, t('bulk.playlists.removeRepeats')],
      [KEEP, t('bulk.playlists.keep')],
    ]) {
      const option = /** @type {HTMLOptionElement} */ (el('option', '', label));
      option.value = value;
      option.selected = choice.value === value;
      select.append(option);
    }
    select.addEventListener('change', () => {
      state.choices.set(key, { value: select.value, other: '' });
      render();
    });
    row.append(head, select);
    return row;
  }

  /**
   * Playlists dont la copie lue par UltraStar Deluxe diffère : à recopier dans son dossier.
   * @returns {HTMLElement[]}
   */
  function usdxCopiesBlock() {
    if (state.usdxCopies.length === 0) return [];
    const block = el('section', 'mb-3');
    block.append(
      el('h4', 'h6 mb-1', t('bulk.playlists.usdxCopiesTitle', { count: state.usdxCopies.length })),
      el('p', 'small text-body-secondary mb-1', t('bulk.playlists.usdxCopiesHint')),
    );
    const items = el('ul', 'list-group');
    for (const copy of state.usdxCopies) {
      const item = el('li', 'list-group-item');
      item.append(
        el('span', 'text-break', copy.name),
        el(
          'span',
          `small ms-2 ${copy.status === 'newerInUsdx' ? 'text-warning' : 'text-body-secondary'}`,
          t(`bulk.playlists.usdxCopyStatus.${copy.status}`),
        ),
      );
      const stale = state.usdxStale.filter(
        (line) => line.file.toLowerCase() === copy.file.toLowerCase(),
      ).length;
      if (stale > 0) {
        item.append(
          el('div', 'small text-body-secondary', t('bulk.playlists.usdxStale', { count: stale })),
        );
      }
      items.append(item);
    }
    block.append(items);
    return [block];
  }

  /**
   * Lignes refusées par UltraStar Deluxe alors que la chanson existe : lien vers sa fiche.
   * @returns {HTMLElement[]}
   */
  function rejectedBlock() {
    if (state.usdxRejected.length === 0) return [];
    const block = el('section', 'mb-3');
    block.append(
      el('h4', 'h6 mb-1', t('bulk.playlists.rejectedTitle', { count: state.usdxRejected.length })),
      el(
        'p',
        'small text-body-secondary mb-1',
        t('bulk.playlists.rejectedHint', { date: formatLogDate(state.logStartedAt) }),
      ),
    );
    const items = el('ul', 'list-group');
    for (const line of state.usdxRejected) {
      const item = el('li', 'list-group-item d-flex flex-wrap align-items-center gap-2');
      item.append(el('span', 'flex-grow-1 text-break', `${line.name} — ${songLabel(line)}`));
      const open = /** @type {HTMLButtonElement} */ (
        el('button', 'btn btn-sm btn-outline-primary', t('usdxLog.openSong'))
      );
      open.type = 'button';
      open.addEventListener('click', () => {
        /** @type {any} */ (globalThis).bootstrap.Modal.getOrCreateInstance(modal).hide();
        onOpenSong(line.songId);
      });
      // Le problème peut aussi venir de la ligne de la playlist : l'éditer.
      const editLine = /** @type {HTMLButtonElement} */ (
        el('button', 'btn btn-sm btn-outline-secondary', t('playlistEditor.open'))
      );
      editLine.type = 'button';
      editLine.addEventListener('click', () => onEdit(line.file, { search: line.title }));
      item.append(open, editLine);
      items.append(item);
    }
    block.append(items);
    return [block];
  }

  /** Choix d'une playlist à éditer (toutes, même sans problème). */
  function editChooser() {
    const playlists = getPlaylists();
    if (playlists.length === 0) return [];
    const select = /** @type {HTMLSelectElement} */ (
      el('select', 'form-select form-select-sm w-auto mb-3')
    );
    select.setAttribute('aria-label', t('playlistEditor.choose'));
    const first = /** @type {HTMLOptionElement} */ (el('option', '', t('playlistEditor.choose')));
    first.value = '';
    select.append(first);
    for (const playlist of playlists) {
      const option = /** @type {HTMLOptionElement} */ (el('option', '', playlist.name));
      option.value = playlist.file;
      select.append(option);
    }
    select.addEventListener('change', () => {
      if (select.value) onEdit(select.value);
    });
    return [select];
  }

  function renderList() {
    list.replaceChildren(
      ...editChooser(),
      ...usdxCopiesBlock(),
      ...rejectedBlock(),
      ...state.playlists.map((playlist) => {
        const block = el('section', 'mb-3');
        const title = el('div', 'd-flex flex-wrap align-items-center gap-2 mb-1');
        const edit = /** @type {HTMLButtonElement} */ (
          el('button', 'btn btn-sm btn-outline-secondary', t('playlistEditor.open'))
        );
        edit.type = 'button';
        edit.addEventListener('click', () => onEdit(playlist.file, { problemsOnly: true }));
        title.append(
          el(
            'h4',
            'h6 mb-0',
            t('bulk.playlists.playlist', { name: playlist.name, count: playlist.missing.length }),
          ),
          edit,
        );
        block.append(title);
        const items = el('ul', 'list-group');
        items.append(...playlist.missing.map((entry) => entryRow(playlist, entry)));
        block.append(items);
        return block;
      }),
    );
  }

  function statusText() {
    switch (state.phase) {
      case 'simulating':
        return t('bulk.simulating');
      case 'ready': {
        if (!state.configured) return t('bulk.playlists.notConfigured');
        const all = state.playlists.flatMap((p) => p.missing);
        const repeated = all.filter((entry) => entry.repeated).length;
        const lines = all.length - repeated;
        const withLines = state.playlists.filter((p) => p.missing.some((e) => !e.repeated));
        const found =
          all.length === 0 && state.usdxRejected.length === 0 && state.usdxCopies.length === 0
            ? t('bulk.playlists.none')
            : lines === 0
              ? ''
              : t('bulk.playlists.found', { count: lines, playlists: withLines.length });
        const doubles = repeated > 0 ? t('bulk.playlists.repeatedFound', { count: repeated }) : '';
        return [state.message, found, doubles].filter(Boolean).join(' ');
      }
      case 'applying':
        return t('bulk.applying');
      case 'done': {
        const replaced = state.results.reduce((n, r) => n + (r.replaced ?? 0), 0);
        const removed = state.results.reduce((n, r) => n + (r.removed ?? 0), 0);
        return t('bulk.playlists.done', { replaced, removed });
      }
      case 'failed':
        return t(`errors.${state.errorCode}`);
      default:
        return '';
    }
  }

  function renderErrors() {
    errorList.replaceChildren(
      ...state.results
        .filter((r) => r.status === 'error')
        .map((r) =>
          el(
            'li',
            '',
            `${r.file} : ${
              r.code === 'PLAYLIST_CHANGED'
                ? t('bulk.changedSinceSimulation')
                : t(`errors.${r.code ?? 'INTERNAL_ERROR'}`)
            }`,
          ),
        ),
    );
    errorList.hidden = errorList.childElementCount === 0;
  }

  function render() {
    const busy = state.phase === 'simulating' || state.phase === 'applying';
    simulateButton.disabled = busy;
    simulateButton.classList.toggle('is-busy', state.phase === 'simulating');
    status.textContent = statusText();
    status.classList.toggle('text-danger', state.phase === 'failed');
    renderList();
    const count = plannedChanges().reduce((n, item) => n + item.changes.length, 0);
    applyButton.hidden = state.playlists.length === 0;
    applyButton.disabled = busy || count === 0;
    applyButton.textContent = t('bulk.playlists.apply', { count });
    renderErrors();
    renderAllSync();
  }

  /**
   * Simulation : lignes cassées et suggestions ; choix par défaut = meilleure suggestion sûre.
   * @param {boolean} [keepMessage]  Garder le message (après « Corriger la chanson »).
   */
  async function simulate(keepMessage = false) {
    Object.assign(state, {
      phase: 'simulating',
      results: [],
      errorCode: null,
      message: keepMessage ? state.message : null,
    });
    render();
    try {
      const { data } = await bulkRepairPlaylists({ dryRun: true });
      state.configured = data.configured ?? true;
      state.playlists = data.items ?? [];
      state.usdxRejected = data.usdxRejected ?? [];
      state.usdxStale = data.usdxStale ?? [];
      state.usdxCopies = data.usdxCopies?.items ?? [];
      state.logStartedAt = data.logStartedAt ?? null;
      state.choices = new Map();
      for (const playlist of state.playlists) {
        for (const entry of playlist.missing) {
          const best = entry.suggestions[0];
          // Écriture différente déjà présente avec la bonne écriture : retirer le doublon.
          // Ligne répétée : retirer les répétitions (la première reste).
          const value = entry.repeated
            ? REPEATS
            : entry.duplicate
              ? REMOVE
              : best && best.score >= AUTO_SCORE
                ? best.id
                : KEEP;
          state.choices.set(keyOf(playlist.file, entry), { value, other: '' });
        }
      }
      fillDatalist();
      state.phase = 'ready';
    } catch (error) {
      console.error(error);
      Object.assign(state, { phase: 'failed', errorCode: codeOf(error), playlists: [] });
    }
    render();
  }

  async function apply() {
    const items = plannedChanges();
    if (items.length === 0) return;
    Object.assign(state, { phase: 'applying', results: [], message: null });
    render();
    try {
      // Une requête par playlist (au plus 200 lignes chacune, la limite du serveur).
      for (const item of items) {
        const { data } = await bulkRepairPlaylists({
          items: [{ ...item, changes: item.changes.slice(0, 200) }],
        });
        state.results.push(...(data.results ?? []));
      }
      state.phase = 'done';
    } catch (error) {
      console.error(error);
      Object.assign(state, { phase: 'failed', errorCode: codeOf(error) });
    }
    const summary = state.phase === 'done' ? statusText() : null;
    if (state.results.some((r) => r.status === 'converted')) await onDone();
    // Liste à jour (lignes réparées disparues), avec le bilan.
    state.message = summary;
    const results = state.results;
    await simulate(true);
    state.results = results;
    renderErrors();
  }

  simulateButton.addEventListener('click', () => simulate());
  applyButton.addEventListener('click', apply);
  tab.addEventListener('shown.bs.tab', () => simulate());
  modal.addEventListener('shown.bs.modal', () => {
    if (tab.classList.contains('active')) simulate();
  });

  return {
    /** Ouvre la fenêtre des corrections en masse sur cet onglet. */
    open() {
      const bootstrap = /** @type {any} */ (globalThis).bootstrap;
      bootstrap.Tab.getOrCreateInstance(tab).show();
      bootstrap.Modal.getOrCreateInstance(modal).show();
    },
    /** Re-rendu des textes dynamiques (changement de langue). */
    refresh: () => render(),
  };
}
