// @ts-check
/**
 * Onglet « Doublons » des corrections en masse : chansons présentes plusieurs fois dans la
 * bibliothèque (même artiste et même titre, voir songDuplicates.js).
 *
 * RAPPORT SEULEMENT : rien n'est modifié ni supprimé. Pour chaque chanson du groupe, les
 * informations utiles pour choisir laquelle garder (dossier, année, audio, vidéo, nombre
 * d'avertissements, passages dans UltraStar Deluxe) et un bouton « Ouvrir » vers sa fiche.
 * Le calcul se fait dans le navigateur, sur les chansons déjà chargées.
 *
 * « Comparer » : tableau côte à côte des exemplaires (le .txt de chacun est relu pour les
 * notes, l'encodage, la version…), meilleure valeur de chaque critère mise en avant, et
 * recommandation argumentée de l'exemplaire à garder (voir duplicateCompare.js).
 *
 * @module bulkDuplicatesTool
 */
import { getSongDetails } from './api.js';
import { isSideFolder, rankDuplicates } from './duplicateCompare.js';
import { getLanguage, t } from './i18n.js';
import { duplicateKey, findDuplicateSongs } from './songDuplicates.js';

/** @typedef {import('./api.js').Song} Song */
/** @typedef {import('./duplicateCompare.js').DuplicateCandidate} DuplicateCandidate */
/** @typedef {import('./duplicateCompare.js').DuplicateRanking} DuplicateRanking */

/**
 * Lignes du tableau de comparaison : libellé, critère mis en avant (ou null) et texte.
 * @type {{ label: string, criterion: string | null, text: (c: DuplicateCandidate) => string }[]}
 */
const COMPARE_ROWS = [
  {
    label: 'location',
    criterion: 'location',
    text: (c) =>
      isSideFolder(c.song.folder)
        ? `${c.song.folder} — ${t('bulk.duplicates.sideFolder')}`
        : c.song.folder,
  },
  { label: 'txt', criterion: null, text: (c) => c.song.txtFile },
  { label: 'artist', criterion: 'accents', text: (c) => c.song.artist ?? '—' },
  { label: 'songTitle', criterion: 'accents', text: (c) => c.song.title ?? '—' },
  { label: 'year', criterion: null, text: (c) => (c.song.year ? String(c.song.year) : '—') },
  { label: 'creator', criterion: null, text: (c) => c.details?.headers.CREATOR || '—' },
  {
    label: 'notes',
    criterion: 'notes',
    text: (c) =>
      c.details
        ? t('bulk.duplicates.notesValue', {
            notes: c.details.stats.notes,
            lines: c.details.stats.lineBreaks + 1,
          })
        : '?',
  },
  {
    label: 'timing',
    criterion: null,
    text: (c) =>
      c.details ? `BPM ${c.details.timing.bpm ?? '?'} · GAP ${c.details.timing.gap ?? '?'}` : '?',
  },
  {
    label: 'audioFile',
    criterion: 'audio',
    text: (c) => c.song.files.audio ?? t('bulk.duplicates.noAudio'),
  },
  {
    label: 'replayGain',
    criterion: 'replayGain',
    text: (c) => (c.song.replayGain ? t('bulk.duplicates.yes') : t('bulk.duplicates.no')),
  },
  {
    label: 'videoFile',
    criterion: 'video',
    text: (c) => {
      if (!c.song.files.video) return t('bulk.duplicates.no');
      const v = c.song.video;
      return [c.song.files.video, v?.codec, v?.height ? `${v.height}p` : null]
        .filter(Boolean)
        .join(' · ');
    },
  },
  {
    label: 'cover',
    criterion: 'cover',
    text: (c) => c.song.files.cover ?? t('bulk.duplicates.no'),
  },
  {
    label: 'background',
    criterion: 'background',
    text: (c) => c.song.files.background ?? t('bulk.duplicates.no'),
  },
  {
    label: 'format',
    criterion: 'format',
    text: (c) =>
      c.details ? `${c.details.headers.VERSION ?? '< 1.1'} · ${c.details.encoding}` : '?',
  },
  {
    label: 'warningList',
    criterion: 'warnings',
    text: (c) =>
      c.song.warnings.length === 0
        ? t('bulk.duplicates.noWarning')
        : c.song.warnings.map((w) => t(`warnings.${w.code}`, w.params ?? {})).join(' ; '),
  },
  {
    label: 'played',
    criterion: 'played',
    text: (c) =>
      c.song.timesPlayed
        ? t('bulk.duplicates.playedValue', {
            times: c.song.timesPlayed,
            score: c.song.bestScore ?? '—',
          })
        : t('bulk.duplicates.never'),
  },
  {
    label: 'inPlaylists',
    criterion: 'playlists',
    text: (c) => (c.song.playlists?.length ? c.song.playlists.join(', ') : '—'),
  },
  {
    label: 'modifiedAt',
    criterion: null,
    text: (c) => new Date(c.song.modifiedAt).toLocaleDateString(getLanguage()),
  },
];

