// @ts-check
import assert from 'node:assert/strict';
import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import { createMvsep } from '../../src/services/mvsepService.js';

const TOKEN = 'cle-secrete';

/** @param {unknown} body @param {ResponseInit} [init] */
const json = (body, init) => new Response(JSON.stringify(body), init);

/**
 * Client dont les réponses sont données dans l'ordre (une Error = coupure réseau) ; la
 * dernière est répétée.
 * @param {(() => Response | Error)[]} replies
 * @param {Partial<Parameters<typeof createMvsep>[0]>} [options]
 */
function setup(replies, options = {}) {
  /** @type {{ url: string, init: RequestInit | undefined }[]} */
  const calls = [];
  /** @type {string[]} */
  const logs = [];
  const mvsep = createMvsep({
    token: TOKEN,
    pollMs: 0,
    logger: { info: (text) => logs.push(text), warn: (text) => logs.push(text) },
    fetch: async (input, init) => {
      const reply = replies[Math.min(calls.length, replies.length - 1)]();
      calls.push({ url: String(input), init });
      if (reply instanceof Error) throw reply;
      return reply;
    },
    ...options,
  });
  return { mvsep, calls, logs };
}

const DONE = () =>
  json({
    status: 'done',
    data: { files: [{ url: 'https://mvsep.com/i.mp3', download: 'i_instrum.mp3' }] },
  });
const WAITING = () => json({ status: 'waiting', data: { current_order: 4 } });

