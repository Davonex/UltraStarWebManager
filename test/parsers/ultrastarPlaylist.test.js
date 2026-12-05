// @ts-check
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  addPlaylistEntry,
  formatPlaylistEntry,
  parseUltrastarPlaylist,
  removePlaylistEntry,
  renamePlaylistEntry,
} from '../../src/parsers/ultrastarPlaylist.js';

const SAMPLE = [
  '######################################',
  '#Ultrastar Deluxe Playlist Format v1.0',
  '#Playlist "Top FR" with 3 Songs.',
  '######################################',
  '#Name: Top FR',
  '#Songs:',
  'Desireless : Voyage Voyage',
  "Céline Dion : Pour que tu m'aimes encore",
  'AC/DC : T.N.T.',
  '',
].join('\r\n');

describe('parseUltrastarPlaylist', () => {
  it('lit le nom et les chansons dans l’ordre (fins de ligne CRLF)', () => {
    const result = parseUltrastarPlaylist(SAMPLE);
    assert.equal(result.name, 'Top FR');
    assert.deepEqual(result.entries, [
      { artist: 'Desireless', title: 'Voyage Voyage' },
      { artist: 'Céline Dion', title: "Pour que tu m'aimes encore" },
      { artist: 'AC/DC', title: 'T.N.T.' },
    ]);
  });

  it('garde un titre contenant lui-même « : »', () => {
    const { entries } = parseUltrastarPlaylist('Queen : Live : Wembley\n');
    assert.deepEqual(entries, [{ artist: 'Queen', title: 'Live : Wembley' }]);
  });

  it('ignore le BOM, les lignes vides, les commentaires et les lignes mal formées', () => {
    const text =
      '\uFEFF#Name:  Ma liste \n\n# commentaire : pas une chanson\nsans séparateur\n : Titre\nA : B\n';
    assert.deepEqual(parseUltrastarPlaylist(text), {
      name: 'Ma liste',
      entries: [{ artist: 'A', title: 'B' }],
    });
  });

  it('nom absent ou vide : null', () => {
    assert.equal(parseUltrastarPlaylist('#Name:\nA : B\n').name, null);
    assert.equal(parseUltrastarPlaylist('A : B').name, null);
  });

  it('accepte « #name : » sans tenir compte de la casse', () => {
    assert.equal(parseUltrastarPlaylist('#name : Slows\n').name, 'Slows');
  });
});

describe('ajout / retrait d’une chanson', () => {
  /** @param {{ artist: string, title: string }} a @param {{ artist: string, title: string }} b */
  const same = (a, b) =>
    a.artist.toLowerCase() === b.artist.toLowerCase() &&
    a.title.toLowerCase() === b.title.toLowerCase();
  const UPL = '#Name: Top\r\n#Songs:\r\nZazie : Zen\r\nDesireless : Voyage Voyage\r\n';

  it('renomme les lignes d’une chanson, fins de ligne et autres lignes conservées', () => {
    const text = `${UPL}ZAZIE : zen`;
    assert.deepEqual(
      renamePlaylistEntry(
        text,
        { artist: 'Zazie', title: 'Zen' },
        { artist: 'Zazie', title: 'Zen (Live)' },
        same,
      ),
      {
        text: '#Name: Top\r\n#Songs:\r\nZazie : Zen (Live)\r\nDesireless : Voyage Voyage\r\nZazie : Zen (Live)',
        replaced: 2,
      },
    );
    assert.equal(
      renamePlaylistEntry(UPL, { artist: 'X', title: 'Y' }, { artist: 'A', title: 'B' }, same)
        .replaced,
      0,
    );
  });

  it('ajoute à la fin en gardant les fins de ligne', () => {
    assert.deepEqual(addPlaylistEntry(UPL, { artist: 'Amir', title: 'Rétine' }, same), {
      text: `${UPL}Amir : Rétine\r\n`,
      changed: true,
    });
    assert.equal(
      addPlaylistEntry('#Name: X\nA : B', { artist: 'C', title: 'D' }, same).text,
      '#Name: X\nA : B\nC : D\n',
    );
  });

  it('n’ajoute pas une chanson déjà présente', () => {
    assert.deepEqual(addPlaylistEntry(UPL, { artist: 'ZAZIE', title: 'zen' }, same), {
      text: UPL,
      changed: false,
    });
  });

  it('retire toutes les lignes de la chanson, le reste intact', () => {
    const doubled = `${UPL}zazie : ZEN\r\n`;
    assert.deepEqual(removePlaylistEntry(doubled, { artist: 'Zazie', title: 'Zen' }, same), {
      text: '#Name: Top\r\n#Songs:\r\nDesireless : Voyage Voyage\r\n',
      removed: 2,
    });
    assert.equal(removePlaylistEntry(UPL, { artist: 'X', title: 'Y' }, same).removed, 0);
  });

  it('formate une ligne', () => {
    assert.equal(formatPlaylistEntry({ artist: ' Adé ', title: 'Insomnies ' }), 'Adé : Insomnies');
  });
});

