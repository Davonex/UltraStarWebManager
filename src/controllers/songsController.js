// @ts-check
/**
 * Contrôleur des chansons.
 * @module controllers/songsController
 */

/** Durée de cache navigateur (l'URL contient la date de modification du .txt). */
const COVER_MAX_AGE = '7d';
const AUDIO_MAX_AGE = '1h';
const VIDEO_MAX_AGE = '1h';

/** Codes d'erreur renvoyés selon l'état du catalogue. */
const UNAVAILABLE_ERRORS = Object.freeze({
  'not-configured': { code: 'SONG_DIR_NOT_CONFIGURED', message: 'SONG_DIR is not configured' },
  error: { code: 'CATALOG_UNAVAILABLE', message: 'Song catalog could not be loaded' },
  empty: { code: 'CATALOG_LOADING', message: 'Song catalog is loading' },
  loading: { code: 'CATALOG_LOADING', message: 'Song catalog is loading' },
});

const SONG_NOT_FOUND = Object.freeze({ code: 'SONG_NOT_FOUND', message: 'Song not found' });
const COVER_NOT_FOUND = Object.freeze({ code: 'COVER_NOT_FOUND', message: 'Cover not found' });
const BACKGROUND_NOT_FOUND = Object.freeze({
  code: 'BACKGROUND_NOT_FOUND',
  message: 'Background not found',
});
const AUDIO_NOT_FOUND = Object.freeze({ code: 'AUDIO_NOT_FOUND', message: 'Audio file not found' });
const VIDEO_NOT_FOUND = Object.freeze({ code: 'VIDEO_NOT_FOUND', message: 'Video file not found' });
const INSTRUMENTAL_NOT_FOUND = Object.freeze({
  code: 'INSTRUMENTAL_NOT_FOUND',
  message: 'Instrumental track not found',
});

import { SongEditError } from '../services/songEditService.js';

/** Au-delà (ms), l'ouverture d'une fiche est signalée dans le journal avec ses étapes. */
export const SLOW_DETAILS_MS = 2000;

/**
 * @param {import('../services/catalogService.js').Catalog} catalog
 * @param {import('../services/songEditService.js').SongEditor} editor
 * @param {import('../services/videoConvertService.js').VideoConverter} videos
 * @param {object} [options]
 * @param {Pick<Console, 'warn'>} [options.logger]  Journal (avertissement si une fiche est lente).
 * @param {number} [options.slowMs]  Seuil de lenteur (ms), réglable pour les tests.
 * @param {import('../services/facetImageService.js').FacetImages} [options.facetImages]
 *   Pochettes des catégories, relues avec la bibliothèque (bouton « Actualiser »).
 * @param {() => boolean} [options.canCreateInstrumental]  Clé MVSEP configurée ?
 */
