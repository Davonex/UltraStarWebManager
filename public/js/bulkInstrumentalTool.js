// @ts-check
/**
 * Onglet « Instrumentaux » des corrections en masse (niveau admin : un fichier est effacé).
 *
 * Certaines chansons ont un `.txt` normal et une copie « instru » aux mêmes notes. La norme
 * 1.1.0 prévoit `#INSTRUMENTAL` dans le `.txt` unique : la simulation liste les paires (ligne
 * ajoutée, fichier effacé, syllabes et en-têtes qui diffèrent), puis les paires cochées sont
 * fusionnées par lots. Une paire dont les paroles diffèrent est décochée par défaut : elle
 * demande un regard. Le `.txt` instru est sauvegardé avant d'être effacé.
 *
 * @module bulkInstrumentalTool
 */
import { ApiError, bulkMergeInstrumental } from './api.js';
import { chunk } from './bulkCore.js';
import { t } from './i18n.js';

/** @typedef {import('./api.js').MergeCandidate} MergeCandidate */
/** @typedef {import('./api.js').MergeResult} MergeResult */

/** @param {unknown} error */
const codeOf = (error) => (error instanceof ApiError ? error.code : 'NETWORK_ERROR');

/**
 * @param {string | undefined} code
 * @param {Record<string, unknown>} [params]  Variables du message (caractère non encodable…).
 */
