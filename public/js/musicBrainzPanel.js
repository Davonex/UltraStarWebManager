// @ts-check
/**
 * Fenêtre « MusicBrainz · Discogs », ouverte par le bouton à côté du titre « Informations » de la
 * fenêtre info (niveau écriture). Elle remplace un moment la fenêtre info (Bootstrap
 * n'empile pas les fenêtres), qui se rouvre à la fermeture.
 *
 * 1. Recherche par artiste et titre dès l'ouverture → liste des enregistrements trouvés ;
 * 2. l'utilisateur choisit le bon → artiste et titre (écriture exacte de MusicBrainz), année,
 *    langues et genres proposés, à côté des valeurs actuelles ;
 * 3. il coche ce qui lui convient → seules ces valeurs remplacent #ARTIST, #TITLE, #YEAR,
 *    #LANGUAGE, #GENRE (PATCH /headers : sauvegarde datée, encodage conservé ; artiste et
 *    titre suivis par les autres .txt du dossier et les playlists). Artiste et titre ne sont
 *    jamais cochés d'office.
 *
 * Deux sources au choix (boutons en haut, dernier choix retenu dans le navigateur) :
 * - MusicBrainz : langue des paroles, mais année parfois celle d'une compilation ;
 * - Discogs : année de première sortie (master), styles et genres ; pas de langue ;
 *   demande DISCOGS_TOKEN dans le .env.
 *
 * @module musicBrainzPanel
 */
import {
  ApiError,
  coverPreviewUrl,
  coverUrl,
  getDiscogsSuggestion,
  getMusicBrainzSuggestion,
  searchDiscogs,
  searchMusicBrainz,
  setSongCover,
  updateSongHeaders,
} from './api.js';
import { t } from './i18n.js';
import { sourceLogo } from './sourceLogos.js';

/** @typedef {import('./api.js').Song} Song */
/** @typedef {import('./api.js').MbCandidate} MbCandidate */
/** @typedef {import('./api.js').MbSuggestion} MbSuggestion */
/** @typedef {'searching' | 'candidates' | 'loading' | 'suggestion' | 'saving' | 'failed'} Phase */

const ICONS = '/img/vendor/bootstrap-icons/icons.svg';

/** @typedef {'musicbrainz' | 'discogs'} Source */

/** Sources : nom affiché, appels d'API et lien vers la fiche. */
const SOURCES = Object.freeze({
  musicbrainz: {
    name: 'MusicBrainz',
    search: searchMusicBrainz,
    suggest: getMusicBrainzSuggestion,
    /** @param {string} id */
    url: (id) => `https://musicbrainz.org/recording/${encodeURIComponent(id)}`,
  },
  discogs: {
    name: 'Discogs',
    search: searchDiscogs,
    suggest: getDiscogsSuggestion,
    /** « master:123 » → https://www.discogs.com/master/123. @param {string} id */
    url: (id) => {
      const [type, number] = id.split(':');
      return `https://www.discogs.com/${type === 'release' ? 'release' : 'master'}/${encodeURIComponent(number ?? '')}`;
    },
  },
});

/** Clé du dernier choix de source (préférence de ce navigateur). */
const SOURCE_KEY = 'usm.lookupSource';

/** @returns {Source} */
function savedSource() {
  try {
    return globalThis.localStorage?.getItem(SOURCE_KEY) === 'discogs' ? 'discogs' : 'musicbrainz';
  } catch {
    return 'musicbrainz';
  }
}

/** @param {Source} source */
function saveSource(source) {
  try {
    globalThis.localStorage?.setItem(SOURCE_KEY, source);
  } catch {
    // stockage indisponible : le choix n'est simplement pas retenu
  }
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

/** @param {string} name */
function icon(name) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('class', 'bi me-1');
  svg.setAttribute('aria-hidden', 'true');
  const use = document.createElementNS('http://www.w3.org/2000/svg', 'use');
  use.setAttribute('href', `${ICONS}#${name}`);
  svg.append(use);
  return svg;
}

/**
 * @param {string} label
 * @param {string} className
 * @param {() => void} onClick
 * @param {string} [iconName]
 */