describe('exactEntryKey', () => {
  it('casse ignorée, accents et ponctuation comptés (comme UltraStar Deluxe)', async () => {
    const { exactEntryKey } = await import('../../src/parsers/ultrastarPlaylist.js');
    const key = (/** @type {string} */ a, /** @type {string} */ t) =>
      exactEntryKey({ artist: a, title: t });
    assert.equal(key('Charles Aznavour', 'LA BOHÈME'), key('charles aznavour ', 'La Bohème'));
    assert.notEqual(key('Charles Aznavour', 'La Boheme'), key('Charles Aznavour', 'La Bohème'));
    // é composé ou décomposé : identique
    assert.equal(key('A', 'Bohème'), key('A', 'Bohème'));
  });
});

describe('writePlaylistEntries', () => {
  it('garde l’en-tête, met à jour le nom et le nombre, remplace les chansons, CRLF gardé', async () => {
    const { writePlaylistEntries } = await import('../../src/parsers/ultrastarPlaylist.js');
    const text = [
      '######',
      '#Ultrastar Deluxe Playlist Format v1.0',
      '#Playlist "Tout" with 3 Songs.',
      '#Name: Tout',
      '#Songs:',
      'A : 1',
      '# commentaire perdu',
      'B : 2',
      'C : 3',
      '',
    ].join('\r\n');
    assert.equal(
      writePlaylistEntries(text, {
        name: 'Toutes',
        entries: [
          { artist: 'B', title: '2' },
          { artist: 'D', title: '4 : bis' },
        ],
      }),
      [
        '######',
        '#Ultrastar Deluxe Playlist Format v1.0',
        '#Playlist "Tout" with 2 Songs.',
        '#Name: Toutes',
        '#Songs:',
        'B : 2',
        'D : 4 : bis',
        '',
      ].join('\r\n'),
    );
    assert.equal(
      writePlaylistEntries('', { name: 'N', entries: [{ artist: 'A', title: 'T' }] }),
      '#Name: N\nA : T\n',
    );
  });
});

describe('isValidPlaylistEntry', () => {
  it('refuse vide, saut de ligne, « : » dans l’artiste, commentaire', async () => {
    const { isValidPlaylistEntry } = await import('../../src/parsers/ultrastarPlaylist.js');
    assert.equal(isValidPlaylistEntry({ artist: 'A', title: 'T : x' }), true);
    for (const bad of [
      null,
      { artist: '', title: 'T' },
      { artist: 'A', title: 'T\nB' },
      { artist: 'A : B', title: 'T' },
      { artist: '#A', title: 'T' },
      { artist: 1, title: 'T' },
    ]) {
      assert.equal(isValidPlaylistEntry(bad), false, JSON.stringify(bad));
    }
  });
});

