// @ts-check
/**
 * Fenêtre « Inviter des amis » : QR code de l'adresse réseau du serveur, à scanner avec un
 * téléphone. Les adresses viennent du serveur (le navigateur de l'hôte peut être sur
 * 127.0.0.1) ; elles sont relues à chaque ouverture (Wi-Fi changé entre-temps…).
 *
 * @module inviteView
 */
import { getNetworkAddresses } from './api.js';
import { t } from './i18n.js';
import { encodeQr } from './qrCode.js';

/** @typedef {import('./api.js').NetworkAddresses} NetworkAddresses */

const SVG_NS = 'http://www.w3.org/2000/svg';
/** Marge claire autour du code, en modules (4 exigés par la norme). */
const QUIET_ZONE = 4;

/**
 * Dessine le QR code en SVG : un fond blanc et un seul tracé noir (contraste maximal, même en
 * thème sombre).
 * @param {string} text
 * @returns {SVGSVGElement}
 * @throws {RangeError} Si le texte est trop long pour un QR code.
 */
function createQrSvg(text) {
  const matrix = encodeQr(text);
  const size = matrix.length + 2 * QUIET_ZONE;
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', `0 0 ${size} ${size}`);
  svg.setAttribute('shape-rendering', 'crispEdges');
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', t('invite.qrLabel', { url: text }));
  const background = document.createElementNS(SVG_NS, 'rect');
  background.setAttribute('width', String(size));
  background.setAttribute('height', String(size));
  background.setAttribute('fill', '#fff');
  const path = document.createElementNS(SVG_NS, 'path');
  const commands = [];
  matrix.forEach((row, y) => {
    row.forEach((isDark, x) => {
      if (isDark) commands.push(`M${x + QUIET_ZONE} ${y + QUIET_ZONE}h1v1h-1z`);
    });
  });
  path.setAttribute('d', commands.join(''));
  path.setAttribute('fill', '#000');
  svg.append(background, path);
  return svg;
}

/**
 * @param {object} elements
 * @param {HTMLElement} elements.modal
 * @returns {{ refresh: () => void }}
 */
export function createInviteView({ modal }) {
  const part = (/** @type {string} */ name) =>
    /** @type {HTMLElement} */ (modal.querySelector(`[data-part="${name}"]`));
  const invite = part('invite');
  const qr = part('qr');
  const select = /** @type {HTMLSelectElement} */ (part('address-select'));
  const address = part('address');
  const keyNeeded = part('key-needed');
  const message = part('message');

  /** @type {NetworkAddresses | null} */
  let addresses = null;
  let hasLoadError = false;
  /** @type {string | null} */
  let selectedUrl = null;

  /** @param {string | null} text  Message à la place du QR code (null : QR code). */
  function showMessage(text) {
    message.textContent = text ?? '';
    message.hidden = text === null;
    invite.hidden = text !== null;
  }

  /** @param {string[]} urls */
  function renderSelect(urls) {
    select.hidden = urls.length < 2;
    select.replaceChildren(
      ...urls.map((url) => {
        const option = document.createElement('option');
        option.value = url;
        option.textContent = url;
        return option;
      }),
    );
    select.value = /** @type {string} */ (selectedUrl);
  }

  /** @param {string} url */
  function renderQr(url) {
    try {
      qr.replaceChildren(createQrSvg(url));
    } catch (error) {
      if (!(error instanceof RangeError)) throw error;
      showMessage(t('invite.tooLong'));
      return;
    }
    address.textContent = url;
    showMessage(null);
  }

  function render() {
    if (hasLoadError) return showMessage(t('invite.loadError'));
    if (!addresses) return showMessage(null);
    if (!addresses.isOpen) return showMessage(t('invite.closed'));
    const { urls } = addresses;
    if (urls.length === 0) return showMessage(t('invite.noAddress'));
    if (!selectedUrl || !urls.includes(selectedUrl)) selectedUrl = urls[0];
    keyNeeded.hidden = addresses.publicRead;
    renderSelect(urls);
    renderQr(selectedUrl);
  }

  async function load() {
    try {
      ({ data: addresses } = await getNetworkAddresses());
      hasLoadError = false;
    } catch {
      hasLoadError = true;
    }
    render();
  }

  modal.addEventListener('show.bs.modal', load);
  select.addEventListener('change', () => {
    selectedUrl = select.value;
    render();
  });

  return {
    /** Re-rendu après un changement de langue. */
    refresh: render,
  };
}
