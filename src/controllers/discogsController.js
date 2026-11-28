// @ts-check
/**
 * Recherche d'informations sur Discogs pour une chanson (niveau écriture : sert à corriger
 * #ARTIST, #TITLE, #YEAR et #GENRE ; l'enregistrement passe par PATCH /headers, comme pour
 * MusicBrainz).
 * @module controllers/discogsController
 */
import { DISCOGS_ID_PATTERN } from '../parsers/discogs.js';
import { duetMarkOf } from '../parsers/naming.js';
import { DiscogsError } from '../services/discogsService.js';

const SONG_NOT_FOUND = Object.freeze({ code: 'SONG_NOT_FOUND', message: 'Song not found' });

/**
 * @param {import('../services/catalogService.js').Catalog} catalog
 * @param {import('../services/discogsService.js').Discogs} discogs
 */
export function createDiscogsController(catalog, discogs) {
  /**
   * @param {import('express').Response} res
   * @param {unknown} error
   */
  function sendError(res, error) {
    if (!(error instanceof DiscogsError)) throw error;
    res.status(error.status).json({ error: { code: error.code, message: error.message } });
  }

  return {
    /**
     * GET /api/songs/:id/discogs — disques contenant la chanson.
     * Réponse : `{ data: { candidates: DiscogsCandidate[] } }` ; 503 DISCOGS_NOT_CONFIGURED
     * sans DISCOGS_TOKEN.
     *
     * @param {import('express').Request<{ id: string }>} req
     * @param {import('express').Response} res
     */
    async search(req, res) {
      const song = catalog.getSong(req.params.id);
      if (!song) {
        res.status(404).json({ error: SONG_NOT_FOUND });
        return;
      }
      if (!song.artist || !song.title) {
        res.status(422).json({
          error: { code: 'MUSICBRAINZ_NO_QUERY', message: 'Artist and title are needed to search' },
        });
        return;
      }
      try {
        res.json({ data: { candidates: await discogs.search(song.artist, song.title) } });
      } catch (error) {
        sendError(res, error);
      }
    },

    /**
     * GET /api/songs/:id/discogs/:resultId — valeurs proposées pour le disque choisi
     * (« master:123 » ou « release:456 »). Réponse : `{ data: { suggestion } }`.
     *
     * @param {import('express').Request<{ id: string, resultId: string }>} req
     * @param {import('express').Response} res
     */
    async suggest(req, res) {
      const song = catalog.getSong(req.params.id);
      if (!song) {
        res.status(404).json({ error: SONG_NOT_FOUND });
        return;
      }
      // Identifiant vérifié : il est inséré dans l'URL appelée sur Discogs.
      if (!DISCOGS_ID_PATTERN.test(req.params.resultId)) {
        res.status(400).json({ error: { code: 'INVALID_REQUEST', message: 'Invalid Discogs id' } });
        return;
      }
      try {
        const suggestion = await discogs.suggest(req.params.resultId, song.title ?? '');
        // Duo : le titre proposé garde la marque de duo de la chanson (« … [DUET] »).
        const mark = duetMarkOf(song.title ?? '');
        if (suggestion.title && mark) suggestion.title = `${suggestion.title}${mark}`;
        res.json({ data: { suggestion } });
      } catch (error) {
        sendError(res, error);
      }
    },
  };
}
