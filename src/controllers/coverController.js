// @ts-check
/**
 * Pochettes proposées par Discogs ou MusicBrainz : aperçu et enregistrement (niveau écriture).
 * @module controllers/coverController
 */
import { SongEditError } from '../services/songEditService.js';

const MIME = Object.freeze({ jpg: 'image/jpeg', png: 'image/png' });

/**
 * @param {import('../services/coverService.js').Covers} covers
 */
export function createCoverController(covers) {
  /**
   * @param {import('express').Response} res
   * @param {unknown} error
   */
  function sendError(res, error) {
    if (!(error instanceof SongEditError)) throw error;
    res.status(error.status).json({ error: { code: error.code, message: error.message } });
  }

  return {
    /**
     * GET /api/cover-preview?url=… — image relayée par le serveur (Discogs ou Cover Art
     * Archive seulement), pour l'afficher sous CSP stricte.
     *
     * @param {import('express').Request} req
     * @param {import('express').Response} res
     */
    async preview(req, res) {
      const { url } = req.query;
      if (typeof url !== 'string' || url.length > 2000) {
        res.status(400).json({ error: { code: 'INVALID_REQUEST', message: 'url is required' } });
        return;
      }
      try {
        const { data, type } = await covers.preview(url);
        res.set('Cache-Control', 'private, max-age=3600');
        res.type(MIME[type]).send(data);
      } catch (error) {
        sendError(res, error);
      }
    },

    /**
     * POST /api/songs/:id/cover — enregistre la pochette choisie et met à jour #COVER.
     * Corps : `{ url, expectedModifiedAt }`. Réponse : `{ data: { song, file, coverBackup,
     * backup } }`.
     *
     * @param {import('express').Request<{ id: string }>} req
     * @param {import('express').Response} res
     */
    async setCover(req, res) {
      const { url, expectedModifiedAt } = req.body ?? {};
      if (typeof url !== 'string' || typeof expectedModifiedAt !== 'number') {
        res
          .status(400)
          .json({ error: { code: 'INVALID_REQUEST', message: 'Invalid request body' } });
        return;
      }
      try {
        res.json({ data: await covers.setCover(req.params.id, { url, expectedModifiedAt }) });
      } catch (error) {
        sendError(res, error);
      }
    },
  };
}