export function createSongsController(
  catalog,
  editor,
  videos,
  {
    logger = console,
    slowMs = SLOW_DETAILS_MS,
    facetImages,
    canCreateInstrumental = () => false,
  } = {},
) {
  /**
   * Répond 503 si le catalogue n'est pas prêt.
   * @param {import('express').Response} res
   * @returns {boolean} true si le catalogue est prêt.
   */
  function ensureReady(res) {
    const { state } = catalog.getStatus();
    if (state === 'ready') return true;
    res.status(503).json({ error: UNAVAILABLE_ERRORS[state] });
    return false;
  }

  /**
   * Envoie un fichier de la chanson (pochette, audio…) depuis son dossier.
   *
   * @param {import('express').Request<{ id: string }>} req
   * @param {import('express').Response} res
   * @param {import('express').NextFunction} next
   * @param {object} options
   * @param {keyof import('../services/catalogService.js').SongFiles} options.kind
   * @param {{ code: string, message: string }} options.notFound
   * @param {string} options.maxAge
   */
  function sendSongFile(req, res, next, { kind, notFound, maxAge }) {
    if (!ensureReady(res)) return;
    const song = catalog.getSong(req.params.id);
    if (!song) {
      res.status(404).json({ error: SONG_NOT_FOUND });
      return;
    }
    const fileName = song.files[kind];
    const folder = catalog.resolveSongFolder(song);
    if (!fileName || !folder) {
      res.status(404).json({ error: notFound });
      return;
    }
    // root = dossier de la chanson : send() refuse tout chemin qui en sortirait.
    res.sendFile(
      fileName,
      { root: folder, dotfiles: 'allow', maxAge, headers: { 'X-Content-Type-Options': 'nosniff' } },
      (error) => {
        if (!error || res.headersSent) return;
        if (/** @type {NodeJS.ErrnoException} */ (error).code === 'ENOENT') {
          res.status(404).json({ error: notFound });
        } else {
          next(error);
        }
      },
    );
  }

  return {
    /**
     * GET /api/songs — liste complète des chansons (le filtrage se fait côté navigateur).
     * Réponse : `{ data: Song[], meta: { count, scannedAt, durationMs, skipped, errors } }`.
     *
     * @param {import('express').Request} _req
     * @param {import('express').Response} res
     */
    listSongs(_req, res) {
      if (!ensureReady(res)) return;
      const status = catalog.getStatus();
      res.json({
        data: catalog.getSongs(),
        meta: {
          count: status.count,
          scannedAt: status.scannedAt,
          durationMs: status.durationMs,
          skipped: status.skipped.length,
          errors: status.errors.length,
        },
      });
    },

    /**
     * GET /api/songs/:id/lyrics — paroles et moment de chaque syllabe (relit le .txt) :
     * `{ data: { bpm, gap, relative, tempoChanges, lines: [{ player, start, end,
     * syllables: [{ start, end, text, type }] }] } }` (temps en secondes).
     *
     * @param {import('express').Request<{ id: string }>} req
     * @param {import('express').Response} res
     */
    async getLyrics(req, res) {
      if (!ensureReady(res)) return;
      const song = catalog.getSong(req.params.id);
      const lyrics = song ? await catalog.readLyrics(song) : null;
      if (!lyrics) {
        res.status(404).json({ error: SONG_NOT_FOUND });
        return;
      }
      res.json({ data: lyrics });
    },

    /**
     * GET /api/songs/:id — détail complet d'une chanson (relit son .txt).
     * Réponse : `{ data: { song, details } }`.
     *
     * @param {import('express').Request<{ id: string }>} req
     * @param {import('express').Response} res
     */
    async getSong(req, res) {
      if (!ensureReady(res)) return;
      const song = catalog.getSong(req.params.id);
      if (!song) {
        res.status(404).json({ error: SONG_NOT_FOUND });
        return;
      }
      // Temps de chaque étape : écrit dans le journal si l'ensemble dépasse slowMs.
      const started = performance.now();
      const details = await catalog.readDetails(song);
      const afterRead = performance.now();
      if (!details) {
        res.status(404).json({ error: SONG_NOT_FOUND });
        return;
      }
      // ReplayGain : lu au scan du catalogue (relu après chaque modification).
      const [video, ffmpeg] = await Promise.all([
        videos.describe(song),
        videos.isFfmpegAvailable(),
      ]);
      const total = performance.now() - started;
      if (total > slowMs) {
        logger.warn(
          `Slow song details ${song.folder}: ${Math.round(total)} ms ` +
            `(txt + folder ${Math.round(afterRead - started)} ms, ` +
            `video/ffprobe ${Math.round(performance.now() - afterRead)} ms)`,
        );
      }
      // Chemin absolu du dossier (bouton « copier ») : niveau écriture seulement, il révèle
      // l'organisation des disques du PC serveur.
      const role = res.locals.role;
      const folderPath =
        role === 'write' || role === 'admin' ? catalog.resolveSongFolder(song) : null;
      res.json({
        data: {
          song,
          details: {
            ...details,
            video,
            replayGain: song.replayGain,
            ffmpeg,
            folderPath,
            canCreateInstrumental: canCreateInstrumental(),
          },
        },
      });
    },

    /**
     * PATCH /api/songs/:id/headers — modifie des en-têtes (EDITION, TAGS, CREATOR).
     * Corps : `{ values: { EDITION?: string | null, … }, expectedModifiedAt: number, dryRun?: boolean }`.
     * Réponse : `{ data: { changes, song, backup } }` (simulation : rien n'est écrit).
     *
     * @param {import('express').Request<{ id: string }>} req
     * @param {import('express').Response} res
     */
    async editHeaders(req, res) {
      if (!ensureReady(res)) return;
      const { values, expectedModifiedAt, dryRun } = req.body ?? {};
      if (
        values === null ||
        typeof values !== 'object' ||
        Array.isArray(values) ||
        Object.keys(values).length === 0 ||
        typeof expectedModifiedAt !== 'number' ||
        (dryRun !== undefined && typeof dryRun !== 'boolean')
      ) {
        res
          .status(400)
          .json({ error: { code: 'INVALID_REQUEST', message: 'Invalid request body' } });
        return;
      }
      try {
        const result = await editor.editHeaders(req.params.id, {
          values,
          expectedModifiedAt,
          dryRun,
        });
        res.json({ data: result });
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

    /**
     * POST /api/songs/:id/convert-utf8 — convertit le fichier en UTF-8 sans BOM.
     * Corps : `{ expectedModifiedAt: number, dryRun?: boolean }`.
     * Réponse : `{ data: { changed, from, song, backup } }`.
     *
     * @param {import('express').Request<{ id: string }>} req
     * @param {import('express').Response} res
     */
    async convertToUtf8(req, res) {
      if (!ensureReady(res)) return;
      const { expectedModifiedAt, dryRun } = req.body ?? {};
      if (
        typeof expectedModifiedAt !== 'number' ||
        (dryRun !== undefined && typeof dryRun !== 'boolean')
      ) {
        res
          .status(400)
          .json({ error: { code: 'INVALID_REQUEST', message: 'Invalid request body' } });
        return;
      }
      try {
        res.json({
          data: await editor.convertToUtf8(req.params.id, { expectedModifiedAt, dryRun }),
        });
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

    /**
     * POST /api/songs/:id/repair-text — répare les caractères mal encodés (« Ã© » → « é »).
     * Corps : `{ expectedModifiedAt: number, dryRun?: boolean }`.
     * Réponse : `{ data: { changes: [{ line, before, after }], song, backup } }`.
     *
     * @param {import('express').Request<{ id: string }>} req
     * @param {import('express').Response} res
     */
    async repairText(req, res) {
      if (!ensureReady(res)) return;
      const { expectedModifiedAt, dryRun } = req.body ?? {};
      if (
        typeof expectedModifiedAt !== 'number' ||
        (dryRun !== undefined && typeof dryRun !== 'boolean')
      ) {
        res
          .status(400)
          .json({ error: { code: 'INVALID_REQUEST', message: 'Invalid request body' } });
        return;
      }
      try {
        res.json({
          data: await editor.repairText(req.params.id, { expectedModifiedAt, dryRun }),
        });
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

    /**
     * POST /api/songs/:id/migrate-format — passage au format 1.1.0 (UTF-8 sans BOM).
     * Corps : `{ expectedModifiedAt, dryRun? }`. Réponse : `{ data: { changes: [{ before, after }],
     * from, song, backup } }` ; `dryRun: true` liste seulement les lignes d'en-tête modifiées.
     * Erreur 422 FORMAT_RELATIVE pour un fichier en mode relatif.
     *
     * @param {import('express').Request<{ id: string }>} req
     * @param {import('express').Response} res
     */
    async migrateFormat(req, res) {
      if (!ensureReady(res)) return;
      const { expectedModifiedAt, dryRun } = req.body ?? {};
      if (
        typeof expectedModifiedAt !== 'number' ||
        (dryRun !== undefined && typeof dryRun !== 'boolean')
      ) {
        res
          .status(400)
          .json({ error: { code: 'INVALID_REQUEST', message: 'Invalid request body' } });
        return;
      }
      try {
        res.json({
          data: await editor.migrateFormat(req.params.id, { expectedModifiedAt, dryRun }),
        });
      } catch (error) {
        if (!(error instanceof SongEditError)) throw error;
        res.status(error.status).json({ error: { code: error.code, message: error.message } });
      }
    },

    /**
     * POST /api/catalog/rescan — relit tous les fichiers .txt de SONG_DIR, et les pochettes
     * des catégories (décennies, éditions…) ajoutées depuis le démarrage.
     * Réponse : `{ data: { count, scannedAt, durationMs, skipped, errors } }`.
     *
     * @param {import('express').Request} _req
     * @param {import('express').Response} res
     */
    async rescan(_req, res) {
      const [status] = await Promise.all([catalog.load(), facetImages?.load()]);
      if (status.state !== 'ready') {
        res.status(503).json({ error: UNAVAILABLE_ERRORS[status.state] });
        return;
      }
      res.json({
        data: {
          count: status.count,
          scannedAt: status.scannedAt,
          durationMs: status.durationMs,
          skipped: status.skipped.length,
          errors: status.errors.length,
        },
      });
    },

    /**
     * GET /api/songs/:id/cover — image de pochette d'une chanson.
     *
     * @param {import('express').Request<{ id: string }>} req
     * @param {import('express').Response} res
     * @param {import('express').NextFunction} next
     */
    getCover(req, res, next) {
      sendSongFile(req, res, next, {
        kind: 'cover',
        notFound: COVER_NOT_FOUND,
        maxAge: COVER_MAX_AGE,
      });
    },

    /**
     * GET /api/songs/:id/background — image de fond (#BACKGROUND), affichée par l'écran
     * « Soirée » du Juke box quand la chanson n'a pas de vidéo lisible.
     *
     * @param {import('express').Request<{ id: string }>} req
     * @param {import('express').Response} res
     * @param {import('express').NextFunction} next
     */
    getBackground(req, res, next) {
      sendSongFile(req, res, next, {
        kind: 'background',
        notFound: BACKGROUND_NOT_FOUND,
        maxAge: COVER_MAX_AGE,
      });
    },

    /**
     * GET /api/songs/:id/audio — fichier audio complet. Les requêtes partielles (Range)
     * sont gérées : le navigateur peut se positionner directement au début de la preview.
     *
     * @param {import('express').Request<{ id: string }>} req
     * @param {import('express').Response} res
     * @param {import('express').NextFunction} next
     */
    getAudio(req, res, next) {
      sendSongFile(req, res, next, {
        kind: 'audio',
        notFound: AUDIO_NOT_FOUND,
        maxAge: AUDIO_MAX_AGE,
      });
    },

    /**
     * GET /api/songs/:id/instrumental — piste instrumentale (#INSTRUMENTAL), requêtes
     * partielles (Range) gérées : la vue « Paroles » change de piste sans repartir du début.
     *
     * @param {import('express').Request<{ id: string }>} req
     * @param {import('express').Response} res
     * @param {import('express').NextFunction} next
     */
    getInstrumental(req, res, next) {
      sendSongFile(req, res, next, {
        kind: 'instrumental',
        notFound: INSTRUMENTAL_NOT_FOUND,
        maxAge: AUDIO_MAX_AGE,
      });
    },

    /**
     * GET /api/songs/:id/video — fichier vidéo (lu sans le son par l'interface), requêtes
     * partielles (Range) gérées pour se positionner.
     *
     * @param {import('express').Request<{ id: string }>} req
     * @param {import('express').Response} res
     * @param {import('express').NextFunction} next
     */
    getVideo(req, res, next) {
      sendSongFile(req, res, next, {
        kind: 'video',
        notFound: VIDEO_NOT_FOUND,
        maxAge: VIDEO_MAX_AGE,
      });
    },
  };
}
