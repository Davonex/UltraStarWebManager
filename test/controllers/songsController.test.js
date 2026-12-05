// @ts-check
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createSongsController } from '../../src/controllers/songsController.js';

/** Réponse Express minimale : garde le statut et le JSON envoyés. */
function fakeResponse() {
  return {
    locals: { role: 'read' },
    statusCode: 200,
    /** @type {unknown} */
    body: undefined,
    /** @param {number} code */
    status(code) {
      this.statusCode = code;
      return this;
    },
    /** @param {unknown} body */
    json(body) {
      this.body = body;
      return this;
    },
  };
}

/**
 * Contrôleur avec un catalogue et un service vidéo factices ; `videoDelayMs` simule un
 * ffprobe lent.
 * @param {number} videoDelayMs
 */
function setup(videoDelayMs) {
  const song = { id: 's1', folder: 'Artiste - Titre' };
  const catalog = {
    getStatus: () => ({ state: 'ready' }),
    getSong: (/** @type {string} */ id) => (id === song.id ? song : null),
    readDetails: async () => ({ headers: [] }),
    resolveSongFolder: () => null,
  };
  const videos = {
    describe: () => new Promise((resolve) => setTimeout(() => resolve(null), videoDelayMs)),
    isFfmpegAvailable: async () => true,
  };
  /** @type {string[]} */
  const warnings = [];
  const controller = createSongsController(
    /** @type {any} */ (catalog),
    /** @type {any} */ ({}),
    /** @type {any} */ (videos),
    { logger: { warn: (message) => warnings.push(message) }, slowMs: 30 },
  );
  return { controller, warnings };
}

describe('songsController — ouverture lente d’une fiche', () => {
  it('signale dans le journal le temps de chaque étape quand la fiche est lente', async () => {
    const { controller, warnings } = setup(60);
    const res = fakeResponse();
    await controller.getSong(
      /** @type {any} */ ({ params: { id: 's1' } }),
      /** @type {any} */ (res),
    );
    assert.equal(res.statusCode, 200);
    assert.equal(warnings.length, 1);
    assert.match(
      warnings[0],
      /Slow song details Artiste - Titre: \d+ ms \(txt \+ folder \d+ ms, video\/ffprobe \d+ ms\)/,
    );
  });

  it('ne dit rien quand la fiche est rapide', async () => {
    const { controller, warnings } = setup(0);
    await controller.getSong(
      /** @type {any} */ ({ params: { id: 's1' } }),
      /** @type {any} */ (fakeResponse()),
    );
    assert.deepEqual(warnings, []);
  });
});