describe('repairPlaylistLines', () => {
  it('comparaison exacte : la ligne correcte voisine n’est pas touchée', async () => {
    const { repairPlaylistLines } = await import('../../src/parsers/ultrastarPlaylist.js');
    const text =
      'Charles Aznavour : La Boheme\r\nCharles Aznavour : La Bohème\r\nBourvil : Un clair de lune Ã  Maubeuge\r\n';
    const result = repairPlaylistLines(text, [
      { from: { artist: 'Charles Aznavour', title: 'La Boheme' }, to: null },
      {
        from: { artist: 'Bourvil', title: 'Un clair de lune Ã  Maubeuge' },
        to: { artist: 'Bourvil', title: 'Un clair de lune à Maubeuge' },
      },
    ]);
    assert.equal(
      result.text,
      'Charles Aznavour : La Bohème\r\nBourvil : Un clair de lune à Maubeuge\r\n',
    );
    assert.deepEqual([result.replaced, result.removed], [1, 1]);
  });
});

describe('lignes répétées', () => {
  it('findRepeatedEntries : même texte plusieurs fois, ordre de première apparition', async () => {
    const { findRepeatedEntries } = await import('../../src/parsers/ultrastarPlaylist.js');
    const entries = [
      { artist: 'ABBA', title: 'Chiquitita' },
      { artist: 'Bourvil', title: 'Un clair de lune à Maubeuge' },
      { artist: 'ABBA ', title: ' Chiquitita' },
      { artist: 'Redbone', title: 'Come And Get Your Love' },
      { artist: 'Redbone', title: 'Come and get your Love' },
      { artist: 'ABBA', title: 'Chiquitita' },
    ];
    assert.deepEqual(findRepeatedEntries(entries), [
      { artist: 'ABBA', title: 'Chiquitita', count: 3 },
    ]);
  });

  it('repairPlaylistLines keepFirst : la première occurrence reste à sa place', async () => {
    const { repairPlaylistLines } = await import('../../src/parsers/ultrastarPlaylist.js');
    const text = 'B : 1\r\nA : 2\r\nB : 1\r\nC : 3\r\nB : 1';
    const result = repairPlaylistLines(text, [
      { from: { artist: 'B', title: '1' }, to: null, keepFirst: true },
    ]);
    assert.equal(result.text, 'B : 1\r\nA : 2\r\nC : 3\r\n');
    assert.deepEqual([result.replaced, result.removed], [0, 2]);
  });
});

describe('lignes « Artiste - Titre »', () => {
  it('findDashLines : repère les lignes au tiret, ignore les lignes correctes', async () => {
    const { findDashLines } = await import('../../src/parsers/ultrastarPlaylist.js');
    const text =
      '#Name: Musique de film\r\n#Songs:\r\nCéline Dion - My Heart Will Go On\r\nAC-DC : Thunder - live\r\nn importe quoi\r\n';
    assert.deepEqual(findDashLines(text), [
      {
        artist: 'Céline Dion',
        title: 'My Heart Will Go On',
        line: 'Céline Dion - My Heart Will Go On',
      },
    ]);
  });

  it('repairPlaylistLines fromLine : la ligne mal formée est réécrite au bon format', async () => {
    const { repairPlaylistLines } = await import('../../src/parsers/ultrastarPlaylist.js');
    const text = '#Songs:\r\nCéline Dion - My Heart Will Go On\r\nX - Y\r\n';
    const result = repairPlaylistLines(text, [
      {
        from: { artist: 'Céline Dion', title: 'My Heart Will Go On' },
        fromLine: 'Céline Dion - My Heart Will Go On',
        to: { artist: 'Céline Dion', title: 'My Heart Will Go On' },
      },
      { from: { artist: 'X', title: 'Y' }, fromLine: 'X - Y', to: null },
    ]);
    assert.equal(result.text, '#Songs:\r\nCéline Dion : My Heart Will Go On\r\n');
    assert.deepEqual([result.replaced, result.removed], [1, 1]);
  });

  it('newPlaylistText : en-tête UltraStar Deluxe, fins de ligne Windows', async () => {
    const { newPlaylistText, parseUltrastarPlaylist } = await import(
      '../../src/parsers/ultrastarPlaylist.js'
    );
    const text = newPlaylistText('Musique de film');
    assert.ok(text.includes('\r\n#Name: Musique de film\r\n'));
    assert.deepEqual(parseUltrastarPlaylist(text), { name: 'Musique de film', entries: [] });
  });
});
