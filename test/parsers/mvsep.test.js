// @ts-check
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  isMvsepUrl,
  parseMvsepCreate,
  parseMvsepStatus,
  pickStems,
} from '../../src/parsers/mvsep.js';

/** @param {string} name */
const file = (name) => ({ name, url: `https://mvsep.com/${name}` });

describe('parseMvsepCreate', () => {
  it('lit l’identifiant de la séparation', () => {
    assert.deepEqual(parseMvsepCreate({ success: true, data: { hash: 'h1' } }), { hash: 'h1' });
  });

  it('refus : message de MVSEP', () => {
    assert.deepEqual(parseMvsepCreate({ success: false, data: { message: 'No credits' } }), {
      error: 'No credits',
    });
  });

  it('réponse inattendue : erreur, jamais d’exception', () => {
    for (const json of ['<html>', null, {}, { success: true, data: { hash: 3 } }]) {
      assert.equal('error' in parseMvsepCreate(json), true);
    }
  });
});

describe('parseMvsepStatus', () => {
  it('regroupe distributing et merging dans processing', () => {
    for (const status of ['processing', 'distributing', 'merging']) {
      assert.equal(parseMvsepStatus({ status, data: {} }).state, 'processing');
    }
  });

  it('donne la position dans la file', () => {
    const status = parseMvsepStatus({ status: 'waiting', data: { current_order: 2 } });
    assert.equal(status.state, 'waiting');
    assert.equal(status.position, 2);
  });

  it('liste les fichiers produits, sans les entrées incomplètes', () => {
    const files = [
      { url: 'https://de.mvsep.com/a', download: 'x_instrum.mp3' },
      { url: 'https://de.mvsep.com/dir/b_vocals.mp3' },
      { download: 'sans adresse' },
      null,
    ];
    assert.deepEqual(parseMvsepStatus({ status: 'done', data: { files } }).files, [
      { name: 'x_instrum.mp3', url: 'https://de.mvsep.com/a' },
      { name: 'b_vocals.mp3', url: 'https://de.mvsep.com/dir/b_vocals.mp3' },
    ]);
  });

  it('réponse illisible : unknown', () => {
    assert.equal(parseMvsepStatus(null).state, 'unknown');
    assert.equal(parseMvsepStatus({ status: 'nouveau' }).state, 'unknown');
  });
});

describe('pickStems', () => {
  it('reconnaît la voix et l’instrumental', () => {
    const stems = pickStems([file('a_vocals.mp3'), file('a_instrum.mp3')]);
    assert.equal(stems.instrumental?.name, 'a_instrum.mp3');
    assert.equal(stems.vocals?.name, 'a_vocals.mp3');
  });

  it('no_vocals est l’instrumental', () => {
    const stems = pickStems([file('a_no_vocals.mp3')]);
    assert.equal(stems.instrumental?.name, 'a_no_vocals.mp3');
    assert.equal(stems.vocals, null);
  });

  it('le dernier mot décide (nom de modèle contenant « vocal »)', () => {
    const stems = pickStems([file('vocal_model_instrum.mp3'), file('vocal_model_vocals.mp3')]);
    assert.equal(stems.instrumental?.name, 'vocal_model_instrum.mp3');
    assert.equal(stems.vocals?.name, 'vocal_model_vocals.mp3');
  });

  it('piste inconnue : null', () => {
    assert.deepEqual(pickStems([file('mystere.mp3')]), { instrumental: null, vocals: null });
  });
});

describe('isMvsepUrl', () => {
  it('HTTPS de mvsep.com ou d’un sous-domaine seulement', () => {
    assert.equal(isMvsepUrl('https://de2.mvsep.com/f.mp3'), true);
    assert.equal(isMvsepUrl('https://mvsep.com/f.mp3'), true);
    for (const url of [
      'http://mvsep.com/f.mp3',
      'https://mvsep.com.evil.test/f.mp3',
      'https://evilmvsep.com/f.mp3',
      'https://mvsep.com@evil.test/f.mp3',
      'pas une adresse',
    ]) {
      assert.equal(isMvsepUrl(url), false, url);
    }
  });
});
