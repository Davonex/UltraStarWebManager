// @ts-check
/**
 * Onglet « Format 1.1.0 » des corrections en masse (niveau écriture).
 *
 * L'onglet n'apparaît que si des chansons portent l'avertissement « format antérieur à 1.1 »,
 * c'est-à-dire si ce type est détecté dans les préférences (désactivé par défaut).
 * Déroulé habituel : simulation (diff des en-têtes par fichier, rien n'est écrit), choix,
 * application par lots, bilan. La simulation relit chaque fichier : elle n'est lancée qu'à
 * l'ouverture de l'onglet ou sur demande.
 *
 * @module bulkFormatTool
 */
import { ApiError, bulkMigrateFormat } from './api.js';
import { chunk, summarizeResults } from './bulkCore.js';
import { t } from './i18n.js';

/** @typedef {import('./api.js').FormatCandidate} FormatCandidate */
/** @typedef {import('./api.js').BulkResult} BulkResult */

/** @param {unknown} error */
const codeOf = (error) => (error instanceof ApiError ? error.code : 'NETWORK_ERROR');

/** @param {string | undefined} code */
function resultMessage(code) {
  return code === 'SONG_CHANGED'
    ? t('bulk.changedSinceSimulation')
    : t(`errors.${code ?? 'INTERNAL_ERROR'}`);
}

/**
 * @param {object} options
 * @param {HTMLElement} options.modal  Fenêtre #bulk-modal.
 * @param {() => Promise<void>} options.onDone  Après une conversion (recharger le catalogue).
 */
