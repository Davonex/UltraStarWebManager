// @ts-check
/**
 * Logo d'une source d'informations en ligne (MusicBrainz, Discogs).
 *
 * Les logos officiels ne sont pas fournis avec le projet (marques de leurs propriétaires) :
 * l'utilisateur peut déposer `musicbrainz.png` et `discogs.png` dans public/img/sources/.
 * Sans fichier, une icône générique du sprite Bootstrap Icons les remplace.
 *
 * @module sourceLogos
 */

const ICONS = '/img/vendor/bootstrap-icons/icons.svg';

/** @typedef {'musicbrainz' | 'discogs'} Source */

/** Icône de remplacement par source. */
const FALLBACK_ICONS = Object.freeze({ musicbrainz: 'database', discogs: 'vinyl' });

/** Logos absents (déjà essayés) : on ne redemande pas le fichier à chaque affichage. */
const missing = new Set();

/**
 * @param {Source} source
 * @returns {SVGSVGElement}
 */
function fallbackIcon(source) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('class', 'bi source-logo');
  svg.setAttribute('aria-hidden', 'true');
  const use = document.createElementNS('http://www.w3.org/2000/svg', 'use');
  use.setAttribute('href', `${ICONS}#${FALLBACK_ICONS[source]}`);
  svg.append(use);
  return svg;
}

/**
 * Logo de la source (image décorative : le nom est donné par le texte ou l'aria-label).
 * @param {Source} source
 * @returns {Element}
 */
export function sourceLogo(source) {
  if (missing.has(source)) return fallbackIcon(source);
  const img = document.createElement('img');
  img.className = 'source-logo';
  img.src = `/img/sources/${source}.png`;
  img.alt = '';
  img.addEventListener('error', () => {
    missing.add(source);
    img.replaceWith(fallbackIcon(source));
  });
  return img;
}
