// @ts-check
/**
 * Conversion de la musique d'une chanson en MP3 (niveau écriture).
 * @module controllers/audioController
 */
import { SongEditError } from '../services/songEditService.js';

/**
 * @param {import('../services/catalogService.js').Catalog} catalog
 * @param {import('../services/audioConvertService.js').AudioConverter} audio
 */
export function createAudioController(catalog, audio) {
  return {
    /**
     * POST /api/songs/:id/convert-audio — convertit la musique en MP3.
     * Corps : `{ expectedModifiedAt: number, dryRun?: boolean }`.
     * Réponse : `{ data: { plan: { from, to, replaces, keepOriginal, txtFiles }, song, backup,
     * headers } }`.
     *
     * @param {import('express').Request<{ id: string }>} req
     * @param {import('express').Response} res
     */
    async convert(req, res) {
      if (catalog.getStatus().state !== 'ready') {
        res
          .status(503)
          .json({ error: { code: 'CATALOG_LOADING', message: 'Song catalog is not ready' } });
        return;
      }
      const { expectedModifiedAt, dryRun } = req.body ?? {};
      if (
        typeof expectedModifiedAt !== 'number' ||
        (dryRun !== undefined && typeof dryRun !== 'boolean')
      ) {
        res.status(400).json({
          error: {
            code: 'INVALID_REQUEST',
            message: 'Expected { expectedModifiedAt: number, dryRun?: boolean }',
          },
        });
        return;
      }
      try {
        res.json({ data: await audio.convertToMp3(req.params.id, { expectedModifiedAt, dryRun }) });
      } catch (error) {
        if (!(error instanceof SongEditError)) throw error;
        res.status(error.status).json({
          error: {
            code: error.code,
            message: error.message,
            ...(error.params ? { params: error.params } : {}),
          },
        });
      }
    },
  };
}
