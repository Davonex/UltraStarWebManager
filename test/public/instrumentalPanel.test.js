// @ts-check
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { isInstrumentalOffered, stepText } from '../../public/js/instrumentalPanel.js';

describe('isInstrumentalOffered', () => {
  const offered = {
    canEdit: true,
    available: true,
    files: { audio: 'a.mp3', video: 'v.mp4', instrumental: null },
  };

  it('proposé avec le niveau écriture, une clé MVSEP et un audio', () => {
    assert.equal(isInstrumentalOffered(offered), true);
  });

  it('pas proposé s’il manque un critère', () => {
    for (const change of [
      { canEdit: false },
      { available: false },
      { files: { ...offered.files, audio: null } },
      { files: { ...offered.files, instrumental: 'i.mp3' } },
      { files: { ...offered.files, video: 'A.MP3' } }, // la vidéo sert de musique
    ]) {
      assert.equal(isInstrumentalOffered({ ...offered, ...change }), false, JSON.stringify(change));
    }
  });
});

describe('stepText', () => {
  /** @param {string} key @param {Record<string, unknown>} [params] */
  const t = (key, params) => (params ? `${key} ${JSON.stringify(params)}` : key);

  it('une clé par étape', () => {
    for (const step of /** @type {const} */ ([
      'uploading',
      'processing',
      'downloading',
      'saving',
    ])) {
      assert.equal(stepText({ step, position: null }, t), `instrumentalCreate.step.${step}`);
    }
  });

  it('file d’attente : avec le rang s’il est connu', () => {
    assert.equal(
      stepText({ step: 'waiting', position: null }, t),
      'instrumentalCreate.step.waiting',
    );
    assert.equal(
      stepText({ step: 'waiting', position: 4 }, t),
      'instrumentalCreate.step.waitingPosition {"position":4}',
    );
  });
});
