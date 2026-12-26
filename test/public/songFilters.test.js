// @ts-check
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  ANY_WARNING,
  criteriaFromParams,
  criteriaToParams,
  defaultCriteria,
  facetOptions,
  filterSongs,
  hasActiveFilter,
  normalizeText,
  sortSongs,
  toggleFacetValue,
  warningMessageKey,
  warningType,
} from '../../public/js/songFilters.js';

/**
 * @param {Partial<import('../../public/js/api.js').Song>} overrides
 * @returns {import('../../public/js/api.js').Song}
 */
const song = (overrides) => ({
  id: overrides.title ?? 'x',
  folder: '',
  txtFile: '',
  video: null,
  title: null,
  artist: null,
  year: null,
  decade: null,
  genres: [],
  languages: [],
  editions: [],
  creators: [],
  tags: [],
  isDuet: false,
  hasInstrumental: false,
  previewStart: null,
  previewSource: null,
  videoGap: 0,
  files: { audio: null, cover: null, background: null, video: null },
  warnings: [],
  modifiedAt: 0,
  ...overrides,
});

const SONGS = [
  song({
    title: 'Rétine',
    artist: 'Amir',
    year: 2021,
    decade: 2020,
    genres: ['Variété'],
    languages: ['French'],
    editions: ['Amir'],
    tags: ['Love Songs'],
    hasInstrumental: true,
    modifiedAt: 3,
  }),
  song({
    title: 'Zen',
    artist: 'Zazie',
    year: 1995,
    decade: 1990,
    genres: ['Pop', 'variete'],
    languages: ['French'],
    editions: ['Années 90'],
    tags: ['Love Songs', '90s'],
    modifiedAt: 1,
  }),
  song({
    title: 'Idées noires',
    artist: 'Bernard Lavilliers & Nicoletta',
    year: 1983,
    decade: 1980,
    isDuet: true,
    genres: ['Other'],
    languages: ['French'],
    modifiedAt: 2,
  }),
  song({
    title: 'Wonderwall',
    artist: 'Oasis',
    year: 1995,
    decade: 1990,
    genres: ['Rock'],
    languages: ['English'],
    editions: ['Années 90'],
    tags: ['90s'],
  }),
  song({ title: 'Sans année', artist: 'amir' }),
];
/** @param {Partial<import('../../public/js/songFilters.js').FilterCriteria>} c */
const criteria = (c) => ({ ...defaultCriteria(), ...c });
/** @param {import('../../public/js/api.js').Song[]} list */
const titles = (list) => list.map((s) => s.title);

describe('normalizeText', () => {
  it('supprime accents, casse et espaces superflus', () => {
    assert.equal(normalizeText('  Idées   NOIRES '), 'idees noires');
    assert.equal(normalizeText(null), '');
  });

  it('unifie les variantes d’apostrophe', () => {
    for (const variant of ['’', '‘', 'ʼ', '′', '´', '`']) {
      assert.equal(normalizeText(`Can${variant}t`), "can't", variant);
    }
  });
});

