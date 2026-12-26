// @ts-check
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createInstrumentalController } from '../../src/controllers/instrumentalController.js';
import { SongEditError } from '../../src/services/songEditService.js';

const ITEM = { expectedModifiedAt: 1, targetId: 't', targetExpectedModifiedAt: 1 };

/** Réponse Express minimale : garde le statut et le corps JSON. */
function fakeResponse() {
  const res = {
    statusCode: 200,
    /** @type {any} */ body: null,
    /** @param {number} code */
    status(code) {
      res.statusCode = code;
      return res;
    },
    /** @param {unknown} body */
    json(body) {
      res.body = body;
      return res;
    },
  };
  return res;
}

describe('instrumentalController', () => {
  it('une erreur d’un élément n’interrompt pas le lot : code par élément, variables transmises', async () => {
    const merger = {
      listCandidates: async () => [],
      /** @param {{ id: string }} request */
      merge: async ({ id }) => {
        if (id === 'locked') throw Object.assign(new Error('busy'), { code: 'EPERM' });
        if (id === 'crash') throw new Error('boom');
        if (id === 'encoding') {
          throw new SongEditError('UNENCODABLE_CHARACTER', 'x', 422, {
            character: '😀',
            encoding: 'windows-1252',
          });
        }
        return { backups: ['b.txt'] };
      },
    };
    const catalog = /** @type {any} */ ({ getStatus: () => ({ state: 'ready' }) });
    const errors = [];
    const controller = createInstrumentalController(
      catalog,
      /** @type {any} */ (merger),
      /** @type {any} */ (null),
      {
        error: (/** @type {unknown} */ e) => errors.push(e),
      },
    );
    const res = fakeResponse();
    const ids = ['locked', 'crash', 'encoding', 'ok'];
    await controller.merge(
      /** @type {any} */ ({ body: { items: ids.map((id) => ({ ...ITEM, id })) } }),
      /** @type {any} */ (res),
    );
    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.body.data.results, [
      { id: 'locked', status: 'error', code: 'FILE_LOCKED' },
      { id: 'crash', status: 'error', code: 'INTERNAL_ERROR' },
      {
        id: 'encoding',
        status: 'error',
        code: 'UNENCODABLE_CHARACTER',
        params: { character: '😀', encoding: 'windows-1252' },
      },
      { id: 'ok', status: 'merged', backups: ['b.txt'] },
    ]);
    assert.equal(errors.length, 2);
  });
});