/**
 * @param {string} tag
 * @param {string} [className]
 * @param {string} [text]
 */
function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

/** @param {string | null} file  Extension en majuscules (« MP3 »), ou null. */
const extension = (file) => (file?.includes('.') ? file.split('.').pop()?.toUpperCase() : null);

/**
 * Détails d'une chanson qui aident à choisir laquelle garder.
 * @param {Song} song
 * @returns {string}
 */
function songFacts(song) {
  const video = song.video
    ? [extension(song.files.video), song.video.height ? `${song.video.height}p` : null]
        .filter(Boolean)
        .join(' ')
    : null;
  return [
    song.year ? String(song.year) : null,
    song.files.audio
      ? t('bulk.duplicates.audio', { format: extension(song.files.audio) ?? '?' })
      : t('bulk.duplicates.noAudio'),
    video ? t('bulk.duplicates.video', { format: video }) : null,
    t('bulk.duplicates.warnings', { count: song.warnings.length }),
    song.timesPlayed ? t('bulk.duplicates.played', { count: song.timesPlayed }) : null,
    t('bulk.duplicates.modified', {
      date: new Date(song.modifiedAt).toLocaleDateString(getLanguage()),
    }),
  ]
    .filter(Boolean)
    .join(' · ');
}

/**
 * @param {object} options
 * @param {HTMLElement} options.modal  Fenêtre #bulk-modal.
 * @param {() => Song[]} options.getSongs  Chansons de la bibliothèque.
 * @param {(songId: string) => void} options.onOpenSong  Ouvre la fiche d'une chanson.
 */
