// @ts-check
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  artistCredit,
  buildDiscogsSearches,
  buildDiscogsSuggestion,
  cleanArtistName,
  DISCOGS_ID_PATTERN,
  hasOfficialDisc,
  parseDiscogsSearch,
} from '../../src/parsers/discogs.js';

describe('buildDiscogsSearches', () => {
  it('master par artiste et piste, puis artiste en mots, puis éditions, puis texte libre', () => {
    assert.deepEqual(buildDiscogsSearches('Stone et Charden', 'Made in Normandie [DUET]'), [
      { type: 'master', artist: 'Stone et Charden', track: 'Made in Normandie' },
      { type: 'master', artist: 'Stone Charden', track: 'Made in Normandie' },
      { type: 'release', artist: 'Stone Charden', track: 'Made in Normandie' },
      { type: 'master', q: 'Stone Charden Made in Normandie' },
    ]);
    // Artiste sans mot de liaison : pas de doublon.
    assert.equal(buildDiscogsSearches('Renaud', 'Mistral Gagnant').length, 3);
  });

  it('piste sans apostrophe : Discogs indexe « L’aventurier » comme « Laventurier »', () => {
    const searches = buildDiscogsSearches('The Beatles', "I'm Looking Through You");
    assert.deepEqual(searches[0], {
      type: 'master',
      artist: 'The Beatles',
      track: 'Im Looking Through You',
    });
    assert.equal(buildDiscogsSearches('Indochine', 'L’aventurier')[0].track, 'Laventurier');
    // Le texte libre garde le titre d'origine (Discogs y gère l'apostrophe).
    assert.equal(searches.at(-1)?.q, "The Beatles I'm Looking Through You");
  });
});

describe('hasOfficialDisc', () => {
  it('faux si la réponse ne contient que des pirates (« Unofficial Release ») ou rien', () => {
    const pirate = { type: 'master', id: 1, format: ['Vinyl', 'Unofficial Release'] };
    assert.equal(hasOfficialDisc({ results: [pirate] }), false);
    assert.equal(hasOfficialDisc({ results: [] }), false);
    assert.equal(hasOfficialDisc(null), false);
    assert.equal(hasOfficialDisc({ results: [pirate, { type: 'master', id: 2 }] }), true);
    assert.equal(hasOfficialDisc({ results: [{ type: 'artist', id: 3 }] }), false);
  });
});

describe('noms d’artistes', () => {
  it('retire le numéro d’homonyme, garde les liaisons et le nom crédité (anv)', () => {
    assert.equal(cleanArtistName('Sloane (2)'), 'Sloane');
    assert.equal(cleanArtistName('Boney M.'), 'Boney M.');
    assert.equal(
      artistCredit([
        { name: 'Peter (12)', join: '&' },
        { name: 'Sloane (2)', join: '' },
      ]),
      'Peter & Sloane',
    );
    assert.equal(
      artistCredit([{ name: 'Johnny Hallyday', anv: 'Johnny', join: ',' }, { name: 'X' }]),
      'Johnny, X',
    );
    assert.equal(artistCredit([]), null);
    assert.equal(artistCredit(undefined), null);
  });
});

describe('parseDiscogsSearch', () => {
  it('masters et éditions, sans édition d’un master déjà listé, année 0 = inconnue', () => {
    const candidates = parseDiscogsSearch({
      results: [
        {
          type: 'master',
          id: 11,
          title: 'Peter & Sloane (2) - Besoin De Rien, Envie De Toi',
          year: '1984',
          format: ['Vinyl', '7"', 'Vinyl'],
          country: 'France',
        },
        {
          type: 'release',
          id: 99,
          master_id: 11,
          title: 'Peter & Sloane - Besoin De Rien',
          year: '1990',
        },
        { type: 'release', id: 12, master_id: 0, title: 'Divers - Top 80', year: '0' },
        { type: 'artist', id: 5, title: 'Peter' },
      ],
    });
    assert.deepEqual(candidates, [
      {
        id: 'master:11',
        artist: 'Peter & Sloane',
        title: 'Besoin De Rien, Envie De Toi',
        year: 1984,
        album: 'Vinyl, 7" · France',
      },
      { id: 'release:12', artist: 'Divers', title: 'Top 80', year: null, album: null },
    ]);
    assert.deepEqual(parseDiscogsSearch(null), []);
    assert.ok(DISCOGS_ID_PATTERN.test('master:11'));
    assert.ok(!DISCOGS_ID_PATTERN.test('artist:11'));
    assert.ok(!DISCOGS_ID_PATTERN.test('master:../x'));
  });

  it('tri : single de la chanson d’abord, pirates en dernier, puis masters et plus anciens', () => {
    const release = (id, title, year, format = ['Vinyl', 'LP']) => ({
      type: 'release',
      id,
      title: `Eric Clapton - ${title}`,
      year,
      format,
    });
    const candidates = parseDiscogsSearch(
      {
        results: [
          release(1, 'Snowhead', '1978', ['Vinyl', 'LP', 'Unofficial Release']),
          release(2, 'One More Car, One More Rider', '2002'),
          release(3, 'Wonderful Tonight / Cocaine', '1984', ['Vinyl', '7"']),
          { type: 'master', id: 4, title: 'Eric Clapton - Slowhand', year: '1977' },
          release(5, 'Cocaine', '1980', ['Vinyl', '7"']),
          release(6, 'Lay Down Sally', '0'),
        ],
      },
      'Cocaine',
    );
    assert.deepEqual(
      candidates.map((c) => c.id),
      ['release:5', 'release:3', 'master:4', 'release:2', 'release:6', 'release:1'],
    );
  });
});

describe('buildDiscogsSuggestion', () => {
  const master = {
    year: 1984,
    artists: [{ name: 'Peter (12)', join: '&' }, { name: 'Sloane (2)' }],
    genres: ['Pop'],
    styles: ['Chanson', 'Ballad', 'Pop'],
    tracklist: [
      { position: 'A', type_: 'track', title: 'Besoin De Rien, Envie De Toi' },
      { position: '', type_: 'heading', title: 'besoin de rien envie de toi' },
      { position: 'B', type_: 'track', title: 'Autre Titre' },
    ],
  };

  it('artiste crédité, titre de la piste (sans marque de duo), année, styles puis genres', () => {
    assert.deepEqual(buildDiscogsSuggestion(master, 'Besoin de rien, envie de toi [DUET]'), {
      artist: 'Peter & Sloane',
      title: 'Besoin De Rien, Envie De Toi',
      year: 1984,
      languages: [],
      genres: ['Chanson', 'Ballad', 'Pop'],
      cover: null,
    });
  });

  it('piste introuvable : pas de titre ; édition : année de son master', () => {
    const release = { ...master, year: 1995, tracklist: [] };
    const suggestion = buildDiscogsSuggestion(release, 'Inconnu', { year: 1984 });
    assert.equal(suggestion.title, null);
    assert.equal(suggestion.year, 1984);
    assert.equal(buildDiscogsSuggestion(release, 'Inconnu').year, 1995);
  });

  it('artistes de la piste (compilation) prioritaires', () => {
    const compilation = {
      year: 1990,
      artists: [{ name: 'Various' }],
      tracklist: [{ type_: 'track', title: 'Zen', artists: [{ name: 'Zazie' }] }],
    };
    assert.equal(buildDiscogsSuggestion(compilation, 'Zen').artist, 'Zazie');
  });
});