export function createBulkFormatTool({ modal, onDone }) {
  const tool = /** @type {HTMLElement} */ (modal.querySelector('[data-bulk-tool="format"]'));
  const tab = /** @type {HTMLButtonElement} */ (modal.querySelector('#bulk-tab-format'));
  /** @param {string} name */
  const part = (name) => /** @type {any} */ (tool.querySelector(`[data-part="${name}"]`));

  /** @type {HTMLButtonElement} */ const simulateButton = part('simulate');
  /** @type {HTMLButtonElement} */ const applyButton = part('apply');
  /** @type {HTMLElement} */ const status = part('status');
  /** @type {HTMLElement} */ const list = part('list');
  /** @type {HTMLInputElement} */ const selectAll = part('select-all');
  /** @type {HTMLTableSectionElement} */ const rows = part('rows');
  /** @type {HTMLProgressElement} */ const progress = part('progress');
  /** @type {HTMLUListElement} */ const errorList = part('errors');

  /**
   * @type {{
   *   phase: 'idle' | 'simulating' | 'ready' | 'applying' | 'done' | 'failed',
   *   candidates: FormatCandidate[],
   *   selected: Set<string>,
   *   done: number,
   *   total: number,
   *   results: BulkResult[],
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
    errorCode: null,
  };

  /** Fichiers convertibles (hors mode relatif, fichier modifié…). */
  const convertible = () => state.candidates.filter((item) => !item.blocked);

  /** @param {FormatCandidate} item */
  const label = (item) => [item.artist, item.title].filter(Boolean).join(' – ') || item.file;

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
   * Diff d'un fichier : lignes retirées (rouge), ajoutées (vert), et encodage.
   * @param {FormatCandidate} item
   * @returns {HTMLElement}
   */
  function diffCell(item) {
    const cell = el('td', 'small');
    if (item.blocked) {
      cell.append(el('span', 'text-danger', resultMessage(item.blocked)));
      return cell;
    }
    const details = /** @type {HTMLDetailsElement} */ (el('details'));
    const extra = item.from === 'utf-8' ? 0 : 1;
    details.append(
      el('summary', '', t('bulk.format.changeCount', { count: item.changes.length + extra })),
    );
    const pre = el('div', 'font-monospace text-break');
    for (const { before, after } of item.changes) {
      if (before !== null) pre.append(el('div', 'text-danger', `− ${before}`));
      if (after !== null) pre.append(el('div', 'text-success', `+ ${after}`));
    }
    if (extra) pre.append(el('div', 'text-info', t('bulk.format.encoding', { from: item.from })));
    details.append(pre);
    cell.append(details);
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
        songCell.append(
          el('div', '', label(item)),
          el('div', 'small text-body-secondary text-break', item.file),
        );
        const versionCell = el('td');
        versionCell.append(
          el('span', 'badge text-bg-warning', item.version ?? t('details.formatLegacyShort')),
        );
        tr.append(checkCell, songCell, versionCell, diffCell(item));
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
        return t('bulk.format.reading');
      case 'ready': {
        const count = convertible().length;
        const blocked = state.candidates.length - count;
        if (state.candidates.length === 0) return t('bulk.format.none');
        return [
          t('bulk.format.found', { count }),
          blocked > 0 ? t('bulk.format.blocked', { count: blocked }) : '',
        ]
          .filter(Boolean)
          .join(' ');
      }
      case 'applying':
        return t('bulk.progress', { done: state.done, total: state.total });
      case 'done':
        return t('bulk.summary', summarizeResults(state.results));
      case 'failed':
        return t(`errors.${state.errorCode}`);
      default:
        return '';
    }
  }

  /** @param {boolean} [withRows] */
  function render(withRows = true) {
    const busy = state.phase === 'simulating' || state.phase === 'applying';
    simulateButton.disabled = busy;
    simulateButton.classList.toggle('is-busy', state.phase === 'simulating');
    status.textContent = statusText();
    status.classList.toggle('text-danger', state.phase === 'failed');

    list.hidden = state.candidates.length === 0;
    if (withRows) renderRows();
    const count = state.selected.size;
    const total = convertible().length;
    selectAll.checked = count > 0 && count === total;
    selectAll.indeterminate = count > 0 && count < total;
    selectAll.disabled = busy || total === 0;

    applyButton.hidden = total === 0 || state.phase === 'done';
    applyButton.disabled = busy || count === 0;
    applyButton.textContent = t('bulk.format.apply', { count });

    progress.hidden = state.phase !== 'applying';
    progress.max = Math.max(state.total, 1);
    progress.value = state.done;
    renderErrors();
  }

  async function simulate() {
    if (state.phase === 'simulating' || state.phase === 'applying') return;
    Object.assign(state, { phase: 'simulating', results: [], errorCode: null });
    render();
    try {
      const { data } = await bulkMigrateFormat({ dryRun: true });
      state.candidates = data.items ?? [];
      state.selected = new Set(convertible().map((item) => item.id));
      state.phase = 'ready';
    } catch (error) {
      console.error(error);
      Object.assign(state, { phase: 'failed', errorCode: codeOf(error), candidates: [] });
      state.selected.clear();
    }
    render();
  }

  async function apply() {
    const items = convertible()
      .filter((item) => state.selected.has(item.id))
      .map((item) => ({ id: item.id, expectedModifiedAt: item.modifiedAt }));
    Object.assign(state, { phase: 'applying', done: 0, total: items.length, results: [] });
    render();
    try {
      for (const batch of chunk(items)) {
        const { data } = await bulkMigrateFormat({ items: batch });
        state.results.push(...(data.results ?? []));
        state.done += batch.length;
        render(false);
      }
      state.phase = 'done';
    } catch (error) {
      console.error(error);
      Object.assign(state, { phase: 'failed', errorCode: codeOf(error) });
    }
    const converted = new Set(
      state.results.filter((result) => result.status !== 'error').map((result) => result.id),
    );
    state.candidates = state.candidates.filter((item) => !converted.has(item.id));
    state.selected = new Set([...state.selected].filter((id) => !converted.has(id)));
    render();
    if (converted.size > 0) await onDone();
  }

  simulateButton.addEventListener('click', simulate);
  applyButton.addEventListener('click', apply);
  selectAll.addEventListener('change', () => {
    state.selected = selectAll.checked ? new Set(convertible().map((item) => item.id)) : new Set();
    render();
  });
  // Simulation à l'affichage de l'onglet (fenêtre rouverte sur cet onglet comprise).
  tab.addEventListener('shown.bs.tab', simulate);
  modal.addEventListener('shown.bs.modal', () => {
    if (tab.classList.contains('active')) simulate();
  });

  return {
    /**
     * Affiche ou masque l'onglet. Masqué alors qu'il est actif : retour au premier onglet.
     * @param {boolean} visible
     */
    setVisible(visible) {
      if (tab.hidden === !visible) return;
      tab.hidden = !visible;
      if (!visible && tab.classList.contains('active')) {
        const first = /** @type {HTMLElement | null} */ (modal.querySelector('#bulk-tab-utf8'));
        /** @type {any} */ (globalThis).bootstrap.Tab.getOrCreateInstance(first).show();
      }
    },

    /** Re-rendu des textes dynamiques (changement de langue). */
    refresh: () => render(),
  };
}
