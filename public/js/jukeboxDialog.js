// @ts-check
/**
 * Fenêtre de lancement du Juke box : quoi jouer (liste affichée ou playlist), aperçus ou
 * chansons complètes, ordre, boucle, affichage (plein écran « Soirée » ou barre de lecture).
 * @module jukeboxDialog
 */
import { t } from './i18n.js';

/** @typedef {import('./api.js').Playlist} Playlist */
/** @typedef {import('./jukebox.js').JukeboxOptions} JukeboxOptions */

/**
 * @param {HTMLElement} modal  Fenêtre #jukebox-modal.
 * @param {object} handlers
 * @param {() => Playlist[]} handlers.getPlaylists
 * @param {() => string[]} handlers.getVisibleIds  Chansons de la liste affichée, dans l'ordre.
 * @param {(options: JukeboxOptions) => void} handlers.onStart  Appelé pendant le clic
 *   « Démarrer » (le plein écran exige un geste de l'utilisateur).
 */
export function createJukeboxDialog(modal, { getPlaylists, getVisibleIds, onStart }) {
  const form = /** @type {HTMLFormElement} */ (modal.querySelector('form'));
  /** @param {string} name */
  const part = (name) => /** @type {HTMLElement} */ (modal.querySelector(`[data-part="${name}"]`));
  const visibleLabel = part('visible-label');
  const playlistChoice = part('playlist-choice');
  const startButton = /** @type {HTMLButtonElement} */ (part('start'));
  const select = /** @type {HTMLSelectElement} */ (form.elements.namedItem('playlist'));
  const bootstrapModal = /** @type {any} */ (globalThis).bootstrap.Modal.getOrCreateInstance(modal);

  /** @param {string} name */
  const radioValue = (name) => /** @type {RadioNodeList} */ (form.elements.namedItem(name)).value;
  /** @param {string} name */
  const isChecked = (name) =>
    /** @type {HTMLInputElement} */ (form.elements.namedItem(name)).checked;

  /** Chansons de la source choisie. */
  function selectedIds() {
    if (radioValue('source') === 'visible') return getVisibleIds();
    return getPlaylists().find((p) => p.file === select.value)?.songIds ?? [];
  }

  /** Liste des playlists (le choix en cours est gardé s'il existe encore). */
  function renderPlaylists() {
    const playlists = getPlaylists();
    const previous = select.value;
    select.replaceChildren(
      ...playlists.map((playlist) => {
        const option = document.createElement('option');
        option.value = playlist.file;
        option.textContent = t('jukebox.playlistOption', {
          name: playlist.name,
          total: playlist.songIds.length, // pas « count » : t() chercherait un pluriel
        });
        return option;
      }),
    );
    if (playlists.some((p) => p.file === previous)) select.value = previous;
    playlistChoice.hidden = playlists.length === 0;
  }

  function render() {
    visibleLabel.textContent = t('jukebox.sourceVisible', { count: getVisibleIds().length });
    startButton.disabled = selectedIds().length === 0;
  }

  form.addEventListener('change', (event) => {
    // Choisir une playlist dans la liste coche « Playlist ».
    if (event.target === select) {
      /** @type {HTMLInputElement} */ (modal.querySelector('#jukebox-source-playlist')).checked =
        true;
    }
    render();
  });
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const songIds = selectedIds();
    if (songIds.length === 0) return;
    bootstrapModal.hide();
    onStart({
      songIds: [...songIds], // liste figée au lancement
      mode: radioValue('mode') === 'full' ? 'full' : 'preview',
      shuffle: isChecked('shuffle'),
      loop: isChecked('loop'),
      presentation: radioValue('presentation') === 'bar' ? 'bar' : 'screen',
    });
  });

  return {
    /** Ouvre la fenêtre avec la liste affichée et les playlists à jour. */
    open() {
      renderPlaylists();
      if (playlistChoice.hidden) {
        /** @type {HTMLInputElement} */ (modal.querySelector('#jukebox-source-visible')).checked =
          true;
      }
      render();
      bootstrapModal.show();
    },

    /** Retraduit la fenêtre (changement de langue). */
    refresh() {
      renderPlaylists();
      render();
    },
  };
}