function button(label, className, onClick, iconName) {
  const node = /** @type {HTMLButtonElement} */ (el('button', `btn btn-sm ${className}`));
  node.type = 'button';
  if (iconName) node.append(icon(iconName));
  node.append(label);
  node.addEventListener('click', onClick);
  return node;
}

/** @param {unknown} error */
function errorText(error) {
  if (!(error instanceof ApiError)) return t('errors.NETWORK_ERROR');
  const key = `errors.${error.code}`;
  const text = t(key, error.params);
  return text === key ? error.message : text;
}

/**
 * @param {object} options
 * @param {HTMLElement} options.modal  Fenêtre #musicbrainz-modal (.modal Bootstrap).
 * @param {(song: Song, applied: Applied | null) => void} options.onClosed
 *   À la fermeture : la chanson (à jour si des valeurs ont été appliquées) et le résultat.
 */
/**
 * @typedef {{ backup: string | null, coverBackup?: string | null,
 *   related?: { updated: { txtFile: string }[], failed: { txtFile: string }[] },
 *   playlists?: { updated: { file: string }[], failed: { file: string }[] } }} Applied
 */

export function createMusicBrainzDialog({ modal, onClosed }) {
  const body = /** @type {HTMLElement} */ (modal.querySelector('.modal-body'));
  const subtitle = /** @type {HTMLElement} */ (modal.querySelector('.mb-subtitle'));
  const bootstrapModal = /** @type {any} */ (globalThis).bootstrap.Modal.getOrCreateInstance(modal);

  /**
   * @type {{
   *   phase: Phase,
   *   source: Source,
   *   song: Song | null,
   *   candidates: MbCandidate[],
   *   chosen: MbCandidate | null,
   *   suggestion: MbSuggestion | null,
   *   pick: { artist: boolean, title: boolean, year: boolean, cover: boolean,
   *     languages: Set<string>, genres: Set<string> },
   *   error: string | null,
   *   applied: Applied | null,
   * }}
   */
  const state = {
    phase: 'searching',
    source: savedSource(),
    song: null,
    candidates: [],
    chosen: null,
    suggestion: null,
    pick: {
      artist: false,
      title: false,
      year: false,
      cover: false,
      languages: new Set(),
      genres: new Set(),
    },
    error: null,
    applied: null,
  };

  modal.addEventListener('hidden.bs.modal', () => {
    if (state.song) onClosed(state.song, state.applied);
  });

  const close = () => bootstrapModal.hide();

  async function search() {
    const song = state.song;
    if (!song) return;
    Object.assign(state, { phase: 'searching', error: null, candidates: [] });
    render();
    try {
      const source = state.source;
      const { data } = await SOURCES[source].search(song.id);
      if (state.song !== song || state.source !== source) return;
      Object.assign(state, { phase: 'candidates', candidates: data.candidates });
    } catch (error) {
      Object.assign(state, { phase: 'failed', error: errorText(error) });
    }
    render();
  }

  /** @param {MbCandidate} candidate */
  async function choose(candidate) {
    const song = state.song;
    if (!song) return;
    Object.assign(state, { phase: 'loading', chosen: candidate, error: null });
    render();
    try {
      const { data } = await SOURCES[state.source].suggest(song.id, candidate);
      if (state.song !== song || state.chosen !== candidate) return;
      const suggestion = data.suggestion;
      // Coché d'office seulement ce qui manque dans la chanson.
      const firstLanguage = suggestion.languages[0]?.name;
      const firstGenre = suggestion.genres[0];
      state.pick = {
        artist: false, // jamais coché d'office : renomme aussi dans les playlists
        title: false,
        year: song.year === null && suggestion.year !== null,
        // Pochette : cochée d'office seulement si la chanson n'en a pas.
        cover: !song.files.cover && Boolean(suggestion.cover),
        languages: new Set(song.languages.length === 0 && firstLanguage ? [firstLanguage] : []),
        genres: new Set(song.genres.length === 0 && firstGenre ? [firstGenre] : []),
      };
      Object.assign(state, { phase: 'suggestion', suggestion });
    } catch (error) {
      Object.assign(state, { phase: 'candidates', error: errorText(error) });
    }
    render();
  }

  /** Valeurs cochées, au format des en-têtes. */
  function pickedValues() {
    const { suggestion, pick } = state;
    /** @type {Record<string, string>} */
    const values = {};
    if (!suggestion) return values;
    const song = state.song;
    if (pick.artist && suggestion.artist && suggestion.artist !== song?.artist) {
      values.ARTIST = suggestion.artist;
    }
    if (pick.title && suggestion.title && suggestion.title !== song?.title) {
      values.TITLE = suggestion.title;
    }
    if (pick.year && suggestion.year !== null) values.YEAR = String(suggestion.year);
    const languages = suggestion.languages.map((l) => l.name).filter((n) => pick.languages.has(n));
    if (languages.length > 0) values.LANGUAGE = languages.join(', ');
    const genres = suggestion.genres.filter((g) => pick.genres.has(g));
    if (genres.length > 0) values.GENRE = genres.join(', ');
    return values;
  }

  /** Pochette cochée (adresse), ou null. */
  const pickedCover = () => (state.pick.cover && state.suggestion?.cover?.url) || null;

  async function apply() {
    const song = state.song;
    const values = pickedValues();
    const cover = pickedCover();
    if (!song || (Object.keys(values).length === 0 && !cover)) return;
    state.phase = 'saving';
    render();
    try {
      /** @type {Applied} */
      let applied = { backup: null };
      let current = song;
      if (Object.keys(values).length > 0) {
        const { data } = await updateSongHeaders(song.id, {
          values,
          expectedModifiedAt: song.modifiedAt,
        });
        current = data.song;
        applied = { backup: data.backup, related: data.related, playlists: data.playlists };
      }
      // Pochette après les en-têtes : son nom suit l'artiste et le titre éventuellement corrigés.
      if (cover) {
        const { data } = await setSongCover(current.id, {
          url: cover,
          expectedModifiedAt: current.modifiedAt,
        });
        current = data.song;
        applied = {
          ...applied,
          backup: applied.backup ?? data.backup,
          coverBackup: data.coverBackup,
        };
      }
      state.song = current;
      state.applied = applied;
      close(); // la fenêtre info se rouvre avec le message de réussite
    } catch (error) {
      Object.assign(state, { phase: 'suggestion', error: errorText(error) });
      render();
    }
  }

  /**
   * Case à cocher avec son libellé.
   * @param {string} label
   * @param {boolean} checked
   * @param {(checked: boolean) => void} onChange
   */
  function checkbox(label, checked, onChange) {
    const wrap = el('label', 'form-check form-check-inline mb-0');
    const input = /** @type {HTMLInputElement} */ (el('input', 'form-check-input'));
    input.type = 'checkbox';
    input.checked = checked;
    input.disabled = state.phase === 'saving';
    input.addEventListener('change', () => {
      onChange(input.checked);
      render();
    });
    wrap.append(input, el('span', 'form-check-label', label));
    return wrap;
  }

  /**
   * Ligne « champ : valeur actuelle → propositions ».
   * @param {string} label
   * @param {string | Node} currentValue  Texte, ou miniature pour la pochette.
   * @param {Node[]} proposals
   */
  function row(label, currentValue, proposals) {
    const tr = el('tr');
    const th = el('th', 'fw-semibold', label);
    th.setAttribute('scope', 'row');
    const now = el('td', 'text-body-secondary');
    now.append(currentValue || '—');
    const next = el('td');
    if (proposals.length === 0) {
      next.append(el('span', 'text-body-secondary', t('musicbrainz.nothing')));
    } else {
      next.append(...proposals);
    }
    tr.append(th, now, next);
    return tr;
  }

  /**
   * Miniature d'une pochette.
   * @param {string | null} src
   * @param {string} alt
   */
  function thumbnail(src, alt) {
    if (!src) return el('span', 'text-body-secondary', t('musicbrainz.noCover'));
    const img = /** @type {HTMLImageElement} */ (el('img', 'mb-cover rounded'));
    img.src = src;
    img.alt = alt;
    img.loading = 'lazy';
    return img;
  }

  /**
   * Pochette actuelle et proposée (case à cocher, dimensions si connues).
   * @returns {Node[]}
   */
  function coverProposal() {
    const { song, suggestion, pick } = state;
    if (!song || !suggestion?.cover) return [];
    const { url, width, height } = suggestion.cover;
    const label = width && height ? `${width} × ${height}` : t('musicbrainz.coverProposed');
    const proposed = el('div', 'd-flex flex-column align-items-start gap-1');
    proposed.append(
      thumbnail(coverPreviewUrl(url), SOURCES[state.source].name),
      checkbox(label, pick.cover, (on) => {
        pick.cover = on;
      }),
    );
    return [proposed];
  }

  /** @returns {Node[]} */
  function renderSuggestion() {
    const { song, suggestion, chosen, pick } = state;
    if (!song || !suggestion || !chosen) return [];
    const source = el('p', 'small mb-2');
    const link = /** @type {HTMLAnchorElement} */ (
      el('a', '', `${chosen.artist} – ${chosen.title}`)
    );
    link.href = SOURCES[state.source].url(chosen.id);
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.append(' ', icon('box-arrow-up-right'));
    source.append(t('musicbrainz.source'), ' ', link);

    const table = el('table', 'table table-sm align-middle mb-2 mb-table');
    const head = el('thead');
    const headRow = el('tr');
    for (const text of ['', t('musicbrainz.current'), SOURCES[state.source].name]) {
      const th = el('th', 'small text-body-secondary fw-normal', text);
      th.setAttribute('scope', 'col');
      headRow.append(th);
    }
    head.append(headRow);
    const rows = el('tbody');
    /**
     * Artiste ou titre : case à cocher seulement si l'écriture diffère.
     * @param {string | null} proposed
     * @param {string | null} currentValue
     * @param {'artist' | 'title'} key
     */
    const identity = (proposed, currentValue, key) => {
      if (!proposed) return [];
      if (proposed === currentValue)
        return [el('span', 'text-body-secondary', t('musicbrainz.same'))];
      return [
        checkbox(proposed, pick[key], (on) => {
          pick[key] = on;
        }),
      ];
    };
    rows.append(
      row(
        t('details.artist'),
        song.artist ?? '',
        identity(suggestion.artist, song.artist, 'artist'),
      ),
      row(
        t('details.songTitle'),
        song.title ?? '',
        identity(suggestion.title, song.title, 'title'),
      ),
      row(
        t('details.year'),
        song.year ? String(song.year) : '',
        suggestion.year === null
          ? []
          : [
              checkbox(String(suggestion.year), pick.year, (on) => {
                pick.year = on;
              }),
            ],
      ),
      row(
        t('musicbrainz.cover'),
        thumbnail(coverUrl(song), t('musicbrainz.current')),
        coverProposal(),
      ),
      row(
        t('filters.language'),
        song.languages.join(', '),
        // Discogs ne renseigne pas la langue : la ligne le dit (« aucune proposition »).
        suggestion.languages.map((l) =>
          checkbox(l.name, pick.languages.has(l.name), (on) => {
            if (on) pick.languages.add(l.name);
            else pick.languages.delete(l.name);
          }),
        ),
      ),
      row(
        t('filters.genre'),
        song.genres.join(', '),
        suggestion.genres.map((g) =>
          checkbox(g, pick.genres.has(g), (on) => {
            if (on) pick.genres.add(g);
            else pick.genres.delete(g);
          }),
        ),
      ),
    );
    table.append(head, rows);

    const count = Object.keys(pickedValues()).length + (pickedCover() ? 1 : 0);
    const actions = el('div', 'd-flex flex-wrap gap-2');
    const applyButton = button(t('musicbrainz.apply', { count }), 'btn-primary', apply, 'check2');
    applyButton.disabled = count === 0 || state.phase === 'saving';
    actions.append(
      applyButton,
      button(t('musicbrainz.otherResult'), 'btn-outline-secondary', () => {
        Object.assign(state, { phase: 'candidates', suggestion: null, error: null });
        render();
      }),
      button(t('musicbrainz.cancel'), 'btn-outline-secondary', close),
    );
    const notes = [el('p', 'small text-body-secondary mb-2', t('musicbrainz.hint'))];
    if (pick.artist || pick.title) {
      notes.push(el('p', 'small text-body-secondary mb-2', t('edit.identityHint')));
    }
    return [source, table, ...notes, actions];
  }

  /** @returns {Node[]} */
  function renderCandidates() {
    if (state.candidates.length === 0) {
      return [
        el('p', 'small mb-2', t('musicbrainz.noResult', { source: SOURCES[state.source].name })),
        button(t('musicbrainz.cancel'), 'btn-outline-secondary', close),
      ];
    }
    const list = el('div', 'list-group mb-2');
    for (const candidate of state.candidates) {
      const item = /** @type {HTMLButtonElement} */ (
        el('button', 'list-group-item list-group-item-action')
      );
      item.type = 'button';
      item.disabled = state.phase === 'loading';
      item.append(el('span', 'd-block', `${candidate.artist} – ${candidate.title}`));
      const meta = [
        candidate.album,
        candidate.year,
        candidate.score === undefined ? null : t('musicbrainz.score', { score: candidate.score }),
      ]
        .filter((v) => v !== null && v !== '')
        .join(' · ');
      item.append(el('small', 'text-body-secondary', meta));
      if (state.phase === 'loading' && state.chosen === candidate) item.classList.add('active');
      item.addEventListener('click', () => choose(candidate));
      list.append(item);
    }
    const hint = state.phase === 'loading' ? 'musicbrainz.loading' : 'musicbrainz.choose';
    return [
      el('p', 'small mb-2', t(hint)),
      list,
      button(t('musicbrainz.cancel'), 'btn-outline-secondary', close),
    ];
  }

  /**
   * Boutons « MusicBrainz | Discogs » : changer de source relance la recherche.
   * @returns {HTMLElement}
   */
  function sourceSwitch() {
    const group = el('div', 'btn-group btn-group-sm mb-3');
    group.setAttribute('role', 'group');
    group.setAttribute('aria-label', t('lookup.source'));
    const busy = ['searching', 'loading', 'saving'].includes(state.phase);
    for (const source of /** @type {Source[]} */ (['musicbrainz', 'discogs'])) {
      const active = state.source === source;
      const node = button(
        '',
        `${active ? 'btn-primary' : 'btn-outline-primary'} d-inline-flex align-items-center gap-1`,
        () => {
          if (active) return;
          state.source = source;
          saveSource(source);
          Object.assign(state, { chosen: null, suggestion: null });
          search();
        },
      );
      // Logo + nom ; sur téléphone, le logo seul (nom dans l'aria-label et l'infobulle).
      node.append(sourceLogo(source), el('span', 'd-none d-sm-inline', SOURCES[source].name));
      node.title = SOURCES[source].name;
      node.setAttribute('aria-label', SOURCES[source].name);
      node.disabled = busy && !active;
      node.setAttribute('aria-pressed', String(active));
      group.append(node);
    }
    return group;
  }

  function render() {
    const song = state.song;
    // « Titre – Interprètes », sur la ligne du titre de la fenêtre.
    subtitle.textContent = song ? [song.title, song.artist].filter(Boolean).join(' – ') : '';
    /** @type {Node[]} */
    const content = [
      sourceSwitch(),
      el('p', 'small text-body-secondary mb-2', t(`lookup.about.${state.source}`)),
    ];
    if (state.error) {
      const alert = el('div', 'alert alert-danger py-2 small mb-2', state.error);
      alert.setAttribute('role', 'alert');
      content.push(alert);
    }
    switch (state.phase) {
      case 'searching':
        content.push(
          el('p', 'small mb-0', t('musicbrainz.searching', { source: SOURCES[state.source].name })),
        );
        break;
      case 'failed':
        content.push(
          button(t('musicbrainz.retry'), 'btn-outline-primary me-2', search, 'arrow-repeat'),
          button(t('musicbrainz.cancel'), 'btn-outline-secondary', close),
        );
        break;
      case 'candidates':
      case 'loading':
        content.push(...renderCandidates());
        break;
      default:
        content.push(...renderSuggestion());
    }
    body.replaceChildren(...content);
  }

  return {
    /**
     * Ouvre la fenêtre et lance la recherche.
     * @param {Song} song
     */
    open(song) {
      Object.assign(state, {
        phase: 'searching',
        song,
        candidates: [],
        chosen: null,
        suggestion: null,
        error: null,
        applied: null,
      });
      render();
      bootstrapModal.show();
      search();
    },

    /** Retraduit (changement de langue). */
    refresh() {
      if (state.song) render();
    },
  };
}
