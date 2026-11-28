// @ts-check
/**
 * Fenêtre « Journal d'UltraStar Deluxe » :
 * - avertissements et erreurs de la dernière session (Error.log), avec un lien vers la
 *   chanson concernée quand elle est retrouvée dans la bibliothèque ;
 * - scores d'Ultrastar.db sans chanson correspondante (chanson renommée ou supprimée).
 * Le bouton de la barre n'apparaît que si ULTRASTAR_DIR est configuré ; sa pastille compte
 * les erreurs.
 *
 * @module usdxLogView
 */
import { getLanguage, t } from './i18n.js';

/** @typedef {import('./api.js').UsdxLog} UsdxLog */
/** @typedef {import('./api.js').UsdxStats} UsdxStats */

/** Couleur du badge par niveau. */
const LEVEL_CLASSES = Object.freeze({
  WARN: 'text-bg-warning',
  ERROR: 'text-bg-danger',
  CRITICAL: 'text-bg-danger',
});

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
 * « 2026-11-27 19:01:57 » (heure locale du PC d'UltraStar) → date lisible.
 * @param {string} time
 * @returns {string}
 */
function formatLogTime(time) {
  const date = new Date(time.replace(' ', 'T'));
  return Number.isNaN(date.getTime()) ? time : date.toLocaleString(getLanguage());
}

/**
 * @param {object} elements
 * @param {HTMLElement} elements.modal
 * @param {HTMLButtonElement} elements.button  Bouton de la barre de navigation.
 * @param {object} handlers
 * @param {(songId: string) => string | null} handlers.getSongLabel  « Artiste - Titre », ou null.
 * @param {(songId: string) => void} handlers.onOpenSong
 */
export function createUsdxLogView({ modal, button }, { getSongLabel, onOpenSong }) {
  const body = /** @type {HTMLElement} */ (modal.querySelector('[data-part="body"]'));
  const count = /** @type {HTMLElement} */ (button.querySelector('[data-part="count"]'));
  const bootstrapModal = /** @type {any} */ (globalThis).bootstrap.Modal.getOrCreateInstance(modal);

  /** @type {UsdxLog | null} */
  let log = null;
  /** @type {UsdxStats | null} */
  let stats = null;

  function renderButton() {
    // Visible dès qu'un des deux fichiers est configuré (même introuvable : on le dit).
    const configured =
      (log !== null && log.reason !== 'NOT_CONFIGURED') ||
      (stats !== null && stats.reason !== 'NOT_CONFIGURED');
    button.hidden = !configured;
    const errors = log?.entries.filter((e) => e.level !== 'WARN').length ?? 0;
    count.hidden = errors === 0;
    count.textContent = String(errors);
  }

  /** @returns {HTMLElement} */
  function logPart() {
    const part = el('section', 'mb-4');
    if (!log?.available) {
      part.append(el('p', 'text-body-secondary', t('usdxLog.unavailable')));
      return part;
    }
    if (log.version || log.startedAt) {
      part.append(
        el(
          'p',
          'mb-1',
          t('usdxLog.session', {
            version: log.version ?? '',
            date: log.startedAt ? formatLogTime(log.startedAt) : '—',
          }),
        ),
      );
    }
    part.append(el('p', 'small text-body-secondary', t('usdxLog.hint')));
    part.append(el('h3', 'h6', t('usdxLog.problems', { count: log.entries.length })));
    if (log.entries.length === 0) {
      part.append(el('p', 'text-success', t('usdxLog.empty')));
      return part;
    }
    const list = el('ul', 'list-group');
    for (const entry of log.entries) {
      const item = el('li', 'list-group-item d-flex flex-wrap align-items-start gap-2');
      const level = el(
        'span',
        `badge ${LEVEL_CLASSES[entry.level] ?? 'text-bg-secondary'}`,
        t(`usdxLog.level.${entry.level}`),
      );
      const text = el('div', 'flex-grow-1 text-break');
      text.append(el('div', 'font-monospace small', entry.message));
      const meta = [formatLogTime(entry.time), entry.context].filter(Boolean).join(' · ');
      text.append(el('div', 'small text-body-secondary', meta));
      item.append(level, text);
      const songId = entry.songId;
      if (songId) {
        const open = /** @type {HTMLButtonElement} */ (
          el('button', 'btn btn-sm btn-outline-primary', t('usdxLog.openSong'))
        );
        open.type = 'button';
        open.title = getSongLabel(songId) ?? '';
        open.addEventListener('click', () => {
          bootstrapModal.hide();
          onOpenSong(songId);
        });
        item.append(open);
      }
      list.append(item);
    }
    part.append(list);
    return part;
  }

  /** @returns {HTMLElement | null} */
  function statsPart() {
    if (!stats || stats.reason === 'NOT_CONFIGURED') return null;
    const part = el('section');
    if (!stats.available) {
      part.append(el('p', 'text-body-secondary', t(`usdxLog.statsUnavailable.${stats.reason}`)));
      return part;
    }
    if (stats.unmatched.length === 0) return null;
    part.append(el('h3', 'h6', t('usdxLog.unmatched', { count: stats.unmatched.length })));
    part.append(el('p', 'small text-body-secondary', t('usdxLog.unmatchedHint')));
    const list = el('ul', 'list-group');
    for (const song of stats.unmatched) {
      const item = el('li', 'list-group-item d-flex justify-content-between gap-2');
      item.append(
        el('span', 'text-break', `${song.artist} - ${song.title}`),
        el(
          'span',
          'text-body-secondary text-nowrap',
          t('usdxLog.plays', { count: song.timesPlayed }),
        ),
      );
      list.append(item);
    }
    part.append(list);
    return part;
  }

  function render() {
    const parts = [logPart(), statsPart()].filter((p) => p !== null);
    body.replaceChildren(...parts);
  }

  modal.addEventListener('show.bs.modal', render);

  return {
    /**
     * Met à jour les données (après chargement du catalogue).
     * @param {UsdxLog | null} nextLog
     * @param {UsdxStats | null} nextStats
     */
    update(nextLog, nextStats) {
      log = nextLog;
      stats = nextStats;
      renderButton();
      if (modal.classList.contains('show')) render();
    },

    /** Retraduit la fenêtre ouverte après un changement de langue. */
    refresh() {
      if (modal.classList.contains('show')) render();
    },
  };
}