function resultMessage(code, params) {
  return code === 'SONG_CHANGED'
    ? t('bulk.changedSinceSimulation')
    : t(`errors.${code ?? 'INTERNAL_ERROR'}`, params);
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
 * Détail d'une paire : ligne ajoutée, fichier effacé, différences. Noms de fichiers et
 * paroles en textContent (ils viennent de la bibliothèque).
 * @param {MergeCandidate} item
 * @returns {HTMLElement}
 */
function changesCell(item) {
  const cell = el('td', 'small');
  if (item.blocked) {
    cell.append(
      el('div', 'text-danger', resultMessage(item.blocked)),
      el('div', 'text-body-secondary text-break', item.instruFile),
    );
    return cell;
  }
  const lines = el('div', 'font-monospace text-break');
  lines.append(
    item.addsHeader
      ? el('div', 'text-success', `+ #INSTRUMENTAL:${item.audio} → ${item.targetFile}`)
      : el(
          'div',
          'text-body-secondary',
          t('bulk.instrumental.alreadyThere', { file: item.targetFile ?? '' }),
        ),
    el('div', 'text-danger', `− ${item.instruFile} ${t('bulk.instrumental.deleted')}`),
  );
  cell.append(lines);
  if (item.lyricDiffs.length > 0) {
    cell.append(
      el(
        'div',
        'text-warning-emphasis mt-1',
        t('bulk.instrumental.lyricDiffs', { count: item.lyricDiffs.length }),
      ),
    );
    const list = el('ul', 'mb-0');
    for (const diff of item.lyricDiffs) {
      list.append(
        el(
          'li',
          '',
          t('bulk.instrumental.lyricDiff', {
            beat: diff.beat,
            normal: diff.normal.trim(),
            instru: diff.instru.trim(),
          }),
        ),
      );
    }
    cell.append(list);
  }
  if (item.headerDiffs.length > 0) {
    const headers = item.headerDiffs.map((d) => d.header).join(', ');
    cell.append(
      el('div', 'text-body-secondary mt-1', t('bulk.instrumental.headerDiffs', { headers })),
    );
  }
  return cell;
}

/**
 * @param {object} options
 * @param {HTMLElement} options.modal  Fenêtre #bulk-modal.
 * @param {() => Promise<void>} options.onDone  Après une fusion (recharger le catalogue).
 */
export function createBulkInstrumentalTool({ modal, onDone }) {
  const tool = /** @type {HTMLElement} */ (modal.querySelector('[data-bulk-tool="instrumental"]'));
  const tab = /** @type {HTMLButtonElement} */ (modal.querySelector('#bulk-tab-instrumental'));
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
   *   candidates: MergeCandidate[],
   *   selected: Set<string>,
   *   done: number,
   *   total: number,
   *   results: MergeResult[],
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

  /** Paires fusionnables (hors notes différentes, cible ambiguë…). */
  const mergeable = () => state.candidates.filter((item) => !item.blocked);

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
        checkbox.setAttribute('aria-label', item.folder);
        checkbox.addEventListener('change', () => {
          if (checkbox.checked) state.selected.add(item.id);
          else state.selected.delete(item.id);
          render(false);
        });
        checkCell.append(checkbox);
        tr.append(checkCell, el('td', 'text-break', item.folder), changesCell(item));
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
          const folder = byId.get(result.id)?.folder ?? result.id;
          return el('li', '', `${folder} : ${resultMessage(result.code, result.params)}`);
        }),
    );
    errorList.hidden = errorList.childElementCount === 0;
  }

  function statusText() {
    switch (state.phase) {
      case 'simulating':
        return t('bulk.instrumental.reading');
      case 'ready': {
        if (state.candidates.length === 0) return t('bulk.instrumental.none');
        const count = mergeable().length;
        const blocked = state.candidates.length - count;
        return [
          t('bulk.instrumental.found', { count }),
          blocked > 0 ? t('bulk.instrumental.blocked', { count: blocked }) : '',
        ]
          .filter(Boolean)
          .join(' ');
      }
      case 'applying':
        return t('bulk.progress', { done: state.done, total: state.total });
      case 'done': {
        const merged = state.results.filter((r) => r.status === 'merged').length;
        return t('bulk.instrumental.summary', { merged, errors: state.results.length - merged });
      }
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
    const total = mergeable().length;
    selectAll.checked = count > 0 && count === total;
    selectAll.indeterminate = count > 0 && count < total;
    selectAll.disabled = busy || total === 0;

    applyButton.hidden = total === 0 || state.phase === 'done';
    applyButton.disabled = busy || count === 0;
    applyButton.textContent = t('bulk.instrumental.apply', { count });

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
      const { data } = await bulkMergeInstrumental({ dryRun: true });
      state.candidates = data.items ?? [];
      // Paroles différentes : décochée, à vérifier avant de fusionner.
      state.selected = new Set(
        mergeable()
          .filter((item) => item.lyricDiffs.length === 0)
          .map((item) => item.id),
      );
      state.phase = 'ready';
    } catch (error) {
      console.error(error);
      Object.assign(state, { phase: 'failed', errorCode: codeOf(error), candidates: [] });
      state.selected.clear();
    }
    render();
  }

  async function apply() {
    const items = mergeable()
      .filter((item) => state.selected.has(item.id))
      .map((item) => ({
        id: item.id,
        expectedModifiedAt: item.modifiedAt,
        targetId: /** @type {string} */ (item.targetId),
        targetExpectedModifiedAt: /** @type {number} */ (item.targetModifiedAt),
      }));
    Object.assign(state, { phase: 'applying', done: 0, total: items.length, results: [] });
    render();
    try {
      for (const batch of chunk(items)) {
        const { data } = await bulkMergeInstrumental({ items: batch });
        state.results.push(...(data.results ?? []));
        state.done += batch.length;
        render(false);
      }
      state.phase = 'done';
    } catch (error) {
      console.error(error);
      Object.assign(state, { phase: 'failed', errorCode: codeOf(error) });
    }
    const merged = new Set(
      state.results.filter((result) => result.status === 'merged').map((result) => result.id),
    );
    state.candidates = state.candidates.filter((item) => !merged.has(item.id));
    state.selected = new Set([...state.selected].filter((id) => !merged.has(id)));
    render();
    if (merged.size > 0) await onDone();
  }

  simulateButton.addEventListener('click', simulate);
  applyButton.addEventListener('click', apply);
  selectAll.addEventListener('change', () => {
    state.selected = selectAll.checked ? new Set(mergeable().map((item) => item.id)) : new Set();
    render();
  });
  // Simulation à l'affichage de l'onglet (fenêtre rouverte sur cet onglet comprise).
  tab.addEventListener('shown.bs.tab', simulate);
  modal.addEventListener('shown.bs.modal', () => {
    if (tab.classList.contains('active')) simulate();
  });

  return {
    /**
     * Affiche ou masque l'onglet (niveau admin). Masqué alors qu'il est actif : retour au
     * premier onglet.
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
