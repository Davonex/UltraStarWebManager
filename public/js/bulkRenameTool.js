// @ts-check
/**
 * Onglet « Renommage » des corrections en masse (niveau écriture) : dossiers et fichiers des
 * chansons signalées « nommage » renommés selon les normes des préférences, comme le
 * bouton « Renommer » de la fiche, mais pour toute la liste.
 *
 * Déroulé habituel : simulation (ancien → nouveau nom pour chaque dossier et fichier, rien
 * n'est écrit), choix, application par lots, bilan. Chaque renommage a son journal :
 * « Annuler ce renommage » défait tout le lot, chanson par chanson (refusé pour une chanson
 * modifiée depuis). Les chansons bloquées (nom invalide, même nom cible qu'une autre
 * chanson, souvent un doublon) se renomment à la main depuis leur fiche.
 *
 * @module bulkRenameTool
 */
import { ApiError, bulkRename, undoRename } from './api.js';
import { chunk, summarizeResults } from './bulkCore.js';
import { t } from './i18n.js';

/** @typedef {import('./api.js').RenameCandidate} RenameCandidate */

/** Renommages par requête (chacun renomme un dossier entier). */
const BATCH_SIZE = 20;

/** @param {unknown} error */
const codeOf = (error) => (error instanceof ApiError ? error.code : 'NETWORK_ERROR');

/** @param {string | undefined} code */
function resultMessage(code) {
  return code === 'FOLDER_CHANGED'
    ? t('bulk.changedSinceSimulation')
    : t(`errors.${code ?? 'INTERNAL_ERROR'}`);
}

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
 * @param {HTMLElement} options.modal  Fenêtre #bulk-modal.
 * @param {() => Promise<void>} options.onDone  Après un renommage (recharger le catalogue).
 */