describe('filterSongs', () => {
  it('recherche sur artiste et titre, sans accents, tous les mots', () => {
    assert.deepEqual(titles(filterSongs(SONGS, criteria({ q: 'retine' }))), ['Rétine']);
    assert.deepEqual(titles(filterSongs(SONGS, criteria({ q: 'nicoletta idees' }))), [
      'Idées noires',
    ]);
    assert.deepEqual(titles(filterSongs(SONGS, criteria({ q: 'zen amir' }))), []);
  });

  it('recherche sans distinguer apostrophe droite et typographique', () => {
    const typographic = { ...SONGS[0], artist: 'Macklemore', title: 'Can’t Hold Us' };
    const straight = { ...SONGS[0], artist: 'Queen', title: "Don't Stop Me Now" };
    const songs = [typographic, straight];
    assert.deepEqual(titles(filterSongs(songs, criteria({ q: "can't more" }))), ['Can’t Hold Us']);
    assert.deepEqual(titles(filterSongs(songs, criteria({ q: 'don’t' }))), ["Don't Stop Me Now"]);
  });

  it('plusieurs valeurs d’une facette : OU', () => {
    assert.deepEqual(titles(filterSongs(SONGS, criteria({ decade: ['1990', '1980'] }))), [
      'Zen',
      'Idées noires',
      'Wonderwall',
    ]);
    assert.deepEqual(
      titles(filterSongs(SONGS, criteria({ language: ['english', 'French'] }))).length,
      4,
    );
  });

  it('facettes différentes : ET', () => {
    assert.deepEqual(
      titles(filterSongs(SONGS, criteria({ decade: ['1990'], language: ['French'] }))),
      ['Zen'],
    );
  });

  it('édition, tags, genre et duo, sans tenir compte de la casse ni des accents', () => {
    assert.deepEqual(titles(filterSongs(SONGS, criteria({ edition: ['annees 90'] }))), [
      'Zen',
      'Wonderwall',
    ]);
    assert.deepEqual(titles(filterSongs(SONGS, criteria({ tag: ['love songs'] }))), [
      'Rétine',
      'Zen',
    ]);
    assert.deepEqual(titles(filterSongs(SONGS, criteria({ tag: ['90s'], edition: ['Amir'] }))), []);
    assert.deepEqual(titles(filterSongs(SONGS, criteria({ genre: ['Variété'] }))), [
      'Rétine',
      'Zen',
    ]);
    assert.deepEqual(titles(filterSongs(SONGS, criteria({ duet: true }))), ['Idées noires']);
  });

  it('garde seulement les chansons avec piste instrumentale', () => {
    assert.deepEqual(titles(filterSongs(SONGS, criteria({ instrumental: true }))), ['Rétine']);
  });
});

describe('filtre « avertissements » par type', () => {
  const abimee = song({
    title: 'Abîmée',
    warnings: [
      { code: 'MISSING_END', message: 'Missing end line "E"' },
      { code: 'MISSING_HEADER', message: '', params: { header: 'YEAR' } },
    ],
  });
  const sansFichier = song({
    title: 'Sans fichier',
    warnings: [{ code: 'MISSING_FILE', message: '', params: { kind: 'video', file: 'v.mp4' } }],
  });
  const list = [...SONGS, abimee, sansFichier];

  it('type d’un avertissement : code, précisé pour les en-têtes et fichiers', () => {
    assert.equal(warningType(abimee.warnings[0]), 'MISSING_END');
    assert.equal(warningType(abimee.warnings[1]), 'MISSING_HEADER:YEAR');
    assert.equal(warningType(sansFichier.warnings[0]), 'MISSING_FILE:video');
    // Tous les avertissements de nommage dans une seule catégorie
    for (const code of ['NAMING_FOLDER', 'NAMING_TXT', 'NAMING_COVER']) {
      assert.equal(warningType({ code, message: '', params: {} }), 'NAMING');
    }
  });

  it('« Tous » garde toute chanson avec avertissement ; un type, seulement celles-là', () => {
    assert.deepEqual(titles(filterSongs(list, criteria({ warning: [ANY_WARNING] }))), [
      'Abîmée',
      'Sans fichier',
    ]);
    assert.deepEqual(titles(filterSongs(list, criteria({ warning: ['MISSING_HEADER:YEAR'] }))), [
      'Abîmée',
    ]);
    assert.deepEqual(
      titles(filterSongs(list, criteria({ warning: ['MISSING_END', 'MISSING_FILE:video'] }))),
      ['Abîmée', 'Sans fichier'],
    );
    assert.equal(hasActiveFilter(criteria({ warning: [ANY_WARNING] })), true);
  });

  it('options : « Tous » en tête, puis chaque type avec son nombre de chansons', () => {
    const options = facetOptions(list, criteria({}), 'warning', 'fr').map(
      (o) => `${o.value}:${o.count}`,
    );
    assert.equal(options[0], '*:2');
    assert.deepEqual(options.slice(1).sort(), [
      'MISSING_END:1',
      'MISSING_FILE:video:1',
      'MISSING_HEADER:YEAR:1',
    ]);
  });

  it('gardé dans l’URL, et ancien lien « ?warnings=1 » compris', () => {
    const params = criteriaToParams(criteria({ warning: ['MISSING_HEADER:YEAR'] }));
    assert.equal(params.toString(), 'warning=MISSING_HEADER%3AYEAR');
    assert.deepEqual(criteriaFromParams(params).warning, ['MISSING_HEADER:YEAR']);
    assert.deepEqual(criteriaFromParams(new URLSearchParams('warnings=1')).warning, [ANY_WARNING]);
    assert.deepEqual(
      criteriaFromParams(new URLSearchParams('warning=NAMING_COVER&warning=NAMING_TXT')).warning,
      ['NAMING'],
    );
  });
});

