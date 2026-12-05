// @ts-check
/**
 * Fenêtre « Nouvelle playlist » (niveau écriture) : nom affiché (#Name) et nom du fichier.
 * Le nom du fichier suit le nom affiché tant qu'on ne l'a pas modifié soi-même ; les
 * caractères interdits par Windows y sont retirés au fil de la saisie. Le serveur vérifie
 * tout de nouveau (nom invalide, fichier déjà existant).
 *
 * @module playlistCreateDialog
 */
import { ApiError, createPlaylist } from './api.js';
import { t } from './i18n.js';

/** @typedef {import('./api.js').Playlist} Playlist */

/** Caractères interdits dans un nom de fichier Windows (le serveur revérifie tout). */
const FORBIDDEN = /[\\/:*?"<>|]/g;

/**
 * Nom de fichier proposé à partir du nom affiché.
 * @param {string} name
 */
export function suggestedFileName(name) {
  return name
    .replace(FORBIDDEN, '')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[. ]+$/, '');
}

/**
 * @param {object} options
 * @param {HTMLElement} options.modal  Fenêtre #playlist-create-modal.
 * @param {(playlist: Playlist) => Promise<void>} options.onCreated
 * @param {() => void} options.onClosed  Fenêtre fermée (créée ou non).
 */
export function createPlaylistCreateDialog({ modal, onCreated, onClosed }) {
  /** @param {string} name */
  const part = (name) => /** @type {any} */ (modal.querySelector(`[data-part="${name}"]`));
  const form = /** @type {HTMLFormElement} */ (modal.querySelector('form'));
  /** @type {HTMLInputElement} */ const nameInput = part('name');
  /** @type {HTMLInputElement} */ const fileInput = part('file');
  /** @type {HTMLElement} */ const error = part('error');
  /** @type {HTMLButtonElement} */ const submit = part('submit');
  const bootstrapModal = /** @type {any} */ (globalThis).bootstrap.Modal.getOrCreateInstance(modal);

  /** Le nom du fichier a-t-il été saisi à la main ? */
  let fileEdited = false;
  let busy = false;

  function render() {
    submit.disabled = busy || !nameInput.value.trim() || !fileInput.value.trim();
    nameInput.disabled = busy;
    fileInput.disabled = busy;
  }

  /** @param {string} text */
  function showError(text) {
    error.textContent = text;
    error.hidden = !text;
  }

  nameInput.addEventListener('input', () => {
    if (!fileEdited) fileInput.value = suggestedFileName(nameInput.value);
    showError('');
    render();
  });
  fileInput.addEventListener('input', () => {
    fileEdited = fileInput.value.trim() !== '';
    showError('');
    render();
  });
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (submit.disabled) return;
    busy = true;
    render();
    try {
      const { data } = await createPlaylist(nameInput.value.trim(), fileInput.value.trim());
      await onCreated(data.playlist);
      bootstrapModal.hide();
    } catch (err) {
      console.error(err);
      const code = err instanceof ApiError ? err.code : 'NETWORK_ERROR';
      showError(t(`errors.${code}`, err instanceof ApiError ? err.params : {}));
    } finally {
      busy = false;
      render();
    }
  });
  modal.addEventListener('shown.bs.modal', () => nameInput.focus());
  modal.addEventListener('hidden.bs.modal', () => onClosed());

  return {
    /** Ouvre la fenêtre, champs vides. */
    open() {
      nameInput.value = '';
      fileInput.value = '';
      fileEdited = false;
      showError('');
      render();
      bootstrapModal.show();
    },
  };
}
