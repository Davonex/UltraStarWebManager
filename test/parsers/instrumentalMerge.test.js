// @ts-check
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  compareSongTexts,
  isInstrumentalTxt,
  planInstrumentalMerges,
} from '../../src/parsers/instrumentalMerge.js';
import { songTxt } from '../helpers/songLibrary.js';

const BODY = 'P1\n: 0 5 9 You\n: 6 5 4  won’t\n- 59\n: 61 3 1  le\nE\n';
const HEADERS = { TITLE: 'Jimmy', ARTIST: 'Cats', BPM: '314.42', GAP: '678' };

/**
 * @param {Record<string, string>} [headers]
 * @param {string} [body]
 */
const normal = (headers = {}, body = BODY) =>
  songTxt({ ...HEADERS, MP3: 'A.mp3', ...headers }, body);
/**
 * @param {Record<string, string>} [headers]
 * @param {string} [body]
 */
const instru = (headers = {}, body = BODY) =>
  songTxt({ ...HEADERS, TITLE: 'Jimmy (Instrumental)', MP3: 'A (instru).mp3', ...headers }, body);

describe('isInstrumentalTxt', () => {
  it('reconnaît les marques instru dans le nom du .txt, casse ignorée', () => {
    for (const name of [
      'X (instru).txt',
      'X (Instrumental).txt',
      'X [INSTR].txt',
      'X [instru].txt',
    ]) {
      assert.equal(isInstrumentalTxt(name, {}), true, name);
    }
  });

  it('reconnaît le titre ou l’édition Instrumental', () => {
    assert.equal(isInstrumentalTxt('X.txt', { TITLE: 'Jimmy (Instrumental)' }), true);
    assert.equal(isInstrumentalTxt('X.txt', { EDITION: 'Instrumental' }), true);
  });

  it('ne retient ni Karaoke ni duo', () => {
    assert.equal(isInstrumentalTxt('X (Karaoke).txt', { TITLE: 'X (Karaoke)' }), false);
    assert.equal(isInstrumentalTxt('X (duet).txt', { EDITION: 'Duo' }), false);
  });
});

describe('compareSongTexts', () => {
  it('corps identiques : mêmes notes, aucune différence de paroles', () => {
    const result = compareSongTexts(normal(), instru());
    assert.equal(result.isSameNotes, true);
    assert.deepEqual(result.lyricDiffs, []);
    assert.equal(result.reason, undefined);
  });

  it('syllabe différente : mêmes notes, différence listée avec ses espaces', () => {
    const result = compareSongTexts(normal(), instru({}, BODY.replace(' le\n', ' la\n')));
    assert.equal(result.isSameNotes, true);
    assert.deepEqual(result.lyricDiffs, [{ beat: 61, normal: ' le', instru: ' la' }]);
  });

  it('espaces déplacés (fin de syllabe ↔ début) : aucune différence de paroles', () => {
    const trailing = 'P1\n: 0 5 9 You \n: 6 5 4 won’t\n- 59\n: 61 3 1 le\nE\n';
    const result = compareSongTexts(normal(), instru({}, trailing));
    assert.equal(result.isSameNotes, true);
    assert.deepEqual(result.lyricDiffs, []);
  });

  it('hauteur différente : NOTES_DIFFER', () => {
    const result = compareSongTexts(normal(), instru({}, BODY.replace(': 61 3 1', ': 61 3 2')));
    assert.equal(result.isSameNotes, false);
    assert.equal(result.reason, 'NOTES_DIFFER');
  });

  it('P1 présent d’un seul côté : NOTES_DIFFER', () => {
    const result = compareSongTexts(normal(), instru({}, BODY.replace('P1\n', '')));
    assert.equal(result.reason, 'NOTES_DIFFER');
  });

  it('BPM avec virgule ou point : identiques', () => {
    const result = compareSongTexts(normal(), instru({ BPM: '314,42' }));
    assert.equal(result.isSameNotes, true);
  });

  it('GAP différent : TIMING_DIFFER', () => {
    const result = compareSongTexts(normal(), instru({ GAP: '700' }));
    assert.equal(result.isSameNotes, false);
    assert.equal(result.reason, 'TIMING_DIFFER');
  });

  it('mode relatif d’un côté : RELATIVE_MODE', () => {
    const result = compareSongTexts(normal(), instru({ RELATIVE: 'yes' }));
    assert.equal(result.isSameNotes, false);
    assert.equal(result.reason, 'RELATIVE_MODE');
  });

  it('CRLF, lignes vides et texte après E : identiques', () => {
    const crlf = instru({}, `${BODY.replace('- 59\n', '\n- 59\n\n')}texte ignoré\n`).replace(
      /\n/g,
      '\r\n',
    );
    const result = compareSongTexts(normal(), crlf);
    assert.equal(result.isSameNotes, true);
    assert.deepEqual(result.lyricDiffs, []);
  });

  it('en-têtes différents listés, sauf TITLE, EDITION, MP3 et AUDIO', () => {
    const result = compareSongTexts(
      normal({ ARTIST: 'Calogero', END: '165000', EDITION: 'Duo' }),
      instru({ ARTIST: 'Calogéro', EDITION: 'Instrumental', AUDIO: 'A (instru).mp3' }),
    );
    assert.deepEqual(result.headerDiffs, [
      { header: 'ARTIST', normal: 'Calogero', instru: 'Calogéro' },
      { header: 'END', normal: '165000', instru: null },
    ]);
  });
});

