// @ts-check
/**
 * Choix de la langue dans le menu principal (Paramètres) : une entrée par langue, avec son
 * drapeau, la langue en cours cochée.
 * @module languageSelector
 */
import {
  getLanguage,
  LANGUAGE_NAMES,
  onLanguageChange,
  SUPPORTED_LANGUAGES,
  setLanguage,
} from './i18n.js';

const ICONS = '/img/vendor/bootstrap-icons/icons.svg';

/**
 * Remplit l'élément avec une entrée par langue et branche le changement.
 * @param {HTMLElement} container  Élément du menu (<li>) qui reçoit les entrées.
 */
export function initLanguageMenu(container) {
  function render() {
    const current = getLanguage();
    container.replaceChildren(
      ...SUPPORTED_LANGUAGES.map((code) => {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'dropdown-item d-flex align-items-center gap-2';
        button.lang = code;
        button.setAttribute('aria-pressed', String(code === current));
        const flag = document.createElement('img');
        flag.src = `/img/flags/${code}.svg`;
        flag.alt = '';
        flag.width = 18;
        flag.height = 12;
        const name = document.createElement('span');
        name.textContent = LANGUAGE_NAMES[/** @type {keyof typeof LANGUAGE_NAMES} */ (code)];
        button.append(flag, name);
        if (code === current) {
          const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
          svg.setAttribute('class', 'bi ms-auto');
          svg.setAttribute('aria-hidden', 'true');
          const use = document.createElementNS('http://www.w3.org/2000/svg', 'use');
          use.setAttribute('href', `${ICONS}#check2`);
          svg.append(use);
          button.append(svg);
        }
        button.addEventListener('click', () => {
          if (code !== getLanguage()) setLanguage(code).catch(console.error);
        });
        return button;
      }),
    );
  }
  render();
  onLanguageChange(render);
}
