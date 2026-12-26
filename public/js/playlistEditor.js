// @ts-check
/**
 * Éditeur de playlist (niveau écriture) : toutes les lignes d'un .upl, dans l'ordre, avec leur
 * état comme UltraStar Deluxe les verra :
 * - ✓ trouvée ;
 * - « écriture différente » : la chanson existe, mais accents ou espaces diffèrent
 *   (« La Boheme » pour « La Bohème ») : UltraStar ne la trouve pas ; « Corriger » reprend
 *   l'écriture de la chanson ;
 * - « introuvable » : aucune chanson.
 * Chaque ligne se modifie (« Artiste : Titre », avec la liste des chansons), se déplace ou se
 * retire ; on peut en ajouter et renommer la playlist. « Enregistrer » montre d'abord le bilan
 * (ajouts, retraits, ordre, nom), puis réécrit le fichier (sauvegarde datée avant).
 *
 * Bootstrap n'empile pas les fenêtres : celle qui a ouvert l'éditeur est rouverte à la fermeture.
 *
 * @module playlistEditor
 */
import { ApiError, getPlaylistEntries, savePlaylistEntries } from './api.js';
import { t } from './i18n.js';
import { normalizeText } from './songFilters.js';

/** @typedef {import('./api.js').Song} Song */
/** @typedef {import('./api.js').PlaylistEditorEntry} PlaylistEditorEntry */

const ICONS = '/img/vendor/bootstrap-icons/icons.svg';
/** Lignes affichées à la fois (une playlist peut contenir toute la bibliothèque). */
const PAGE = 200;
const SEPARATOR = ' : ';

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

/** @param {string} name */
function icon(name) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('class', 'bi');
  svg.setAttribute('aria-hidden', 'true');
  const use = document.createElementNS('http://www.w3.org/2000/svg', 'use');
  use.setAttribute('href', `${ICONS}#${name}`);
  svg.append(use);
  return svg;
}

/** Clé souple (outil) : casse, accents et espaces ignorés. @param {string} text */
const looseKey = (text) =>
  text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
/** Clé exacte (UltraStar Deluxe) : casse ignorée seulement. @param {string} text */
const exactKey = (text) => text.trim().normalize('NFC').toLowerCase();

/** @param {{ artist: string | null, title: string | null }} e */
const label = (e) => `${e.artist ?? ''}${SEPARATOR}${e.title ?? ''}`;

/**
 * « Artiste : Titre » → ligne, ou null si le texte n'est pas une ligne valide.
 * @param {string} text
 * @returns {{ artist: string, title: string } | null}
 */
function parseLine(text) {
  const index = text.indexOf(SEPARATOR);
  if (index === -1) return null;
  const artist = text.slice(0, index).trim();
  const title = text.slice(index + SEPARATOR.length).trim();
  if (!artist || !title || artist.startsWith('#')) return null;
  return { artist, title };
}

/**
 * @param {object} options
 * @param {HTMLElement} options.modal  Fenêtre #playlist-editor-modal.
 * @param {() => Song[]} options.getSongs
 * @param {(saved: boolean) => void} options.onClosed  À la fermeture (saved : fichier écrit).
 */
