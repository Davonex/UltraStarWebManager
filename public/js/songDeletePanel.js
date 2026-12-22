// @ts-check
/**
 * Suppression d'une chanson depuis la fiche « info » (niveau admin) : simulation, choix entre le
 * dossier entier et le seul `.txt`, puis confirmation.
 *
 * Les noms de fichiers viennent de l'utilisateur : insérés avec textContent, jamais innerHTML.
 *
 * @module songDeletePanel
 */
import { ApiError, deleteSong, previewSongDelete } from './api.js';
import { getLanguage, t } from './i18n.js';

/** @typedef {import('./api.js').Song} Song */
/** @typedef {import('./api.js').DeletePlan} DeletePlan */
/** @typedef {'song' | 'folder'} DeleteScope */

const BYTES_PER_MEGABYTE = 1_000_000;

/**
 * Choix proposé d'abord : le dossier, sauf s'il est refusé ou partagé avec d'autres chansons.
 * @param {Pick<DeletePlan, 'folderBlocked' | 'otherSongs'>} plan
 * @returns {DeleteScope}
 */
export function defaultScope(plan) {
  return plan.folderBlocked || plan.otherSongs.length > 0 ? 'song' : 'folder';
}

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

/**
 * Taille totale en Mo, dans la langue de l'interface.
 * @param {DeletePlan['files']} files
 */
function totalSize(files) {
  const bytes = files.reduce((sum, file) => sum + file.size, 0);
  return new Intl.NumberFormat(getLanguage(), {
    style: 'unit',
    unit: 'megabyte',
    maximumFractionDigits: 1,
  }).format(bytes / BYTES_PER_MEGABYTE);
}

/**
 * @param {object} options
 * @param {() => void} options.onChange  L'état a changé : redessiner la fiche.
 * @param {() => void} options.onBeforeApply  Avant la suppression : arrêter la lecture.
 * @param {(song: Song, backup: string) => Promise<void>} options.onDeleted
 * @param {(error: unknown) => string} options.errorText
 */
export function createSongDeletePanel({ onChange, onBeforeApply, onDeleted, errorText }) {
  /** @type {{ song: Song, plan: DeletePlan | null, scope: DeleteScope, error: string } | null} */
  let state = null;
  let busy = false;
  /** Faire défiler la fiche jusqu'au panneau au prochain affichage. */
  let shouldReveal = false;

  /**
   * Simulation (à l'ouverture, ou après un changement du dossier).
   * @param {Song} song
   * @param {string} [error]  Message à garder affiché.
   */
  async function open(song, error = '') {
    const opened = { song, plan: null, scope: /** @type {DeleteScope} */ ('song'), error };
    state = opened;
    try {
      const { data } = await previewSongDelete(song.id);
      if (state !== opened) return; // fermé, ou autre chanson
      state = { ...opened, plan: data, scope: defaultScope(data) };
    } catch (failure) {
      if (state !== opened) return;
      state = { ...opened, error: errorText(failure) };
    }
    shouldReveal = true;
    onChange();
  }

  async function apply() {
    if (!state?.plan || busy) return;
    const { song, plan, scope } = state;
    busy = true;
    onBeforeApply();
    onChange();
    try {
      const { data } = await deleteSong(song.id, scope, plan.expected);
      busy = false;
      state = null;
      await onDeleted(song, data.backup);
    } catch (error) {
      busy = false;
      if (state?.song.id !== song.id) return;
      if (error instanceof ApiError && error.code === 'FOLDER_CHANGED') {
        await open(song, errorText(error)); // liste recalculée, à vérifier de nouveau
        return;
      }
      state = { ...state, error: errorText(error) };
      onChange();
    }
  }

  function close() {
    state = null;
  }

  /**
   * Choix « dossier » ou « .txt seul ».
   * @param {DeleteScope} scope
   * @param {string} label
   * @param {string} hint
   * @param {boolean} isDisabled
   */
  function scopeOption(scope, label, hint, isDisabled) {
    const wrap = el('div', 'form-check mb-2');
    const input = /** @type {HTMLInputElement} */ (el('input', 'form-check-input'));
    input.type = 'radio';
    input.name = 'delete-scope';
    input.id = `delete-scope-${scope}`;
    input.checked = state?.scope === scope;
    input.disabled = isDisabled || busy;
    input.addEventListener('change', () => {
      if (state) state.scope = scope;
    });
    const text = /** @type {HTMLLabelElement} */ (
      el('label', 'form-check-label text-break', label)
    );
    text.htmlFor = input.id;
    wrap.append(input, text, el('div', 'small text-body-secondary', hint));
    return wrap;
  }

  /** @param {DeletePlan} plan */
  function choices(plan) {
    const count = plan.files.length;
    const folder = scopeOption(
      'folder',
      t('deletion.scopeFolder', { folder: plan.folder || '.' }),
      plan.folderBlocked
        ? t(`deletion.blocked.${plan.folderBlocked}`)
        : t('deletion.files', { count, size: totalSize(plan.files) }),
      Boolean(plan.folderBlocked),
    );
    if (!plan.folderBlocked) {
      const list = el('ul', 'details-delete-files small text-body-secondary mb-1');
      list.append(...plan.files.map((file) => el('li', '', file.name)));
      folder.append(list);
      if (plan.otherSongs.length > 0) {
        const songs = plan.otherSongs.map((s) => s.title ?? s.txtFile).join(', ');
        folder.append(el('div', 'small text-warning', t('deletion.otherSongs', { songs })));
      }
    }
    const song = scopeOption(
      'song',
      t('deletion.scopeSong', { file: plan.txtFile }),
      t('deletion.scopeSongHint'),
      false,
    );
    return [folder, song, el('p', 'small text-body-secondary', t('deletion.backupHint'))];
  }

  return {
    /** @param {Song} song */
    open: (song) => open(song),
    close,

    /**
     * Panneau de confirmation, ou null s'il est fermé.
     * @param {Song} song  Chanson affichée dans la fiche.
     * @returns {HTMLElement | null}
     */
    render(song) {
      if (state?.song.id !== song.id || (!state.plan && !state.error)) return null;
      const panel = el('section', 'border border-danger rounded p-3 mb-3');
      panel.append(el('h3', 'h6', t('deletion.title')));
      if (state.error) {
        const alert = el('div', 'alert alert-danger py-2 small', state.error);
        alert.setAttribute('role', 'alert');
        panel.append(alert);
      }
      if (state.plan) {
        panel.append(...choices(state.plan));
        const confirm = /** @type {HTMLButtonElement} */ (
          el('button', 'btn btn-sm btn-danger me-2', t('deletion.confirm'))
        );
        confirm.type = 'button';
        confirm.disabled = busy;
        confirm.addEventListener('click', apply);
        panel.append(confirm);
      }
      const cancel = /** @type {HTMLButtonElement} */ (
        el('button', 'btn btn-sm btn-outline-secondary', t('deletion.cancel'))
      );
      cancel.type = 'button';
      cancel.disabled = busy;
      cancel.addEventListener('click', () => {
        close();
        onChange();
      });
      panel.append(cancel);
      if (shouldReveal) {
        shouldReveal = false;
        // Après l'insertion dans la page par la fiche
        requestAnimationFrame(() => panel.scrollIntoView({ block: 'nearest' }));
      }
      return panel;
    },
  };
}