describe('facetOptions — valeurs et compteurs', () => {
  it('langues triées par nombre de chansons', () => {
    assert.deepEqual(facetOptions(SONGS, defaultCriteria(), 'language', 'fr'), [
      { value: 'French', count: 3, selected: false },
      { value: 'English', count: 1, selected: false },
    ]);
  });

  it('décennies par ordre décroissant', () => {
    assert.deepEqual(
      facetOptions(SONGS, defaultCriteria(), 'decade', 'fr').map((o) => o.value),
      ['2020', '1990', '1980'],
    );
  });

  it('éditions par ordre alphabétique, tags par nombre de chansons', () => {
    assert.deepEqual(
      facetOptions(SONGS, defaultCriteria(), 'edition', 'fr').map((o) => `${o.value}:${o.count}`),
      ['Amir:1', 'Années 90:2'],
    );
    assert.deepEqual(
      facetOptions(SONGS, defaultCriteria(), 'tag', 'fr').map((o) => `${o.value}:${o.count}`),
      ['90s:2', 'Love Songs:2'],
    );
  });

  it('les compteurs tiennent compte des autres filtres, pas de la facette elle-même', () => {
    const c = criteria({ language: ['English'], decade: ['1990'] });
    assert.deepEqual(facetOptions(SONGS, c, 'language', 'fr'), [
      { value: 'English', count: 1, selected: true },
      { value: 'French', count: 1, selected: false },
    ]);
    assert.deepEqual(
      facetOptions(SONGS, c, 'decade', 'fr').map((o) => `${o.value}:${o.count}:${o.selected}`),
      ['2020:0:false', '1990:1:true', '1980:0:false'],
    );
  });

  it('une valeur choisie mais absente reste listée', () => {
    const options = facetOptions(SONGS, criteria({ genre: ['Jazz'] }), 'genre', 'fr');
    assert.ok(options.some((o) => o.value === 'Jazz' && o.selected && o.count === 0));
  });
});

describe('toggleFacetValue', () => {
  it('ajoute puis retire une valeur sans modifier l’original', () => {
    const start = defaultCriteria();
    const added = toggleFacetValue(start, 'genre', 'Pop');
    assert.deepEqual(added.genre, ['Pop']);
    assert.deepEqual(start.genre, []);
    assert.deepEqual(toggleFacetValue(added, 'genre', 'pop').genre, []);
  });
});

describe('sortSongs', () => {
  it('par artiste puis titre', () => {
    assert.deepEqual(titles(sortSongs(SONGS, 'artist', 'fr')), [
      'Rétine',
      'Sans année',
      'Idées noires',
      'Wonderwall',
      'Zen',
    ]);
  });

  it('par année, les années inconnues à la fin', () => {
    assert.deepEqual(titles(sortSongs(SONGS, 'year-asc', 'fr')), [
      'Idées noires',
      'Wonderwall',
      'Zen',
      'Rétine',
      'Sans année',
    ]);
    assert.equal(titles(sortSongs(SONGS, 'year-desc', 'fr')).at(-1), 'Sans année');
  });

  it('par date d’ajout (création du dossier), indépendante des modifications', () => {
    const songs = [
      song({ title: 'Ancienne modifiée', artist: 'A', addedAt: 10, modifiedAt: 99 }),
      song({ title: 'Nouvelle copiée', artist: 'B', addedAt: 50, modifiedAt: 1 }),
      song({ title: 'Moyenne', artist: 'C', addedAt: 30, modifiedAt: 2 }),
    ];
    assert.deepEqual(titles(sortSongs(songs, 'added', 'fr')), [
      'Nouvelle copiée',
      'Moyenne',
      'Ancienne modifiée',
    ]);
    assert.equal(titles(sortSongs(songs, 'recent', 'fr'))[0], 'Ancienne modifiée');
  });

  it('les plus chantées : passages, puis meilleur score ; jamais chantées à la fin', () => {
    const songs = [
      song({ title: 'Jamais', artist: 'A' }),
      song({ title: 'Souvent', artist: 'B', timesPlayed: 7, bestScore: 5000 }),
      song({ title: 'Souvent mieux', artist: 'C', timesPlayed: 7, bestScore: 9000 }),
      song({ title: 'Une fois', artist: 'D', timesPlayed: 1 }),
    ];
    assert.deepEqual(titles(sortSongs(songs, 'played', 'fr')), [
      'Souvent mieux',
      'Souvent',
      'Une fois',
      'Jamais',
    ]);
  });

  it('par date de modification, sans modifier la liste d’origine', () => {
    const copy = [...SONGS];
    assert.deepEqual(titles(sortSongs(SONGS, 'recent', 'fr')).slice(0, 3), [
      'Rétine',
      'Idées noires',
      'Zen',
    ]);
    assert.deepEqual(SONGS, copy);
  });
});

