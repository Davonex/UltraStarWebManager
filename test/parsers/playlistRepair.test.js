// @ts-check
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { fuzzyKey, similarity, suggestSongs } from '../../src/parsers/playlistRepair.js';

const song = (
  /** @type {string} */ id,
  /** @type {string} */ artist,
  /** @type {string} */ title,
) => ({
  id,
  artist,
  title,
  modifiedAt: 1,
});

describe('fuzzyKey', () => {
  it('sans accents, ponctuation, parenthèses, marque de duo ni mots de liaison', () => {
    assert.equal(
      fuzzyKey('Jean-Jacques Goldman & Michael Jones-'),
      'jean jacques goldman michael jones',
    );
    assert.equal(fuzzyKey('Les Champs-Élysées (Live) [DUET]'), 'les champs elysees');
    assert.equal(fuzzyKey('Stone et Charden'), 'stone charden');
  });
});

describe('similarity', () => {
  it('1 pour deux textes identiques, 0 sans rien en commun', () => {
    assert.equal(similarity('abc', 'abc'), 1);
    assert.equal(similarity('ab', 'cd'), 0);
    assert.ok(similarity('what a wonderful world', 'what a wonderfull world') > 0.95);
  });
});

describe('suggestSongs', () => {
  const songs = [
    song('1', 'Jean-Jacques Goldman & Michael Jones-', 'Je te donne'),
    song('2', 'Joe Dassin', 'Champs Elysees'),
    song('3', 'Joe Dassin', "L'été indien"),
    song('4', 'Louis Armstrong', 'What A Wonderfull World'),
    song('5', 'Peter et Sloane', 'Besoin de rien, envie de toi [DUET]'),
  ];

  it('écriture presque identique : 100 %', () => {
    const [first] = suggestSongs(
      { artist: 'Jean-Jacques Goldman & Michael Jones', title: 'Je te donne' },
      songs,
    );
    assert.equal(first.id, '1');
    assert.equal(first.score, 100);
    assert.equal(first.canFixSong, true);
  });

  it('titre proche : suggestion classée, autres chansons du même artiste plus bas ou écartées', () => {
    const suggestions = suggestSongs({ artist: 'Joe Dassin', title: 'Les Champs-Elysées' }, songs);
    assert.equal(suggestions[0].id, '2');
    assert.ok(suggestions[0].score >= 80 && suggestions[0].score < 100);
    assert.ok(suggestions.every((s, i) => i === 0 || s.score <= suggestions[i - 1].score));
    assert.equal(
      suggestSongs({ artist: 'Louis Armstrong', title: 'What a wonderful world' }, songs)[0].id,
      '4',
    );
  });

  it('rien d’approchant : aucune suggestion ; marque de duo différente : chanson non corrigeable', () => {
    assert.deepEqual(
      suggestSongs({ artist: 'Linked Horizon', title: 'Guren no Yumiya' }, songs),
      [],
    );
    const [duet] = suggestSongs(
      { artist: 'Peter & Sloane', title: 'Besoin de rien, envie de toi' },
      songs,
    );
    assert.equal(duet.id, '5');
    assert.equal(duet.canFixSong, false);
  });
});

describe('mergeUsdxMisses', () => {
  it('ligne confirmée par le journal, ligne retrouvée mais refusée par UltraStar, autre dossier ignoré', async () => {
    const { mergeUsdxMisses } = await import('../../src/parsers/playlistRepair.js');
    const plan = [
      {
        file: 'Top.upl',
        missing: [
          { artist: 'A', title: 'Perdue' },
          { artist: 'B', title: 'Autre' },
        ],
      },
    ];
    const playlists = [
      { file: 'Top.upl', name: 'Top' },
      { file: 'MaPlaylist.upl', name: 'Ma playlist' },
    ];
    const log = [
      { playlistMiss: { file: 'top.upl', artist: 'a', title: 'perdue' }, songId: null },
      {
        playlistMiss: {
          file: 'MaPlaylist.upl',
          artist: 'Peter et Sloane',
          title: 'Besoin de rien',
        },
        songId: 's1',
      },
      { playlistMiss: { file: 'Ailleurs.upl', artist: 'X', title: 'Y' }, songId: 's2' },
      { playlistMiss: null, songId: 's3' },
    ];
    const result = mergeUsdxMisses(plan, playlists, log);
    assert.deepEqual(
      result.items[0].missing.map((m) => m.fromLog),
      [true, false],
    );
    assert.deepEqual(result.usdxRejected, [
      {
        file: 'MaPlaylist.upl',
        name: 'Ma playlist',
        artist: 'Peter et Sloane',
        title: 'Besoin de rien',
        songId: 's1',
      },
    ]);
    assert.deepEqual(result.usdxStale, []);
  });

  it('copie d’UltraStar Deluxe pas à jour : la ligne va dans usdxStale, pas dans les refus', async () => {
    const { mergeUsdxMisses } = await import('../../src/parsers/playlistRepair.js');
    const log = [
      {
        playlistMiss: { file: 'all.upl', artist: 'Bourvil', title: 'Un clair de lune Ã  Maubeuge' },
        songId: 'bourvil',
      },
    ];
    const result = mergeUsdxMisses([], [{ file: 'all.upl', name: 'Toutes' }], log, ['ALL.upl']);
    assert.deepEqual(result.usdxRejected, []);
    assert.deepEqual(result.usdxStale, [
      { file: 'all.upl', name: 'Toutes', artist: 'Bourvil', title: 'Un clair de lune Ã  Maubeuge' },
    ]);
  });
});
