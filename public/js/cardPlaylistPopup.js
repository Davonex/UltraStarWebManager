// @ts-check
/**
 * Bouton playlist des vignettes : petite fenêtre avec les playlists cochées pour la chanson de
 * la vignette (cocher l'ajoute, décocher la retire) et la création d'une playlist. Même
 * contenu que le menu de la barre de lecture (createPlaylistPanel).
 *
 * Une seule fenêtre pour toute la grille, placée au niveau de la page (position fixe) : la
 * vignette coupe ce qui dépasse, un menu placé dedans serait tronqué. Elle s'ouvre au-dessus
 * du bouton (en dessous s'il n'y a pas la place) et se ferme par Échap, un clic ailleurs ou
 * un défilement de la page.
 *
 * @module cardPlaylistPopup
 */
import { t } from './i18n.js';
import { createPlaylistPanel } from './playlistMenu.js';

/** @typedef {import('./api.js').Song} Song */
/** @typedef {import('./playlistMenu.js').PlaylistPanelHandlers} PlaylistPanelHandlers */

/** Marge avec les bords de l'écran et le bouton (px). */
const MARGIN = 8;

/**
 * @param {Omit<PlaylistPanelHandlers, 'getSong'>} handlers
 */
export function createCardPlaylistPopup(handlers) {
  const popup = document.createElement('div');
  popup.className = 'dropdown-menu playlist-popup shadow';
  popup.setAttribute('role', 'dialog');
  document.body.append(popup);

  /** @type {Song | null} */
  let song = null;
  /** @type {HTMLElement | null} */
  let anchor = null;
  /** Position du bouton à l'ouverture (la grille peut être redessinée entre-temps). */
  /** @type {DOMRect | null} */
  let anchorRect = null;

  const panel = createPlaylistPanel(popup, { ...handlers, getSong: () => song });

  const isOpen = () => popup.classList.contains('show');

  /** Au-dessus du bouton (il est en bas de la vignette), aligné sur son bord droit. */
  function place() {
    if (!isOpen()) return;
    if (anchor?.isConnected) anchorRect = anchor.getBoundingClientRect();
    if (!anchorRect) return;
    const { innerWidth: width, innerHeight: height } = window;
    const box = popup.getBoundingClientRect();
    const above = anchorRect.top - box.height - MARGIN;
    const top =
      above >= MARGIN ? above : Math.min(anchorRect.bottom + MARGIN, height - box.height - MARGIN);
    const left = Math.min(
      Math.max(anchorRect.right - box.width, MARGIN),
      width - box.width - MARGIN,
    );
    popup.style.top = `${Math.max(top, MARGIN)}px`;
    popup.style.left = `${Math.max(left, MARGIN)}px`;
  }

  /** @param {boolean} [returnFocus]  Rendre le focus au bouton (fermeture au clavier). */
  function close(returnFocus = false) {
    if (!isOpen()) return;
    popup.classList.remove('show');
    anchor?.setAttribute('aria-expanded', 'false');
    if (returnFocus && anchor?.isConnected) anchor.focus();
    song = null;
    anchor = null;
  }

  // Le contenu change de hauteur (playlist ajoutée, message d'erreur) : on replace.
  new ResizeObserver(place).observe(popup);
  document.addEventListener(
    'pointerdown',
    (event) => {
      const target = /** @type {Node} */ (event.target);
      if (isOpen() && !popup.contains(target) && !anchor?.contains(target)) close();
    },
    true,
  );
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && isOpen()) {
      event.stopPropagation();
      close(true);
    }
  });
  window.addEventListener('scroll', () => close(), { passive: true });
  window.addEventListener('resize', () => close());

  return {
    /**
     * Ouvre (ou referme, second clic) la fenêtre pour la chanson d'une vignette.
     * @param {HTMLElement} button  Bouton de la vignette.
     * @param {Song} target
     */
    toggle(button, target) {
      if (isOpen() && anchor === button) {
        close(true);
        return;
      }
      close();
      song = target;
      anchor = button;
      anchorRect = button.getBoundingClientRect();
      popup.setAttribute(
        'aria-label',
        t('playlists.forSong', { song: [target.artist, target.title].filter(Boolean).join(' – ') }),
      );
      panel.reset();
      panel.render();
      popup.classList.add('show');
      button.setAttribute('aria-expanded', 'true');
      place();
      /** @type {HTMLElement | null} */ (popup.querySelector('input'))?.focus();
    },

    /** Contenu à jour (playlists rechargées, changement de langue). */
    refresh() {
      if (isOpen()) panel.render();
    },
  };
}