describe('createMvsep', () => {
  /** @type {string} */
  let dir;
  /** @type {string} */
  let song;
  before(async () => {
    dir = await mkdtemp(path.join(tmpdir(), 'usm-mvsep-'));
    song = path.join(dir, 'Artiste - Titre.mp3');
    await writeFile(song, 'musique');
  });
  after(() => rm(dir, { recursive: true, force: true }));

  describe('submit', () => {
    it('sans clé : aucune requête', async () => {
      const { mvsep, calls } = setup([DONE], { token: null });
      assert.equal(mvsep.isConfigured(), false);
      await assert.rejects(mvsep.submit(song), { code: 'MVSEP_NOT_CONFIGURED', status: 503 });
      assert.equal(calls.length, 0);
    });

    it('envoie le fichier sous un nom neutre, jamais en démo publique', async () => {
      const { mvsep, calls } = setup([() => json({ success: true, data: { hash: 'h1' } })]);
      assert.equal(await mvsep.submit(song), 'h1');
      assert.equal(calls[0].url, 'https://mvsep.com/api/separation/create');
      assert.equal(calls[0].init?.method, 'POST');
      assert.equal(calls[0].init?.redirect, 'error'); // la clé ne suit aucune redirection
      const form = /** @type {FormData} */ (calls[0].init?.body);
      assert.equal(form.get('api_token'), TOKEN);
      assert.equal(form.get('sep_type'), '40');
      assert.equal(form.get('output_format'), '0');
      assert.equal(form.get('is_demo'), '0');
      const audio = /** @type {File} */ (form.get('audiofile'));
      assert.equal(audio.name, 'audio.mp3');
      assert.equal(await audio.text(), 'musique');
    });

    it('clé refusée, demande refusée (avec la raison), service en panne', async () => {
      await assert.rejects(setup([() => json({}, { status: 401 })]).mvsep.submit(song), {
        code: 'MVSEP_UNAUTHORIZED',
      });
      const refusal = () =>
        json({ success: false, data: { message: 'No credits' } }, { status: 400 });
      await assert.rejects(setup([refusal]).mvsep.submit(song), {
        code: 'MVSEP_REJECTED',
        params: { reason: 'No credits' },
      });
      await assert.rejects(setup([() => new Response('<html>')]).mvsep.submit(song), {
        code: 'MVSEP_UNAVAILABLE',
      });
      await assert.rejects(setup([() => json({}, { status: 429 })]).mvsep.submit(song), {
        code: 'MVSEP_BUSY',
      });
    });

    it('coupure réseau : un seul envoi (un doublon coûterait des crédits)', async () => {
      const { mvsep, calls } = setup([() => new Error('réseau')]);
      await assert.rejects(mvsep.submit(song), { code: 'MVSEP_UNAVAILABLE' });
      assert.equal(calls.length, 1);
    });

    it('la clé n’apparaît ni dans le journal ni dans l’erreur', async () => {
      const { mvsep, logs } = setup([
        () => json({ success: false, data: { message: `Bad key ${TOKEN}` } }),
      ]);
      const error = await mvsep.submit(song).catch((e) => e);
      assert.equal(JSON.stringify([logs, error.message, error.params]).includes(TOKEN), false);
    });
  });

  describe('waitForResult', () => {
    it('suit les étapes jusqu’aux fichiers', async () => {
      const { mvsep, calls } = setup([WAITING, () => json({ status: 'merging' }), DONE]);
      /** @type {unknown[]} */
      const steps = [];
      const files = await mvsep.waitForResult('h/1', (status) => steps.push(status));
      assert.deepEqual(files, [{ name: 'i_instrum.mp3', url: 'https://mvsep.com/i.mp3' }]);
      assert.deepEqual(steps, [
        { state: 'waiting', position: 4 },
        { state: 'processing', position: null },
      ]);
      assert.equal(calls[0].url, 'https://mvsep.com/api/separation/get?hash=h%2F1');
    });

    it('coupure, panne, page HTML ou 429 passagers : on réessaie', async () => {
      const { mvsep } = setup([
        () => new Error('réseau'),
        () => json({}, { status: 502 }),
        () => new Response('<html>'),
        () => json({}, { status: 429, headers: { 'Retry-After': '0' } }),
        () => json({ status: 'not_found' }),
        DONE,
      ]);
      assert.equal((await mvsep.waitForResult('h')).length, 1);
    });

    it('échec, séparation inconnue, délai dépassé', async () => {
      const failed = () => json({ status: 'failed', data: { message: 'Bad file' } });
      await assert.rejects(setup([failed]).mvsep.waitForResult('h'), {
        code: 'MVSEP_FAILED',
        params: { reason: 'Bad file' },
      });
      await assert.rejects(setup([() => json({ status: 'not_found' })]).mvsep.waitForResult('h'), {
        code: 'MVSEP_FAILED',
      });
      await assert.rejects(setup([WAITING], { maxWaitMs: 0 }).mvsep.waitForResult('h'), {
        code: 'MVSEP_TIMEOUT',
      });
    });
  });

  describe('download', () => {
    const target = () => path.join(dir, 'piste.tmp');
    const redirect = (/** @type {string} */ location) => () =>
      new Response(null, { status: 302, headers: { location } });

    it('enregistre le fichier, redirection interne comprise', async () => {
      const { mvsep, calls } = setup([
        redirect('https://de.mvsep.com/f'),
        () => new Response('mp3'),
      ]);
      await mvsep.download('https://mvsep.com/f', target());
      assert.equal(await readFile(target(), 'utf8'), 'mp3');
      assert.equal(calls[1].url, 'https://de.mvsep.com/f');
      await rm(target());
    });

    it('autre site refusé, directement ou par redirection', async () => {
      const direct = setup([DONE]);
      await assert.rejects(direct.mvsep.download('https://evil.test/f', target()), {
        code: 'MVSEP_UNEXPECTED_RESULT',
      });
      assert.equal(direct.calls.length, 0);
      const moved = setup([redirect('http://127.0.0.1/f')]);
      await assert.rejects(moved.mvsep.download('https://mvsep.com/f', target()), {
        code: 'MVSEP_UNEXPECTED_RESULT',
      });
      assert.equal(moved.calls.length, 1);
    });

    it('fichier trop gros : refusé, rien ne reste sur le disque', async () => {
      const { mvsep } = setup([() => new Response('0123456789')], { maxBytes: 5 });
      await assert.rejects(mvsep.download('https://mvsep.com/f', target()), {
        code: 'MVSEP_UNEXPECTED_RESULT',
      });
      assert.deepEqual(await readdir(dir), ['Artiste - Titre.mp3']);
    });

    it('coupure passagère : réessaie ; panne durable : erreur', async () => {
      const { mvsep } = setup([() => new Error('réseau'), () => new Response('mp3')]);
      await mvsep.download('https://mvsep.com/f', target());
      assert.equal(await readFile(target(), 'utf8'), 'mp3');
      await rm(target());
      const broken = setup([() => json({}, { status: 500 })]);
      await assert.rejects(broken.mvsep.download('https://mvsep.com/f', target()), {
        code: 'MVSEP_UNAVAILABLE',
      });
      assert.equal(broken.calls.length, 3);
    });
  });
});