export function createBulkDuplicatesTool({ modal, getSongs, onOpenSong }) {
  const tool = /** @type {HTMLElement} */ (modal.querySelector('[data-bulk-tool="duplicates"]'));
  const tab = /** @type {HTMLButtonElement} */ (modal.querySelector('#bulk-tab-duplicates'));
  /** @param {string} name */
  const part = (name) => /** @type {HTMLElement} */ (tool.querySelector(`[data-part="${name}"]`));
  const status = part('status');
  const list = part('list');

  /** Groupes du dernier calcul (null : pas encore calculé). @type {Song[][] | null} */
  let groups = null;
  /**
   * Comparaisons ouvertes, par clé de groupe : en cours de chargement, ou résultat.
   * @type {Map<string, { loading: true } | { loading: false, candidates: DuplicateCandidate[],
   *   ranking: DuplicateRanking }>}
   */
  const comparisons = new Map();

  /** @param {Song[]} group */
  const groupKey = (group) => duplicateKey(group[0]) ?? group[0].id;

  /**
   * Relit le détail de chaque exemplaire puis calcule le classement.
   * @param {Song[]} group
   */
  async function compare(group) {
    const key = groupKey(group);
    comparisons.set(key, { loading: true });
    render();
    const candidates = await Promise.all(
      group.map(async (song) => {
        try {
          const { data } = await getSongDetails(song.id);
          return { song, details: data.details };
        } catch (error) {
          console.error(error);
          return { song, details: null };
        }
      }),
    );
    comparisons.set(key, { loading: false, candidates, ranking: rankDuplicates(candidates) });
    render();
  }

  /**
   * Tableau côte à côte et recommandation.
   * @param {DuplicateCandidate[]} candidates
   * @param {DuplicateRanking} ranking
   */
  function comparisonView(candidates, ranking) {
    const view = el('div', 'mt-2');
    const wrapper = el('div', 'table-responsive');
    const table = el('table', 'table table-sm align-top small mb-2');
    const head = el('tr');
    head.append(el('th', '', ''));
    candidates.forEach((c, index) => {
      const th = el('th', 'text-break', t('bulk.duplicates.copy', { n: index + 1 }));
      th.setAttribute('scope', 'col');
      if (ranking.recommended === c.song.id) {
        th.append(' ', el('span', 'badge text-bg-success', t('bulk.duplicates.keep')));
      }
      head.append(th);
    });
    const thead = el('thead');
    thead.append(head);
    const tbody = el('tbody');
    for (const row of COMPARE_ROWS) {
      const tr = el('tr');
      const th = el(
        'th',
        'text-nowrap fw-normal text-body-secondary',
        t(`bulk.duplicates.rows.${row.label}`),
      );
      th.setAttribute('scope', 'row');
      tr.append(th);
      const best = row.criterion ? (ranking.winners[row.criterion] ?? []) : [];
      for (const c of candidates) {
        const isBest = best.includes(c.song.id);
        const td = el('td', `text-break${isBest ? ' text-success fw-semibold' : ''}`, row.text(c));
        // La couleur seule ne suffit pas (lecteur d'écran).
        if (isBest) td.append(el('span', 'visually-hidden', ` (${t('bulk.duplicates.best')})`));
        tr.append(td);
      }
      tbody.append(tr);
    }
    table.append(thead, tbody);
    wrapper.append(table);
    view.append(wrapper);

    // Recommandation et raisons.
    const verdict = el('p', 'small mb-1');
    if (ranking.recommended) {
      const index = candidates.findIndex((c) => c.song.id === ranking.recommended);
      const reasons = ranking.pros[ranking.recommended]
        .map((key) => t(`bulk.duplicates.criteria.${key}`))
        .join(', ');
      verdict.textContent = t('bulk.duplicates.recommend', { n: index + 1, reasons });
    } else {
      verdict.textContent = t('bulk.duplicates.tooClose');
    }
    view.append(
      verdict,
      el('p', 'small text-body-secondary mb-0', t('bulk.duplicates.deleteHint')),
    );
    return view;
  }

  function render() {
    if (groups === null) return;
    const songs = groups.reduce((n, group) => n + group.length, 0);
    status.textContent =
      groups.length === 0
        ? t('bulk.duplicates.none')
        : t('bulk.duplicates.found', { count: songs, groups: groups.length });
    list.replaceChildren(
      ...groups.map((group) => {
        const block = el('section', 'mb-3');
        const key = groupKey(group);
        const comparison = comparisons.get(key);
        const opened = comparison !== undefined && !comparison.loading;
        const title = el('div', 'd-flex flex-wrap align-items-center gap-2 mb-1');
        const compareButton = /** @type {HTMLButtonElement} */ (
          el(
            'button',
            'btn btn-sm btn-outline-secondary',
            t(opened ? 'bulk.duplicates.hideCompare' : 'bulk.duplicates.compare'),
          )
        );
        compareButton.type = 'button';
        compareButton.disabled = comparison?.loading === true;
        compareButton.addEventListener('click', () => {
          if (opened) {
            comparisons.delete(key);
            render();
          } else {
            compare(group);
          }
        });
        title.append(
          el(
            'h4',
            'h6 mb-0 text-break',
            t('bulk.duplicates.group', {
              song: `${group[0].artist} : ${group[0].title}`,
              copies: group.length, // pas « count » : ce n’est pas un pluriel
            }),
          ),
          compareButton,
        );
        block.append(title);
        const items = el('ul', 'list-group');
        group.forEach((song, index) => {
          const item = el('li', 'list-group-item d-flex flex-wrap align-items-center gap-2');
          const text = el('div', 'flex-grow-1 min-w-0');
          text.append(
            el(
              'div',
              'text-break',
              `${t('bulk.duplicates.copy', { n: index + 1 })} — ${song.folder}/${song.txtFile}`,
            ),
            el('div', 'small text-body-secondary', songFacts(song)),
          );
          const open = /** @type {HTMLButtonElement} */ (
            el('button', 'btn btn-sm btn-outline-primary', t('usdxLog.openSong'))
          );
          open.type = 'button';
          open.addEventListener('click', () => {
            /** @type {any} */ (globalThis).bootstrap.Modal.getOrCreateInstance(modal).hide();
            onOpenSong(song.id);
          });
          item.append(text, open);
          items.append(item);
        });
        block.append(items);
        if (comparison?.loading) {
          block.append(
            el('p', 'small text-body-secondary mt-2 mb-0', t('bulk.duplicates.loading')),
          );
        } else if (comparison) {
          block.append(comparisonView(comparison.candidates, comparison.ranking));
        }
        return block;
      }),
    );
  }

  /** Recalcule les groupes (chansons déjà chargées : immédiat). */
  function refreshGroups() {
    groups = findDuplicateSongs(getSongs());
    // Comparaisons des groupes disparus (chanson supprimée ou renommée) : oubliées.
    const keys = new Set(groups.map(groupKey));
    for (const key of comparisons.keys()) if (!keys.has(key)) comparisons.delete(key);
    render();
  }

  tab.addEventListener('shown.bs.tab', refreshGroups);
  modal.addEventListener('shown.bs.modal', () => {
    if (tab.classList.contains('active')) refreshGroups();
  });

  return {
    /** Re-rendu des textes dynamiques (changement de langue). */
    refresh: () => render(),
  };
}