export function createBulkRenameTool({ modal, onDone }) {
  const tool = /** @type {HTMLElement} */ (modal.querySelector('[data-bulk-tool="rename"]'));
  const tab = /** @type {HTMLButtonElement} */ (modal.querySelector('#bulk-tab-rename'));
  /** @param {string} name */
  const part = (name) => /** @type {any} */ (tool.querySelector(`[data-part="${name}"]`));

  /** @type {HTMLButtonElement} */ const simulateButton = part('simulate');
  /** @type {HTMLButtonElement} */ const applyButton = part('apply');
  /** @type {HTMLButtonElement} */ const undoButton = part('undo');
  /** @type {HTMLElement} */ const status = part('status');
  /** @type {HTMLElement} */ const list = part('list');
  /** @type {HTMLInputElement} */ const selectAll = part('select-all');
  /** @type {HTMLTableSectionElement} */ const rows = part('rows');
  /** @type {HTMLProgressElement} */ const progress = part('progress');
  /** @type {HTMLUListElement} */ const errorList = part('errors');

  /**
   * @type {{
   *   phase: 'idle' | 'simulating' | 'ready' | 'applying' | 'done' | 'undoing' | 'undone' | 'failed',
   *   candidates: RenameCandidate[],
   *   selected: Set<string>,
   *   done: number,
   *   total: number,
   *   results: { id: string, status: string, code?: string, journal?: string | null }[],
   *   journals: string[],
   *   undoErrors: number,
   *   errorCode: string | null,
   * }}
   */
  const state = {
    phase: 'idle',
    candidates: [],
    selected: new Set(),
    done: 0,
    total: 0,
    results: [],
    journals: [],
    undoErrors: 0,
    errorCode: null,
  };

  const renamable = () => state.candidates.filter((item) => !item.blocked);

  /** @param {RenameCandidate} item */
  const label = (item) => [item.artist, item.title].filter(Boolean).join(' – ') || item.songFolder;

  /**
   * Changements d'une chanson : dossier (visible), fichiers et en-têtes (dépliables).
   * @param {RenameCandidate} item
   */
  function changesCell(item) {
    const cell = el('td', 'small');
    if (item.blocked) {
      cell.append(el('div', 'text-danger', resultMessage(item.blocked)));
    }
    if (item.folder && item.folder.from !== item.folder.to) {
      const folder = el('div', 'text-break');
      folder.append(
        el('span', 'text-body-secondary', `${item.folder.from} → `),
        el('span', item.folder.error ? 'text-danger' : 'text-success', item.folder.to),
      );
      cell.append(folder);
    }
    const files = item.files ?? [];
    if (files.length > 0 || item.txtChanges) {
      const details = /** @type {HTMLDetailsElement} */ (el('details'));
      details.append(
        el(
          'summary',
          'text-body-secondary',
          t('bulk.rename.fileCount', { count: files.length, headers: item.txtChanges ?? 0 }),
        ),
      );
      const listing = el('div', 'font-monospace text-break');
      for (const file of files) {
        const line = el('div');
        line.append(
          el('span', 'text-body-secondary', `${file.from} → `),
          el('span', file.error ? 'text-danger' : 'text-success', file.to),
        );
        listing.append(line);
      }
      details.append(listing);
      cell.append(details);
    }
    return cell;
  }

  function renderRows() {
    rows.replaceChildren(
      ...state.candidates.map((item) => {
        const tr = document.createElement('tr');
        const checkCell = el('td');
        const checkbox = document.createElement('input');
        checkbox.type = 'checkbox';
        checkbox.className = 'form-check-input';
        checkbox.checked = state.selected.has(item.id);
        checkbox.disabled = state.phase === 'applying' || Boolean(item.blocked);
        checkbox.setAttribute('aria-label', label(item));
        checkbox.addEventListener('change', () => {
          if (checkbox.checked) state.selected.add(item.id);
          else state.selected.delete(item.id);
          render(false);
        });
        checkCell.append(checkbox);
        const songCell = el('td');
        songCell.append(el('div', '', label(item)));
        tr.append(checkCell, songCell, changesCell(item));
        return tr;
      }),
    );
  }

  function renderErrors() {
    const byId = new Map(state.candidates.map((item) => [item.id, item]));
    errorList.replaceChildren(
      ...state.results
        .filter((result) => result.status === 'error')
        .map((result) => {
          const item = byId.get(result.id);
          return el('li', '', `${item ? label(item) : result.id} : ${resultMessage(result.code)}`);
        }),
    );
    errorList.hidden = errorList.childElementCount === 0;
  }

  function statusText() {
    switch (state.phase) {
      case 'simulating':
        return t('bulk.rename.reading');
      case 'ready': {
        const count = renamable().length;
        const blocked = state.candidates.length - count;
        if (state.candidates.length === 0) return t('bulk.rename.none');
        return [
          t('bulk.rename.found', { count }),
          blocked > 0 ? t('bulk.rename.blocked', { count: blocked }) : '',
        ]
          .filter(Boolean)
          .join(' ');
      }
      case 'applying':
      case 'undoing':
        return t('bulk.progress', { done: state.done, total: state.total });
      case 'done':
        return t('bulk.rename.summary', summarizeResults(state.results));
      case 'undone':
        return state.undoErrors > 0
          ? t('bulk.rename.undonePartly', { count: state.undoErrors })
          : t('bulk.rename.undone');
      case 'failed':
        return t(`errors.${state.errorCode}`);
      default:
        return '';
    }
  }

  /** @param {boolean} [withRows] */
  function render(withRows = true) {
    const busy = ['simulating', 'applying', 'undoing'].includes(state.phase);
    simulateButton.disabled = busy;
    simulateButton.classList.toggle('is-busy', state.phase === 'simulating');
    status.textContent = statusText();
    status.classList.toggle('text-danger', state.phase === 'failed');

    list.hidden = state.candidates.length === 0;
    if (withRows) renderRows();
    const count = state.selected.size;
    const total = renamable().length;
    selectAll.checked = count > 0 && count === total;
    selectAll.indeterminate = count > 0 && count < total;
    selectAll.disabled = busy || total === 0;

    applyButton.hidden = total === 0;
    applyButton.disabled = busy || count === 0;
    applyButton.textContent = t('bulk.rename.apply', { count });

    // Annulation possible tant que le lot vient d'être appliqué.
    undoButton.hidden = state.journals.length === 0;
    undoButton.disabled = busy;
    undoButton.textContent = t('bulk.rename.undo', { count: state.journals.length });

    progress.hidden = state.phase !== 'applying' && state.phase !== 'undoing';
    progress.max = Math.max(state.total, 1);
    progress.value = state.done;
    renderErrors();
  }

  async function simulate() {
    if (['simulating', 'applying', 'undoing'].includes(state.phase)) return;
    Object.assign(state, { phase: 'simulating', results: [], errorCode: null });
    render();
    try {
      const { data } = await bulkRename({ dryRun: true });
      state.candidates = data.items ?? [];
      state.selected = new Set(renamable().map((item) => item.id));
      state.phase = 'ready';
    } catch (error) {
      console.error(error);
      Object.assign(state, { phase: 'failed', errorCode: codeOf(error), candidates: [] });
      state.selected.clear();
    }
    render();
  }

  async function apply() {
    const items = renamable()
      .filter((item) => state.selected.has(item.id) && item.expected)
      .map((item) => ({
        id: item.id,
        expected: /** @type {NonNullable<RenameCandidate['expected']>} */ (item.expected),
      }));
    Object.assign(state, {
      phase: 'applying',
      done: 0,
      total: items.length,
      results: [],
      journals: [],
    });
    render();
    try {
      for (const batch of chunk(items, BATCH_SIZE)) {
        const { data } = await bulkRename({ items: batch });
        for (const result of data.results ?? []) {
          state.results.push(result);
          if (result.journal) state.journals.push(result.journal);
        }
        state.done += batch.length;
        render(false);
      }
      state.phase = 'done';
    } catch (error) {
      console.error(error);
      Object.assign(state, { phase: 'failed', errorCode: codeOf(error) });
    }
    const renamed = new Set(
      state.results.filter((result) => result.status !== 'error').map((result) => result.id),
    );
    state.candidates = state.candidates.filter((item) => !renamed.has(item.id));
    state.selected = new Set([...state.selected].filter((id) => !renamed.has(id)));
    render();
    if (renamed.size > 0) await onDone();
  }

  /** Défait le dernier lot, du dernier renommage au premier. */
  async function undoAll() {
    const journals = [...state.journals].reverse();
    Object.assign(state, {
      phase: 'undoing',
      done: 0,
      total: journals.length,
      results: [],
      undoErrors: 0,
    });
    render();
    for (const journal of journals) {
      try {
        await undoRename(journal);
      } catch (error) {
        console.error(error);
        state.undoErrors += 1;
      }
      state.done += 1;
      render(false);
    }
    state.journals = [];
    state.phase = 'undone';
    await onDone();
    render();
  }

  simulateButton.addEventListener('click', simulate);
  applyButton.addEventListener('click', apply);
  undoButton.addEventListener('click', undoAll);
  selectAll.addEventListener('change', () => {
    state.selected = selectAll.checked ? new Set(renamable().map((item) => item.id)) : new Set();
    render();
  });
  // Simulation à l'affichage de l'onglet (sauf juste après un lot : garder le bilan et
  // le bouton d'annulation).
  tab.addEventListener('shown.bs.tab', () => {
    if (state.journals.length === 0) simulate();
  });
  modal.addEventListener('shown.bs.modal', () => {
    if (tab.classList.contains('active') && state.journals.length === 0) simulate();
  });

  return {
    /** Re-rendu des textes dynamiques (changement de langue). */
    refresh: () => render(),
  };
}
