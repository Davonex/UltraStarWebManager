// @ts-check
/**
 * Fenêtre « Nettoyer les sauvegardes » (niveau admin) :
 * 1. évaluation du dossier de sauvegardes, par type ;
 * 2. règle (âge, dernières versions gardées, types), puis simulation : liste par chanson ;
 * 3. confirmation, puis effacement définitif par lots, et bilan.
 * Changer la règle annule la simulation : on n'efface que ce qui est affiché.
 *
 * Les noms de fichiers viennent de la bibliothèque : insérés avec textContent, jamais innerHTML.
 *
 * @module backupsView
 */
import { ApiError, cleanBackups, getBackupReport, previewBackupCleanup } from './api.js';
import { deletionOrder, formatSize, groupBackups, summarizeSelection } from './backupsCore.js';
import { chunk } from './bulkCore.js';
import { getLanguage, t } from './i18n.js';

/** @typedef {import('./api.js').BackupItem} BackupItem */
/** @typedef {import('./api.js').BackupReport} BackupReport */
/** @typedef {import('./api.js').BackupKind} BackupKind */
/** @typedef {import('./backupsCore.js').BackupGroup} BackupGroup */

/** Chansons affichées à la fois (la sélection porte toujours sur toute la liste). */
const GROUPS_PER_PAGE = 50;

/** @param {unknown} error */
const codeOf = (error) => (error instanceof ApiError ? error.code : 'NETWORK_ERROR');

/** @param {number} bytes */
const sizeText = (bytes) => formatSize(bytes, getLanguage());

/** @param {number} date @param {Intl.DateTimeFormatOptions} [options] */
const dateText = (date, options = { dateStyle: 'medium' }) =>
  new Intl.DateTimeFormat(getLanguage(), options).format(date);

/**
 * @param {string} tag
 * @param {string} [className]
 * @param {string} [text]
 * @returns {HTMLElement}
 */
function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

/** @param {'warning' | 'danger' | 'info'} kind @param {string} text */
const alertBox = (kind, text) => el('div', `alert alert-${kind} py-2 small`, text);

