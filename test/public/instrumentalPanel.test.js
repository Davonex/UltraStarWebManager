// @ts-check
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  createJobFollower,
  isInstrumentalOffered,
  stepText,
} from '../../public/js/instrumentalPanel.js';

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

describe('createJobFollower', () => {
  /** @param {string} songId @param {string} state @param {number} startedAt */
  const job = (songId, state, startedAt = 1) =>
    /** @type {any} */ ({ songId, state, startedAt, step: 'waiting', position: null });
  const pause = (ms = 30) => new Promise((resolve) => setTimeout(resolve, ms));

  /** @param {(id: string) => any} reply */
  function setup(reply) {
    /** @type {any[]} */
    const finished = [];
    const follower = createJobFollower({
      getJob: async (id) => ({ data: { job: await reply(id) } }),
      onStep() {},
      onFinished: (done) => finished.push(done),
      pollMs: 1,
    });
    return { follower, finished };
  }

  it('suit la tâche et prévient une seule fois à la fin', async () => {
    let calls = 0;
    const { follower, finished } = setup((id) => job(id, ++calls < 3 ? 'running' : 'done'));
    follower.follow(job('a', 'running'));
    await pause();
    assert.deepEqual(
      finished.map((j) => j.state),
      ['done'],
    );
    assert.equal(follower.current(), null);
  });

  it('serveur redémarré : tâche perdue', async () => {
    const { follower, finished } = setup(() => null);
    follower.follow(job('a', 'running'));
    await pause();
    assert.equal(finished[0].code, 'SEPARATION_LOST');
  });

  it('nouvelle tâche avant la fin du suivi : les deux sont menées au bout', async () => {
    const { follower, finished } = setup(async (id) => {
      await pause(5); // réponse de « a » encore en route quand « b » commence
      return job(id, 'done', id === 'a' ? 1 : 2);
    });
    follower.follow(job('a', 'running', 1));
    await pause(3);
    follower.follow(job('b', 'running', 2));
    await pause(60);
    assert.deepEqual(finished.map((j) => j.songId).sort(), ['a', 'b']);
  });

  it('page rechargée : reprend une tâche en cours, montre un échec une seule fois', async () => {
    const failed = setup((id) => job(id, 'error'));
    await failed.follower.resume('a');
    await failed.follower.resume('a');
    assert.equal(failed.finished.length, 1);
    const old = setup((id) => job(id, 'done'));
    await old.follower.resume('a');
    assert.equal(old.finished.length, 0);
  });
});