describe('critères ↔ URL', () => {
  it('aller-retour avec valeurs multiples', () => {
    const c = criteria({
      q: 'zen',
      language: ['French', 'English'],
      decade: ['1990'],
      tag: ['90s'],
      duet: true,
      instrumental: true,
      sort: 'title',
    });
    const params = criteriaToParams(c);
    assert.equal(
      params.toString(),
      'q=zen&language=French&language=English&decade=1990&tag=90s&duet=1&instrumental=1&sort=title',
    );
    assert.deepEqual(criteriaFromParams(params), c);
    assert.equal(criteriaToParams(defaultCriteria()).toString(), '');
  });

  it('ignore les valeurs invalides et les doublons', () => {
    const c = criteriaFromParams(
      new URLSearchParams('decade=abc&decade=1990&decade=1990&year=19&sort=nimporte'),
    );
    assert.deepEqual(c, criteria({ decade: ['1990'] }));
  });

  it('hasActiveFilter ignore le tri', () => {
    assert.equal(hasActiveFilter(criteria({ sort: 'title' })), false);
    assert.equal(hasActiveFilter(criteria({ genre: ['Pop'] })), true);
    assert.equal(hasActiveFilter(criteria({ q: '  ' })), false);
    assert.equal(hasActiveFilter(criteria({ instrumental: true })), true);
  });
});

describe('facette « playlist »', () => {
  const songs = [
    song({ title: 'A', playlists: ['Top', 'Soirée'] }),
    song({ title: 'B', playlists: ['Soirée'] }),
    song({ title: 'C' }), // pas encore reliée (playlists non chargées) ou dans aucune
  ];

  it('filtre sur une ou plusieurs playlists (OU entre elles)', () => {
    const titles = (/** @type {string[]} */ playlist) =>
      filterSongs(songs, { ...defaultCriteria(), playlist }).map((s) => s.title);
    assert.deepEqual(titles(['Top']), ['A']);
    assert.deepEqual(titles(['Top', 'Soirée']), ['A', 'B']);
    assert.deepEqual(titles([]), ['A', 'B', 'C']);
  });

  it('playlists vides proposées aussi (extraValues), à 0 chanson', () => {
    assert.deepEqual(
      facetOptions(songs, defaultCriteria(), 'playlist', 'fr', ['Musique de film', 'Top']).map(
        (o) => `${o.value}:${o.count}`,
      ),
      ['Musique de film:0', 'Soirée:2', 'Top:1'],
    );
  });

  it('options triées par nom, avec le nombre de chansons', () => {
    assert.deepEqual(
      facetOptions(songs, defaultCriteria(), 'playlist', 'fr').map((o) => `${o.value}:${o.count}`),
      ['Soirée:2', 'Top:1'],
    );
  });

  it('gardée dans l’URL', () => {
    const criteria = { ...defaultCriteria(), playlist: ['Top FR 80-90'] };
    const params = criteriaToParams(criteria);
    assert.equal(params.toString(), 'playlist=Top+FR+80-90');
    assert.deepEqual(criteriaFromParams(params).playlist, ['Top FR 80-90']);
  });
});

describe('warningMessageKey', () => {
  it('ancien format sans #VERSION : texte dédié', () => {
    assert.equal(warningMessageKey({ code: 'NO_NOTES', message: '' }), 'warnings.NO_NOTES');
    const outdated = (/** @type {string} */ version) => ({
      code: 'FORMAT_OUTDATED',
      message: '',
      params: { version },
    });
    assert.equal(warningMessageKey(outdated('')), 'warnings.FORMAT_LEGACY');
    assert.equal(warningMessageKey(outdated('1.0.0')), 'warnings.FORMAT_OUTDATED');
  });
});