/** @param {HTMLElement} modal  Fenêtre #backups-modal. */
export function createBackupsView(modal) {
  /** @param {string} name */
  const part = (name) => /** @type {any} */ (modal.querySelector(`[data-part="${name}"]`));

  /** @type {HTMLElement} */ const reportBox = part('report');
  /** @type {HTMLFormElement} */ const form = part('form');
  /** @type {HTMLElement} */ const kindRows = part('kinds');
  /** @type {HTMLButtonElement} */ const simulateButton = part('simulate');
  /** @type {HTMLElement} */ const status = part('status');
  /** @type {HTMLElement} */ const keptBox = part('kept');
  /** @type {HTMLElement} */ const list = part('list');
  /** @type {HTMLInputElement} */ const selectAll = part('select-all');
  /** @type {HTMLElement} */ const groupList = part('groups');
  /** @type {HTMLButtonElement} */ const moreButton = part('more');
  /** @type {HTMLElement} */ const errorList = part('errors');
  /** @type {HTMLElement} */ const footer = part('footer');
  /** @type {HTMLButtonElement} */ const deleteButton = part('delete');
  /** @type {HTMLElement} */ const confirmBox = part('confirm');
  /** @type {HTMLElement} */ const confirmText = part('confirm-text');
  /** @type {HTMLButtonElement} */ const confirmButton = part('confirm-delete');
  /** @type {HTMLButtonElement} */ const cancelButton = part('confirm-cancel');
  /** @type {HTMLProgressElement} */ const progress = part('progress');

  /** @returns {{ kinds: Set<BackupKind>, minAgeDays: string, keepVersions: string,
   *   includeLastCopies: boolean }} */
  const defaultRules = () => ({
    kinds: new Set(/** @type {BackupKind[]} */ (['txt', 'playlists', 'audio', 'video', 'image'])),
    minAgeDays: '30',
    keepVersions: '3',
    includeLastCopies: false,
  });

  /**
   * @type {{
   *   phase: 'loading' | 'idle' | 'simulating' | 'ready' | 'applying' | 'done' | 'failed',
   *   report: BackupReport | null,
   *   items: BackupItem[],
   *   groups: BackupGroup[],
   *   kept: import('./api.js').BackupsKept | null,
   *   selected: Set<string>,
   *   shownGroups: number,
   *   isConfirming: boolean,
   *   done: number,
   *   total: number,
   *   results: import('./api.js').BackupCleanResult[],
   *   errorCode: string | null,
   * }}
   */
  const state = {
    phase: 'loading',
    report: null,
    items: [],
    groups: [],
    kept: null,
    selected: new Set(),
    shownGroups: GROUPS_PER_PAGE,
    isConfirming: false,
    done: 0,
    total: 0,
    results: [],
    errorCode: null,
  };
  let rules = defaultRules();
  /** Cases des groupes affichés, à remettre d'accord avec la sélection. @type {(() => void)[]} */
  let syncChecks = [];

  const isBusy = () => ['loading', 'simulating', 'applying'].includes(state.phase);

  /** Oublie la simulation : la règle ou le contenu du dossier a changé. */
  function clearSimulation() {
    Object.assign(state, { items: [], groups: [], kept: null, isConfirming: false });
    state.selected.clear();
  }

  /** Évaluation : totaux, dates et mises en garde. */
  function renderReport() {
    const { report } = state;
    reportBox.replaceChildren();
    if (!report) return;
    if (report.blocked) {
      reportBox.append(
        alertBox('danger', t('backups.blocked', { folder: t(`backups.dirs.${report.blocked}`) })),
      );
      return;
    }
    if (report.count === 0) {
      reportBox.append(el('p', 'mb-2', t('backups.empty')));
    } else {
      const total = el('p', 'fs-5 mb-1');
      total.append(
        el('strong', '', sizeText(report.size)),
        ` · ${t('backups.count', { count: report.count })}`,
      );
      const dates = t('backups.dates', {
        from: dateText(/** @type {number} */ (report.oldest)),
        to: dateText(/** @type {number} */ (report.newest)),
      });
      reportBox.append(total, el('p', 'small text-body-secondary mb-2', dates));
    }
    if (report.lastCopies.count > 0) {
      const { count, size } = report.lastCopies;
      reportBox.append(
        el(
          'p',
          'small text-warning-emphasis mb-2',
          t('backups.lastCopies', { count, size: sizeText(size) }),
        ),
      );
    }
    if (report.isLibraryMissing && report.count > 0) {
      reportBox.append(alertBox('warning', t('backups.libraryMissing')));
    }
    if (report.unknown.count > 0) {
      const { count, size } = report.unknown;
      reportBox.append(
        el(
          'p',
          'small text-body-secondary mb-2',
          t('backups.unknown', { count, size: sizeText(size) }),
        ),
      );
    }
  }

  /** Tableau des types : case à cocher, nombre et place. */
  function renderKinds() {
    kindRows.replaceChildren(
      ...(state.report?.kinds ?? []).map(({ kind, count, size }) => {
        const tr = el('tr');
        const name = el('th', 'fw-normal');
        name.setAttribute('scope', 'row');
        const label = el('label', 'form-check mb-0');
        const input = /** @type {HTMLInputElement} */ (el('input', 'form-check-input'));
        input.type = 'checkbox';
        input.checked = rules.kinds.has(kind) && count > 0;
        input.disabled = isBusy() || count === 0;
        input.addEventListener('change', () => {
          if (input.checked) rules.kinds.add(kind);
          else rules.kinds.delete(kind);
          onRulesChange();
        });
        label.append(input, el('span', 'form-check-label', t(`backups.kinds.${kind}`)));
        name.append(label);
        tr.append(
          name,
          el('td', 'text-end', count.toLocaleString(getLanguage())),
          el('td', 'text-end text-nowrap', count > 0 ? sizeText(size) : '—'),
        );
        return tr;
      }),
    );
  }

  /** @param {BackupItem} item */
  function itemRow(item) {
    const li = el('li', 'py-1');
    const label = el('label', 'form-check mb-0');
    const input = /** @type {HTMLInputElement} */ (el('input', 'form-check-input'));
    input.type = 'checkbox';
    input.addEventListener('change', () => toggle([item], input.checked));
    const text = el('span', 'form-check-label text-break');
    const name =
      item.kind === 'deleted'
        ? t('backups.deletedFolder', { count: item.files })
        : item.original.slice(item.original.lastIndexOf('/') + 1);
    const when = dateText(item.date, { dateStyle: 'medium', timeStyle: 'short' });
    text.append(
      name,
      el('span', 'd-block text-body-secondary', `${when} · ${sizeText(item.size)}`),
    );
    if (item.isLastCopy) {
      text.append(el('span', 'badge text-bg-warning me-1', t('backups.lastCopy')));
    }
    if (item.isUsedByUndo) {
      text.append(el('span', 'badge text-bg-secondary', t('backups.usedByUndo')));
    }
    label.append(input, text);
    li.append(label);
    syncChecks.push(() => {
      input.checked = state.selected.has(item.path);
      input.disabled = isBusy();
    });
    return li;
  }

  /** @param {BackupGroup} group */
  function groupName(group) {
    if (group.kind === 'playlists') return t('backups.kinds.playlists');
    return group.kind === 'root' ? t('backups.rootFiles') : group.name;
  }

  /** @param {BackupGroup} group */
  function groupRow(group) {
    const li = el('li', 'list-group-item');
    const label = el('label', 'form-check mb-0');
    const input = /** @type {HTMLInputElement} */ (el('input', 'form-check-input'));
    input.type = 'checkbox';
    input.addEventListener('change', () => toggle(group.items, input.checked));
    const title = el('span', 'form-check-label text-break', groupName(group));
    if (group.items.some((item) => item.isLastCopy)) {
      title.append(' ', el('span', 'badge text-bg-warning', t('backups.lastCopy')));
    }
    label.append(input, title);
    const details = el('details', 'small ms-4');
    details.append(
      el(
        'summary',
        'text-body-secondary',
        `${t('backups.count', { count: group.items.length })} · ${sizeText(group.size)}`,
      ),
    );
    const items = el('ul', 'list-unstyled mb-0');
    items.append(...group.items.map(itemRow));
    details.append(items);
    li.append(label, details);
    syncChecks.push(() => {
      const count = group.items.filter((item) => state.selected.has(item.path)).length;
      input.checked = count > 0 && count === group.items.length;
      input.indeterminate = count > 0 && count < group.items.length;
      input.disabled = isBusy();
    });
    return li;
  }

  function renderGroups() {
    syncChecks = [];
    groupList.replaceChildren(...state.groups.slice(0, state.shownGroups).map(groupRow));
    const hidden = state.groups.length - state.shownGroups;
    moreButton.hidden = hidden <= 0;
    moreButton.textContent = t('backups.more', { count: Math.max(hidden, 0) });
  }

  /** Ce que la règle conserve, et pourquoi. */
  function renderKept() {
    keptBox.replaceChildren();
    const kept = state.kept;
    if (!kept) return;
    const lines = /** @type {const} */ (['recent', 'versions', 'lastCopies'])
      .filter((reason) => kept[reason].count > 0)
      .map((reason) => {
        const { count, size } = kept[reason];
        return el('li', '', t(`backups.kept.${reason}`, { count, size: sizeText(size) }));
      });
    if (lines.length === 0) return;
    const items = el('ul', 'mb-0');
    items.append(...lines);
    keptBox.append(el('div', '', t('backups.kept.title')), items);
  }

  function statusText() {
    switch (state.phase) {
      case 'loading':
        return t('backups.loading');
      case 'simulating':
        return t('backups.simulating');
      case 'ready':
        return state.items.length === 0 ? t('backups.nothing') : '';
      case 'applying':
        return t('bulk.progress', { done: state.done, total: state.total });
      case 'done': {
        const count = state.results.filter((r) => r.status === 'deleted').length;
        const freed = state.results.reduce((sum, r) => sum + r.freed, 0);
        return t('backups.done', { count, size: sizeText(freed) });
      }
      case 'failed':
        return t(`errors.${state.errorCode}`);
      default:
        return '';
    }
  }

  /** Éléments non effacés, avec la raison. */
  function renderErrors() {
    errorList.replaceChildren(
      ...state.results
        .filter((result) => result.status !== 'deleted')
        .map((result) => el('li', '', `${result.path} : ${t(`errors.${result.code}`)}`)),
    );
    part('errors-box').hidden = errorList.childElementCount === 0;
  }

  /** Boutons, sélection et confirmation (sans redessiner la liste). */
  function renderActions() {
    const summary = summarizeSelection(state.items, state.selected);
    for (const sync of syncChecks) sync();
    selectAll.checked = summary.items > 0 && summary.items === state.items.length;
    selectAll.indeterminate = summary.items > 0 && summary.items < state.items.length;
    selectAll.disabled = isBusy();
    simulateButton.disabled = isBusy() || !state.report?.kinds.some(isKindSelected);
    footer.hidden = state.items.length === 0;
    const texts = { count: summary.files, size: sizeText(summary.size) };
    deleteButton.hidden = state.isConfirming || state.phase === 'applying';
    deleteButton.disabled = isBusy() || summary.items === 0;
    deleteButton.textContent = t('backups.delete', texts);
    confirmBox.hidden = !state.isConfirming;
    confirmText.replaceChildren(
      el('strong', 'd-block', t('backups.confirmTitle', texts)),
      ...(summary.lastCopies > 0
        ? [el('span', 'd-block', t('backups.confirmLastCopies', { count: summary.lastCopies }))]
        : []),
      el('span', 'd-block', t('backups.irreversible')),
    );
    progress.hidden = state.phase !== 'applying';
    progress.max = Math.max(state.total, 1);
    progress.value = state.done;
  }

  /** @param {{ kind: BackupKind, count: number }} entry */
  const isKindSelected = ({ kind, count }) => count > 0 && rules.kinds.has(kind);

  function render() {
    renderReport();
    form.hidden = !state.report || state.report.blocked !== null || state.report.count === 0;
    renderKinds();
    for (const input of form.querySelectorAll('input[name]')) {
      /** @type {HTMLInputElement} */ (input).disabled = isBusy();
    }
    status.textContent = statusText();
    status.classList.toggle('text-danger', state.phase === 'failed');
    renderKept();
    list.hidden = state.items.length === 0;
    renderGroups();
    renderErrors();
    renderActions();
  }

  /** @param {readonly BackupItem[]} items @param {boolean} isSelected */
  function toggle(items, isSelected) {
    for (const { path } of items) {
      if (isSelected) state.selected.add(path);
      else state.selected.delete(path);
    }
    state.isConfirming = false; // la confirmation portait sur une autre sélection
    renderActions();
  }

  function onRulesChange() {
    clearSimulation();
    Object.assign(state, { phase: 'idle', results: [], errorCode: null });
    render();
  }

  /** Relit l'évaluation. @param {typeof state.phase} nextPhase */
  async function loadReport(nextPhase) {
    try {
      const { data } = await getBackupReport();
      state.report = data;
      state.phase = nextPhase;
    } catch (error) {
      console.error(error);
      Object.assign(state, { phase: 'failed', errorCode: codeOf(error) });
    }
    render();
  }

  async function simulate() {
    if (isBusy() || !form.reportValidity()) return;
    clearSimulation();
    Object.assign(state, { phase: 'simulating', results: [], errorCode: null });
    state.shownGroups = GROUPS_PER_PAGE;
    render();
    try {
      const { data } = await previewBackupCleanup({
        minAgeDays: Number(rules.minAgeDays),
        keepVersions: Number(rules.keepVersions),
        kinds: (state.report?.kinds ?? []).filter(isKindSelected).map(({ kind }) => kind),
        includeLastCopies: rules.includeLastCopies,
      });
      Object.assign(state, {
        phase: 'ready',
        items: data.items,
        groups: groupBackups(data.items),
        kept: data.kept,
        selected: new Set(data.items.map((item) => item.path)),
      });
    } catch (error) {
      console.error(error);
      Object.assign(state, { phase: 'failed', errorCode: codeOf(error) });
    }
    render();
  }

  async function apply() {
    if (isBusy() || !state.isConfirming) return;
    const items = deletionOrder(state.items.filter((item) => state.selected.has(item.path)));
    Object.assign(state, {
      phase: 'applying',
      isConfirming: false,
      done: 0,
      total: items.length,
      results: [],
    });
    render();
    let errorCode = null;
    try {
      for (const batch of chunk(items)) {
        const { data } = await cleanBackups(batch);
        state.results.push(...data.results);
        state.done += batch.length;
        status.textContent = statusText();
        progress.value = state.done;
      }
    } catch (error) {
      console.error(error);
      errorCode = codeOf(error);
    }
    clearSimulation();
    state.phase = 'loading';
    await loadReport('done');
    if (errorCode) {
      // Arrêt en route : l'évaluation est à jour, mais il faut dire que tout n'est pas fait.
      Object.assign(state, { phase: 'failed', errorCode });
      render();
    }
  }

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    simulate();
  });
  form.addEventListener('input', (event) => {
    const input = /** @type {HTMLInputElement} */ (event.target);
    if (input.name === 'includeLastCopies') rules.includeLastCopies = input.checked;
    else if (input.name === 'minAgeDays') rules.minAgeDays = input.value;
    else if (input.name === 'keepVersions') rules.keepVersions = input.value;
    else return; // types : gérés par leur propre case
    onRulesChange();
  });
  selectAll.addEventListener('change', () => toggle(state.items, selectAll.checked));
  moreButton.addEventListener('click', () => {
    state.shownGroups += GROUPS_PER_PAGE;
    renderGroups();
    renderActions();
  });
  deleteButton.addEventListener('click', () => {
    state.isConfirming = true;
    renderActions();
    cancelButton.focus(); // Entrée ne doit pas effacer par mégarde
  });
  cancelButton.addEventListener('click', () => {
    state.isConfirming = false;
    renderActions();
    deleteButton.focus();
  });
  confirmButton.addEventListener('click', apply);

  modal.addEventListener('show.bs.modal', () => {
    if (state.phase === 'applying') return; // fenêtre rouverte pendant l'effacement
    clearSimulation();
    rules = defaultRules();
    form.reset();
    Object.assign(state, { phase: 'loading', report: null, results: [], errorCode: null });
    render();
    loadReport('idle');
  });

  return {
    /** Retraduit la fenêtre ouverte après un changement de langue. */
    refresh() {
      if (modal.classList.contains('show')) render();
    },
  };
}
