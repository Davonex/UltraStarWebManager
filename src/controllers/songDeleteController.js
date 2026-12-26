// @ts-check
/**
 * Suppression d'une chanson ou de son dossier (niveau admin).
 * @module controllers/songDeleteController
 */
import { SongEditError } from '../services/songEditService.js';

const INVALID_REQUEST = Object.freeze({
  code: 'INVALID_REQUEST',
  message: "Expected dryRun: true, or { scope: 'song' | 'folder', expected }",
});
const NOT_READY = Object.freeze({ code: 'CATALOG_LOADING', message: 'Song catalog is not ready' });
const SCOPES = new Set(['song', 'folder']);

/**
 * @param {import('../services/catalogService.js').Catalog} catalog
 * @param {import('../services/songDeleteService.js').SongDeleter} deleter
 */
export function createSongDeleteController(catalog, deleter) {
  return {
    /**
     * POST /api/songs/:id/delete
     * - `{ dryRun: true }` → `{ data: DeletePlan }` (rien n'est supprimé) ;
     * - `{ scope: 'song' | 'folder', expected }` → `{ data: { backup } }`.
     * @param {import('express').Request<{ id: string }>} req
     * @param {import('express').Response} res
     */
    async remove(req, res) {
      if (catalog.getStatus().state !== 'ready') {
        res.status(503).json({ error: NOT_READY });
        return;
      }
      const { dryRun, scope, expected } = req.body ?? {};
      const isDelete = dryRun === undefined && SCOPES.has(scope) && typeof expected === 'string';
      if (dryRun !== true && !isDelete) {
        res.status(400).json({ error: INVALID_REQUEST });
        return;
      }
      try {
        const data = isDelete
          ? await deleter.apply(req.params.id, { scope, expected })
          : await deleter.preview(req.params.id);
        res.json({ data });
      } catch (error) {
        if (!(error instanceof SongEditError)) throw error;
        res.status(error.status).json({ error: { code: error.code, message: error.message } });
      }
    },
  };
}