describe('facette « difficulty »', () => {
  const songs = [
    song({ title: 'Lente', difficultyLevel: 'easy' }),
    song({ title: 'Rap', difficultyLevel: 'hard' }),
    song({ title: 'Moyenne', difficultyLevel: 'medium' }),
    song({ title: 'Courte', difficultyLevel: null }),
  ];

  it('filtre par niveau, options de Facile à Difficile', () => {
    const titles = (/** @type {string[]} */ difficulty) =>
      filterSongs(songs, { ...defaultCriteria(), difficulty }).map((s) => s.title);
    assert.deepEqual(titles(['easy', 'medium']), ['Lente', 'Moyenne']);
    assert.deepEqual(
      facetOptions(songs, defaultCriteria(), 'difficulty', 'fr').map((o) => o.value),
      ['easy', 'medium', 'hard'],
    );
  });

  it('gardé dans l’URL ; valeur inconnue ignorée', () => {
    const params = criteriaToParams({ ...defaultCriteria(), difficulty: ['hard'] });
    assert.equal(params.toString(), 'difficulty=hard');
    assert.deepEqual(
      criteriaFromParams(new URLSearchParams('difficulty=hard&difficulty=extreme')).difficulty,
      ['hard'],
    );
  });
});

describe('facette « artist »', () => {
  const songs = [
    song({ title: 'Zen', artist: 'Zazie', languages: ['French'], decade: 1990 }),
    song({ title: 'Chandelier', artist: 'Sia', languages: ['English'], decade: 2010 }),
    song({ title: 'Titanium', artist: ' SIA ', languages: ['English'], decade: 2010 }),
    song({ title: 'Hymne', artist: 'Céline  Dion', languages: ['French'], decade: 1990 }),
    song({ title: 'Titanic', artist: 'Celine Dion', languages: ['English'], decade: 1990 }),
    song({ title: 'Mrs. Robinson', artist: 'Simon & Garfunkel', languages: ['English'] }),
    song({ title: 'Sans artiste', artist: null }),
    song({ title: 'Artiste vide', artist: '  ' }),
  ];
  /** @param {Partial<import('../../public/js/songFilters.js').FilterCriteria>} c */
  const found = (c) => titles(filterSongs(songs, criteria(c)));
  /** @param {Partial<import('../../public/js/songFilters.js').FilterCriteria>} c */
  const options = (c) =>
    facetOptions(songs, criteria(c), 'artist', 'fr').map((o) => `${o.value}:${o.count}`);

  it('retient l’artiste sans distinguer casse, accents ni espaces', () => {
    assert.deepEqual(found({ artist: ['sia'] }), ['Chandelier', 'Titanium']);
    assert.deepEqual(found({ artist: ['Céline Dion'] }), ['Hymne', 'Titanic']);
  });

  it('compare le nom entier, pas une partie', () => {
    assert.deepEqual(found({ artist: ['Simon'] }), []);
  });

  it('plusieurs artistes : OU ; avec les autres filtres : ET', () => {
    assert.deepEqual(found({ artist: ['Zazie', 'Sia'] }), ['Zen', 'Chandelier', 'Titanium']);
    assert.deepEqual(found({ artist: ['Celine Dion'], language: ['English'] }), ['Titanic']);
    assert.deepEqual(found({ artist: ['Celine Dion'], decade: ['2010'] }), []);
  });

  it('options par ordre alphabétique, variantes regroupées, artistes vides ignorés', () => {
    assert.deepEqual(options({}), ['Céline  Dion:2', 'Sia:2', 'Simon & Garfunkel:1', 'Zazie:1']);
  });

  it('les compteurs suivent les autres filtres, pas le choix d’artiste', () => {
    assert.deepEqual(options({ language: ['English'], artist: ['Sia'] }), [
      'Céline  Dion:1',
      'Sia:2',
      'Simon & Garfunkel:1',
      'Zazie:0',
    ]);
  });

  it('gardée dans l’URL, compte comme filtre actif et se réinitialise', () => {
    const selected = criteria({ artist: ['Simon & Garfunkel', 'Sia'] });
    const params = criteriaToParams(selected);
    assert.equal(params.toString(), 'artist=Simon+%26+Garfunkel&artist=Sia');
    assert.deepEqual(criteriaFromParams(params), selected);
    assert.equal(hasActiveFilter(selected), true);
    assert.deepEqual(defaultCriteria().artist, []);
  });
});
