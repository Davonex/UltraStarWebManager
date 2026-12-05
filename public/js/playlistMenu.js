// @ts-check
/**
 * Menu « Playlists » de la barre de lecture : les playlists de la bibliothèque, cochées pour
 * celles qui contiennent la chanson en cours. Cocher l'ajoute, décocher la retire
 * (niveau écriture ; en lecture, les cases sont seulement indicatives).
 * « Nouvelle playlist » (niveau écriture) : crée la playlist et y met la chanson en cours.
 *
 * Le contenu (createPlaylistPanel) sert aussi au bouton playlist des vignettes
 * (cardPlaylistPopup.js), pour la chanson de la vignette.
 *
 * @module playlistMenu
 */
import { ApiError, addSongToPlaylist, createPlaylist, removeSongFromPlaylist } from './api.js';
import { t } from './i18n.js';

/** @typedef {import('./api.js').Song} Song */
/** @typedef {import('./api.js').Playlist} Playlist */

/** @param {unknown} error */
function errorText(error) {
  if (!(error instanceof ApiError)) return t('errors.NETWORK_ERROR');
  const key = `errors.${error.code}`;
  const text = t(key, error.params);
  return text === key ? error.message : text;
}

/**
 * @param {string} tag
 * @param {string} [className]
 * @param {string} [text]
 */
function el(tag, className = '', text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

/**
 * @typedef {object} PlaylistPanelHandlers
 * @property {() => Song | null} getSong  Chanson concernée.
 * @property {() => Playlist[]} getPlaylists
 * @property {() => boolean} canEdit
 * @property {(playlist: Playlist) => void} onChanged  Playlist relue après écriture.
 * @property {() => Promise<void>} onCreated  Nouvelle playlist : recharger la liste.
 */

/**
 * Contenu du menu : playlists cochées pour la chanson, création d'une playlist.
 * @param {HTMLElement} menu  Élément qui reçoit le contenu.
 * @param {PlaylistPanelHandlers} handlers
 */
export function createPlaylistPanel(
  menu,
  { getSong, getPlaylists, canEdit, onChanged, onCreated },
) {
  /** Playlist en cours d'écriture (case désactivée pendant ce temps). @type {string | null} */
  let busyFile = null;
  /** @type {string | null} */
  let error = null;
  /** Nom saisi pour une nouvelle playlist (gardé d'un rendu à l'autre). */
  let newName = '';
  let creating = false;

  /** Crée la playlist, puis y ajoute la chanson en cours s'il y en a une. */
  async function create() {
    const name = newName.trim();
    if (!name) return;
    creating = true;
    error = null;
    render();
    try {
      const { data } = await createPlaylist(name);
      const song = getSong();
      if (song) {
        await addSongToPlaylist(data.playlist.file, {
          songId: song.id,
          expectedModifiedAt: data.playlist.modifiedAt,
        });
      }
      newName = '';
      await onCreated();
    } catch (err) {
      error = errorText(err);
    } finally {
      creating = false;
    }
    render();
  }

  /** Champ « Nouvelle playlist » et bouton (niveau écriture). */
  function createForm() {
    const form = /** @type {HTMLFormElement} */ (el('form', 'd-flex gap-1 px-1 mt-2'));
    const input = /** @type {HTMLInputElement} */ (el('input', 'form-control form-control-sm'));
    input.type = 'text';
    input.maxLength = 100;
    input.placeholder = t('playlists.newName');
    input.setAttribute('aria-label', t('playlists.newName'));
    input.value = newName;
    input.disabled = creating;
    input.addEventListener('input', () => {
      newName = input.value;
      button.disabled = creating || !newName.trim();
    });
    const button = /** @type {HTMLButtonElement} */ (
      el(
        'button',
        'btn btn-sm btn-outline-primary text-nowrap',
        t(getSong() ? 'playlists.createAndAdd' : 'playlists.create'),
      )
    );
    button.type = 'submit';
    button.disabled = creating || !newName.trim();
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      create();
    });
    form.append(input, button);
    return form;
  }

  /**
   * @param {Playlist} playlist
   * @param {Song} song
   * @param {boolean} add
   */
  async function change(playlist, song, add) {
    busyFile = playlist.file;
    error = null;
    render();
    try {
      const body = { songId: song.id, expectedModifiedAt: playlist.modifiedAt };
      const { data } = await (add
        ? addSongToPlaylist(playlist.file, body)
        : removeSongFromPlaylist(playlist.file, body));
      if (data.playlist) onChanged(data.playlist);
    } catch (err) {
      error = errorText(err);
    } finally {
      busyFile = null;
    }
    render();
  }

  function render() {
    const song = getSong();
    const playlists = getPlaylists();
    /** @type {Node[]} */
    const content = [];
    const heading = el('h6', 'dropdown-header px-1', t('playlists.title'));
    content.push(heading);
    if (song) {
      content.push(
        el(
          'p',
          'small text-body-secondary px-1 mb-2 text-truncate',
          [song.artist, song.title].filter(Boolean).join(' – '),
        ),
      );
    }
    if (error) {
      const alert = el('div', 'alert alert-danger py-1 px-2 small mb-2', error);
      alert.setAttribute('role', 'alert');
      content.push(alert);
    }
    if (playlists.length === 0) {
      content.push(el('p', 'small px-1 mb-0', t('playlists.none')));
    } else if (song) {
      const editable = canEdit();
      const list = el('div', 'playlist-menu-list');
      for (const playlist of playlists) {
        const contains = playlist.songIds.includes(song.id);
        const label = el('label', 'form-check playlist-menu-item');
        const input = /** @type {HTMLInputElement} */ (el('input', 'form-check-input'));
        input.type = 'checkbox';
        input.checked = contains;
        input.disabled = !editable || busyFile !== null;
        input.addEventListener('change', () => change(playlist, song, input.checked));
        const name = el('span', 'form-check-label', playlist.name);
        const count = el(
          'small',
          'text-body-secondary ms-auto ps-2',
          t('playlists.count', { count: playlist.songIds.length }),
        );
        label.append(input, name, count);
        if (busyFile === playlist.file)
          label.append(el('span', 'spinner-border spinner-border-sm ms-2'));
        list.append(label);
      }
      content.push(list);
      if (!editable)
        content.push(el('p', 'small text-body-secondary px-1 mt-2 mb-0', t('playlists.readOnly')));
    }
    if (canEdit()) content.push(createForm());
    menu.replaceChildren(...content);
  }

  return {
    render,
    /** Nouvelle ouverture : l'erreur précédente n'a plus lieu d'être. */
    reset() {
      error = null;
    },
  };
}

/**
 * Menu « Playlists » de la barre de lecture (chanson en cours).
 * @param {HTMLElement} root  Conteneur .dropup (bouton + .dropdown-menu).
 * @param {PlaylistPanelHandlers} handlers
 */
export function createPlaylistMenu(root, handlers) {
  const menu = /** @type {HTMLElement} */ (root.querySelector('.dropdown-menu'));
  const panel = createPlaylistPanel(menu, handlers);

  // Liste à jour à chaque ouverture (la chanson en cours a pu changer).
  root.addEventListener('show.bs.dropdown', () => {
    panel.reset();
    panel.render();
  });

  return {
    /**
     * Affiche le bouton seulement si des playlists sont configurées.
     * @param {boolean} visible
     */
    setVisible(visible) {
      root.hidden = !visible;
    },

    /** Retraduit / met à jour le menu s'il est ouvert. */
    refresh() {
      if (menu.classList.contains('show')) panel.render();
    },
  };
}