describe('planInstrumentalMerges', () => {
  const FILES = ['A.txt', 'A (instru).txt', 'A.mp3', 'A (instru).mp3'];

  it('paire simple : cible, audio instru, ajout de l’en-tête', () => {
    const plans = planInstrumentalMerges(
      [
        { name: 'A.txt', text: normal() },
        { name: 'A (instru).txt', text: instru() },
      ],
      FILES,
    );
    assert.equal(plans.length, 1);
    const [plan] = plans;
    assert.equal(plan.instruFile, 'A (instru).txt');
    assert.equal(plan.targetFile, 'A.txt');
    assert.equal(plan.audio, 'A (instru).mp3');
    assert.equal(plan.addsHeader, true);
    assert.equal(plan.blocked, undefined);
  });

  it('audio : #AUDIO avant #MP3, écriture exacte du dossier', () => {
    const plans = planInstrumentalMerges(
      [
        { name: 'A.txt', text: normal() },
        { name: 'A (instru).txt', text: instru({ AUDIO: 'a (INSTRU).MP3', MP3: 'autre.mp3' }) },
      ],
      FILES,
    );
    assert.equal(plans[0].audio, 'A (instru).mp3');
  });

  it('audio absent du dossier : AUDIO_MISSING', () => {
    const plans = planInstrumentalMerges(
      [
        { name: 'A.txt', text: normal() },
        { name: 'A (instru).txt', text: instru() },
      ],
      ['A.txt', 'A (instru).txt', 'A.mp3'],
    );
    assert.equal(plans[0].blocked, 'AUDIO_MISSING');
  });

  it('[MULTI] : la cible est le .txt aux notes identiques', () => {
    const other = BODY.replace(': 0 5 9', ': 0 5 7');
    const plans = planInstrumentalMerges(
      [
        { name: 'X.txt', text: normal({}, other) },
        { name: 'X [MULTI].txt', text: normal() },
        { name: 'X [MULTI] (instru).txt', text: instru({ MP3: 'X [MULTI] (instru).mp3' }) },
      ],
      ['X.txt', 'X [MULTI].txt', 'X [MULTI] (instru).txt', 'X [MULTI] (instru).mp3'],
    );
    assert.equal(plans[0].targetFile, 'X [MULTI].txt');
    assert.equal(plans[0].blocked, undefined);
  });

  it('deux cibles identiques : celle dont le nom correspond', () => {
    const plans = planInstrumentalMerges(
      [
        { name: 'B.txt', text: normal() },
        { name: 'A.txt', text: normal() },
        { name: 'A (instru).txt', text: instru() },
      ],
      [...FILES, 'B.txt'],
    );
    assert.equal(plans[0].targetFile, 'A.txt');
  });

  it('deux cibles identiques sans nom correspondant : AMBIGUOUS_TARGET', () => {
    const plans = planInstrumentalMerges(
      [
        { name: 'B.txt', text: normal() },
        { name: 'C.txt', text: normal() },
        { name: 'A (instru).txt', text: instru() },
      ],
      FILES,
    );
    assert.equal(plans[0].blocked, 'AMBIGUOUS_TARGET');
    assert.equal(plans[0].targetFile, null);
  });

  it('aucun autre .txt : NO_TARGET', () => {
    const plans = planInstrumentalMerges([{ name: 'A (instru).txt', text: instru() }], FILES);
    assert.equal(plans[0].blocked, 'NO_TARGET');
    assert.equal(plans[0].targetFile, null);
  });

  it('voisin aux notes différentes : NOTES_DIFFER avec ce voisin', () => {
    const plans = planInstrumentalMerges(
      [
        { name: 'A.txt', text: normal({}, BODY.replace(': 6 5 4', ': 7 5 4')) },
        { name: 'A (instru).txt', text: instru() },
      ],
      FILES,
    );
    assert.equal(plans[0].blocked, 'NOTES_DIFFER');
    assert.equal(plans[0].targetFile, 'A.txt');
  });

  it('#INSTRUMENTAL déjà présent, même fichier : effacer seulement', () => {
    const plans = planInstrumentalMerges(
      [
        { name: 'A.txt', text: normal({ INSTRUMENTAL: 'a (instru).MP3' }) },
        { name: 'A (instru).txt', text: instru() },
      ],
      FILES,
    );
    assert.equal(plans[0].addsHeader, false);
    assert.equal(plans[0].blocked, undefined);
  });

  it('#INSTRUMENTAL déjà présent, autre fichier : INSTRUMENTAL_CONFLICT', () => {
    const plans = planInstrumentalMerges(
      [
        { name: 'A.txt', text: normal({ INSTRUMENTAL: 'autre.mp3' }) },
        { name: 'A (instru).txt', text: instru() },
      ],
      FILES,
    );
    assert.equal(plans[0].blocked, 'INSTRUMENTAL_CONFLICT');
  });

  it('dossier sans .txt instru : aucun plan', () => {
    assert.deepEqual(planInstrumentalMerges([{ name: 'A.txt', text: normal() }], FILES), []);
  });
});