export function createPlaylistEditor({ modal, getSongs, onClosed }) {
  /** @param {string} name */
  const part = (name) => /** @type {any} */ (modal.querySelector(`[data-part="${name}"]`));
  /** @type {HTMLInputElement} */ const nameInput = part('name');
  /** @type {HTMLSelectElement} */ const filterSelect = part('filter');
  /** @type {HTMLInputElement} */ const searchInput = part('search');
  /** @type {HTMLElement} */ const summary = part('summary');
  /** @type {HTMLElement} */ const list = part('list');
  /** @type {HTMLButtonElement} */ const moreButton = part('more');
  /** @type {HTMLInputElement} */ const addInput = part('add');
  /** @type {HTMLButtonElement} */ const addButton = part('add-button');
  /** @type {HTMLElement} */ const status = part('status');
  /** @type {HTMLButtonElement} */ const saveButton = part('save');
  /** @type {HTMLButtonElement} */ const confirmButton = part('confirm');
  /** @type {HTMLButtonElement} */ const fixAllButton = part('fix-all');
  const datalist = /** @type {HTMLDataListElement} */ (
    modal.querySelector('#playlist-editor-songs')
  );
  const bootstrapModal = /** @type {any} */ (globalThis).bootstrap.Modal.getOrCreateInstance(modal);

  /**
   * @type {{
   *   file: string, name: string, modifiedAt: number,
   *   entries: (PlaylistEditorEntry & { key: number })[],
   *   shown: number, saved: boolean, busy: boolean,
   *   pending: { added: number, removed: number, moved: boolean, renamed: boolean } | null,
   *   message: { kind: 'success' | 'danger' | 'info', text: string } | null,
   * }}
   */
  const state = {
    file: '',
    name: '',
    modifiedAt: 0,
    entries: [],
    shown: PAGE,
    saved: false,
    busy: false,
    pending: null,
    message: null,
  };
  let nextKey = 0;
  /** Chansons par clé souple et écritures exactes, pour l'état d'une ligne modifiée. */
  let byLoose = new Map();
  let exact = new Set();

  function indexSongs() {
    byLoose = new Map();
    exact = new Set();
    for (const song of getSongs()) {
      if (!song.artist || !song.title) continue;
      byLoose.set(`${looseKey(song.artist)}\u0000${looseKey(song.title)}`, song);
      exact.add(`${exactKey(song.artist)}\u0000${exactKey(song.title)}`);
    }
    datalist.replaceChildren(
      ...[...byLoose.values()].map((song) => {
        const option = document.createElement('option');
        option.value = label(song);
        return option;
      }),
    );
  }

  /**
   * État d'une ligne (même règle que le serveur).
   * @param {{ artist: string, title: string }} line
   * @returns {Omit<PlaylistEditorEntry, 'artist' | 'title'>}
   */
  function statusOf(line) {
    const song = byLoose.get(`${looseKey(line.artist)}\u0000${looseKey(line.title)}`);
    if (!song) return { status: 'missing', songId: null, expected: null };
    const ok = exact.has(`${exactKey(line.artist)}\u0000${exactKey(line.title)}`);
    return {
      status: ok ? 'ok' : 'spelling',
      songId: song.id,
      expected: ok ? null : { artist: song.artist ?? '', title: song.title ?? '' },
    };
  }

  /** @param {{ artist: string, title: string }} line */
  const makeEntry = (line) => ({ ...line, ...statusOf(line), key: nextKey++ });

  /**
   * Corrige l'écriture d'une ligne : elle prend celle de la chanson, ou est retirée si une
   * autre ligne a déjà cette écriture (pas de doublon).
   * @param {number} index
   */
  function fixLine(index) {
    const entry = state.entries[index];
    if (!entry?.expected) return;
    /** @param {{ artist: string, title: string }} e */
    const keyOf = (e) => `${exactKey(e.artist)}\u0000${exactKey(e.title)}`;
    const wanted = keyOf(entry.expected);
    if (state.entries.some((other, i) => i !== index && keyOf(other) === wanted)) {
      state.entries.splice(index, 1);
      return;
    }
    state.entries[index] = { ...makeEntry(entry.expected), key: entry.key };
  }

  /** Une modification annule le bilan affiché (il faut le refaire). */
  function changed() {
    state.pending = null;
    state.message = null;
    render();
  }

  /** Lignes visibles selon le filtre et la recherche, avec leur position réelle. */
  function visible() {
    const query = normalizeText(searchInput.value);
    const onlyProblems = filterSelect.value === 'problems';
    return state.entries
      .map((entry, index) => ({ entry, index }))
      .filter(
        ({ entry }) =>
          (!onlyProblems || entry.status !== 'ok') &&
          (!query || normalizeText(label(entry)).includes(query)),
      );
  }

  /**
   * @param {PlaylistEditorEntry & { key: number }} entry
   * @param {number} index
   */
  function row(entry, index) {
    const li = el('li', 'list-group-item d-flex flex-wrap align-items-center gap-2 py-1');
    li.append(el('span', 'text-body-secondary small playlist-editor-index', String(index + 1)));
    const badge =
      entry.status === 'ok'
        ? el('span', 'badge text-bg-success', '✓')
        : el(
            'span',
            `badge ${entry.status === 'spelling' ? 'text-bg-warning' : 'text-bg-danger'}`,
            t(`playlistEditor.status.${entry.status}`),
          );
    badge.title = t(`playlistEditor.statusHint.${entry.status}`);
    li.append(badge);

    const input = /** @type {HTMLInputElement} */ (
      el('input', 'form-control form-control-sm flex-grow-1 w-auto')
    );
    input.value = label(entry);
    input.setAttribute('list', 'playlist-editor-songs');
    input.setAttribute('aria-label', t('playlistEditor.line', { index: index + 1 }));
    input.disabled = state.busy;
    input.addEventListener('change', () => {
      const parsed = parseLine(input.value);
      if (!parsed) {
        input.classList.add('is-invalid');
        input.title = t('playlistEditor.invalidLine');
        return;
      }
      state.entries[index] = { ...makeEntry(parsed), key: entry.key };
      changed();
    });
    li.append(input);

    if (entry.status === 'spelling' && entry.expected) {
      const fix = /** @type {HTMLButtonElement} */ (el('button', 'btn btn-sm btn-outline-warning'));
      fix.type = 'button';
      fix.disabled = state.busy;
      fix.textContent = t('playlistEditor.fix');
      fix.title = t('playlistEditor.fixHint', { song: label(entry.expected) });
      fix.addEventListener('click', () => {
        fixLine(index);
        changed();
      });
      li.append(fix);
    }
    /** @param {string} name @param {string} title @param {() => void} action @param {boolean} [disabled] */
    const tool = (name, title, action, disabled = false) => {
      const button = /** @type {HTMLButtonElement} */ (
        el('button', 'btn btn-sm btn-outline-secondary')
      );
      button.type = 'button';
      button.title = title;
      button.setAttribute('aria-label', title);
      button.disabled = state.busy || disabled;
      button.append(icon(name));
      button.addEventListener('click', action);
      return button;
    };
    /** @param {number} delta */
    const move = (delta) => {
      const [item] = state.entries.splice(index, 1);
      state.entries.splice(index + delta, 0, item);
      changed();
    };
    li.append(
      tool('arrow-up', t('playlistEditor.up'), () => move(-1), index === 0),
      tool(
        'arrow-down',
        t('playlistEditor.down'),
        () => move(1),
        index === state.entries.length - 1,
      ),
      tool('x-lg', t('playlistEditor.remove'), () => {
        state.entries.splice(index, 1);
        changed();
      }),
    );
    return li;
  }

  function render() {
    nameInput.disabled = state.busy;
    const rows = visible();
    list.replaceChildren(
      ...rows.slice(0, state.shown).map(({ entry, index }) => row(entry, index)),
    );
    moreButton.hidden = rows.length <= state.shown;
    moreButton.textContent = t('playlistEditor.more', { count: rows.length - state.shown });

    const problems = state.entries.filter((e) => e.status !== 'ok');
    const spelling = problems.filter((e) => e.status === 'spelling').length;
    summary.textContent = t('playlistEditor.summary', {
      lines: state.entries.length,
      spelling,
      missing: problems.length - spelling,
    });
    fixAllButton.hidden = spelling === 0;
    fixAllButton.disabled = state.busy;
    fixAllButton.textContent = t('playlistEditor.fixAll', { count: spelling });

    saveButton.disabled = state.busy;
    confirmButton.hidden = state.pending === null;
    confirmButton.disabled = state.busy;
    addButton.disabled = state.busy;

    const p = state.pending;
    const text = p
      ? p.added || p.removed || p.moved || p.renamed
        ? t('playlistEditor.pending', {
            added: p.added,
            removed: p.removed,
            extra: [
              p.moved ? t('playlistEditor.moved') : '',
              p.renamed ? t('playlistEditor.renamed') : '',
            ]
              .filter(Boolean)
              .map((part) => `, ${part}`)
              .join(''),
          })
        : t('playlistEditor.nothing')
      : (state.message?.text ?? '');
    status.textContent = text;
    status.className = `small mb-0 me-auto ${
      state.message?.kind === 'danger'
        ? 'text-danger'
        : state.message?.kind === 'success'
          ? 'text-success'
          : ''
    }`;
  }

  const body = () => ({
    expectedModifiedAt: state.modifiedAt,
    name: nameInput.value,
    entries: state.entries.map(({ artist, title }) => ({ artist, title })),
  });

  /** 1. Bilan (rien n'est écrit). */
  async function check() {
    if (!nameInput.value.trim()) {
      state.message = { kind: 'danger', text: t('playlistEditor.noName') };
      render();
      return;
    }
    state.busy = true;
    render();
    try {
      const { data } = await savePlaylistEntries(state.file, { ...body(), dryRun: true });
      state.pending = data;
      state.message = null;
    } catch (error) {
      state.message = { kind: 'danger', text: t(`errors.${codeOf(error)}`) };
    } finally {
      state.busy = false;
    }
    render();
  }

  /** 2. Écriture (sauvegarde datée côté serveur), puis relecture. */
  async function save() {
    state.busy = true;
    render();
    try {
      const { data } = await savePlaylistEntries(state.file, body());
      state.saved = state.saved || data.backup !== null;
      await load(state.file);
      state.message = {
        kind: 'success',
        text: data.backup
          ? t('playlistEditor.saved', { backup: data.backup })
          : t('playlistEditor.nothing'),
      };
    } catch (error) {
      state.message = { kind: 'danger', text: t(`errors.${codeOf(error)}`) };
      state.busy = false;
    }
    state.pending = null;
    render();
  }

  /** @param {string} file */
  async function load(file) {
    state.busy = true;
    render();
    const { data } = await getPlaylistEntries(file);
    Object.assign(state, {
      file,
      name: data.name,
      modifiedAt: data.modifiedAt,
      entries: data.entries.map((e) => ({ ...e, key: nextKey++ })),
      busy: false,
      pending: null,
    });
    nameInput.value = data.name;
  }

  nameInput.addEventListener('input', () => {
    state.pending = null;
    render();
  });
  filterSelect.addEventListener('change', () => {
    state.shown = PAGE;
    render();
  });
  searchInput.addEventListener('input', () => {
    state.shown = PAGE;
    render();
  });
  moreButton.addEventListener('click', () => {
    state.shown += PAGE;
    render();
  });
  addButton.addEventListener('click', () => {
    const parsed = parseLine(addInput.value);
    if (!parsed) {
      addInput.classList.add('is-invalid');
      return;
    }
    addInput.classList.remove('is-invalid');
    addInput.value = '';
    state.entries.push(makeEntry(parsed));
    filterSelect.value = 'all';
    searchInput.value = '';
    state.shown = Math.max(state.shown, state.entries.length);
    changed();
  });
  fixAllButton.addEventListener('click', () => {
    // De la fin vers le début : un retrait ne décale pas les lignes restant à traiter.
    for (let i = state.entries.length - 1; i >= 0; i--) {
      if (state.entries[i].status === 'spelling') fixLine(i);
    }
    changed();
  });
  saveButton.addEventListener('click', check);
  confirmButton.addEventListener('click', save);
  modal.addEventListener('hidden.bs.modal', () => onClosed(state.saved));

  return {
    /**
     * Ouvre l'éditeur sur une playlist.
     * @param {string} file  Nom du fichier .upl.
     * @param {{ problemsOnly?: boolean, search?: string }} [options]
     */
    async open(file, { problemsOnly = false, search = '' } = {}) {
      Object.assign(state, {
        saved: false,
        message: null,
        pending: null,
        shown: PAGE,
        entries: [],
      });
      filterSelect.value = problemsOnly ? 'problems' : 'all';
      searchInput.value = search;
      indexSongs();
      bootstrapModal.show();
      try {
        await load(file);
      } catch (error) {
        state.busy = false;
        state.message = { kind: 'danger', text: t(`errors.${codeOf(error)}`) };
      }
      render();
    },
    /** Retraduit la fenêtre ouverte. */
    refresh() {
      if (modal.classList.contains('show')) render();
    },
  };
}
