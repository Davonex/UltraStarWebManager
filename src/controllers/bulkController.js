// @ts-check
/**
 * Corrections en masse. Chaque outil fonctionne en deux temps :
 * 1. simulation (`dryRun: true`) : liste des fichiers concernés, rien n'est écrit ;
 * 2. application sur les éléments choisis, chacun avec la date de modification vue lors de
 *    la simulation (un fichier modifié entre-temps est ignoré, jamais écrasé).
 *
 * @module controllers/bulkController
 */
import { mergeUsdxMisses } from '../parsers/playlistRepair.js';
import { SongEditError } from '../services/songEditService.js';

/** Nombre maximal d'éléments traités par requête (l'interface envoie des lots). */
export const MAX_BULK_ITEMS = 200;

/**
 * @param {unknown} items
 * @returns {items is { id: string, expectedModifiedAt: number }[]}
 */
function isValidItems(items) {
  return (
    Array.isArray(items) &&
    items.length > 0 &&
    items.length <= MAX_BULK_ITEMS &&
    items.every(
      (item) =>
        item !== null &&
        typeof item === 'object' &&
        typeof item.id === 'string' &&
        typeof item.expectedModifiedAt === 'number',
    )
  );
}

/**
 * @param {import('../services/catalogService.js').Catalog} catalog
 * @param {import('../services/songEditService.js').SongEditor} editor
 * @param {import('../services/videoConvertService.js').VideoConverter} videos
 * @param {import('../services/replayGainService.js').ReplayGainTool} replayGain
 * @param {import('../services/playlistService.js').Playlists} playlists
 * @param {Pick<import('../services/usdxService.js').Usdx, 'getLog'>} [usdx]  Journal
 *   d'UltraStar Deluxe (lignes de playlist qu'il n'a pas chargées).
 * @param {import('../services/audioConvertService.js').AudioConverter} [audio]  Conversion
 *   de la musique en MP3.
 */
export function createBulkController(catalog, editor, videos, replayGain, playlists, usdx, audio) {
  /**
   * Répond 503 si le catalogue n'est pas prêt.
   * @param {import('express').Response} res
   */
  function ensureReady(res) {
    if (catalog.getStatus().state === 'ready') return true;
    res
      .status(503)
      .json({ error: { code: 'CATALOG_LOADING', message: 'Song catalog is not ready' } });
    return false;
  }

  return {
    /**
     * POST /api/bulk/convert-video — conversion des vidéos en MP4 H.264, par lot.
     *
     * - `{ dryRun: true }` → `{ data: { available, items: [{ id, artist, title, file, container,
     *   codec, width, height, size, modifiedAt }] } }`
     * - `{ items: [{ id, expectedModifiedAt }] }` (au plus 200) → `202 { data: { batch } }` :
     *   le lot est traité en tâche de fond (suivre avec GET).
     *
     * @param {import('express').Request} req
     * @param {import('express').Response} res
     */
    async convertVideos(req, res) {
      if (!ensureReady(res)) return;
      const { dryRun, items } = req.body ?? {};
      if (dryRun === true) {
        res.json({ data: await videos.listCandidates() });
        return;
      }
      if (!isValidItems(items)) {
        res.status(400).json({
          error: {
            code: 'INVALID_REQUEST',
            message: `Expected dryRun: true, or 1 to ${MAX_BULK_ITEMS} items { id, expectedModifiedAt }`,
          },
        });
        return;
      }
      try {
        const batch = await videos.startBatch(
          items.map(({ id, expectedModifiedAt }) => ({ id, expectedModifiedAt })),
        );
        res.status(202).json({ data: { batch } });
      } catch (error) {
        if (!(error instanceof SongEditError)) throw error;
        res.status(error.status).json({ error: { code: error.code, message: error.message } });
      }
    },

    /**
     * GET /api/bulk/convert-video — état du lot en cours ou du dernier lot : `{ data: { batch } }`.
     * @param {import('express').Request} _req
     * @param {import('express').Response} res
     */
    getVideoBatch(_req, res) {
      res.json({ data: { batch: videos.getBatch() } });
    },

    /**
     * POST /api/bulk/convert-video/stop — arrête le lot après la vidéo en cours.
     * @param {import('express').Request} _req
     * @param {import('express').Response} res
     */
    stopVideoBatch(_req, res) {
      res.json({ data: { batch: videos.stopBatch() } });
    },

    /**
     * POST /api/bulk/extract-audio — création du MP3 des vidéos qui servent aussi de musique
     * (#MP3 = #VIDEO), par lot.
     *
     * - `{ dryRun: true }` → `{ data: { available, items: [{ id, artist, title, file, target,
     *   reuse, modifiedAt }] } }`
     * - `{ items: [{ id, expectedModifiedAt }] }` (au plus 200) → `202 { data: { batch } }`.
     *
     * @param {import('express').Request} req
     * @param {import('express').Response} res
     */
    async extractAudio(req, res) {
      if (!ensureReady(res)) return;
      const { dryRun, items } = req.body ?? {};
      if (dryRun === true) {
        res.json({ data: await videos.listAudioCandidates() });
        return;
      }
      if (!isValidItems(items)) {
        res.status(400).json({
          error: {
            code: 'INVALID_REQUEST',
            message: `Expected dryRun: true, or 1 to ${MAX_BULK_ITEMS} items { id, expectedModifiedAt }`,
          },
        });
        return;
      }
      try {
        const batch = await videos.startBatch(
          items.map(({ id, expectedModifiedAt }) => ({ id, expectedModifiedAt })),
          'audio',
        );
        res.status(202).json({ data: { batch } });
      } catch (error) {
        if (!(error instanceof SongEditError)) throw error;
        res.status(error.status).json({ error: { code: error.code, message: error.message } });
      }
    },

    /**
     * GET /api/bulk/extract-audio — état du lot de création des MP3 : `{ data: { batch } }`.
     * @param {import('express').Request} _req
     * @param {import('express').Response} res
     */
    getAudioBatch(_req, res) {
      res.json({ data: { batch: videos.getBatch('audio') } });
    },

    /**
     * POST /api/bulk/extract-audio/stop — arrête le lot après la chanson en cours.
     * @param {import('express').Request} _req
     * @param {import('express').Response} res
     */
    stopAudioBatch(_req, res) {
      res.json({ data: { batch: videos.stopBatch('audio') } });
    },

    /**
     * POST /api/bulk/replaygain — calcul et écriture du ReplayGain des MP3 qui n'en ont pas.
     *
     * - `{ dryRun: true }` → `{ data: { available, items: [{ id, artist, title, file, size,
     *   audioModifiedAt, sharedBy }] } }`
     * - `{ items: [{ id, expectedAudioModifiedAt }] }` (au plus 200) → `202 { data: { batch } }`.
     *
     * @param {import('express').Request} req
     * @param {import('express').Response} res
     */
    async replayGain(req, res) {
      if (!ensureReady(res)) return;
      const { dryRun, items } = req.body ?? {};
      if (dryRun === true) {
        res.json({ data: await replayGain.listCandidates() });
        return;
      }
      const valid =
        Array.isArray(items) &&
        items.length > 0 &&
        items.length <= MAX_BULK_ITEMS &&
        items.every(
          (item) =>
            item !== null &&
            typeof item === 'object' &&
            typeof item.id === 'string' &&
            typeof item.expectedAudioModifiedAt === 'number',
        );
      if (!valid) {
        res.status(400).json({
          error: {
            code: 'INVALID_REQUEST',
            message: `Expected dryRun: true, or 1 to ${MAX_BULK_ITEMS} items { id, expectedAudioModifiedAt }`,
          },
        });
        return;
      }
      try {
        const batch = await replayGain.startBatch(
          items.map(({ id, expectedAudioModifiedAt }) => ({ id, expectedAudioModifiedAt })),
        );
        res.status(202).json({ data: { batch } });
      } catch (error) {
        if (!(error instanceof SongEditError)) throw error;
        res.status(error.status).json({ error: { code: error.code, message: error.message } });
      }
    },

    /**
     * GET /api/bulk/replaygain — lot en cours ou dernier lot : `{ data: { batch } }`.
     * @param {import('express').Request} _req
     * @param {import('express').Response} res
     */
    getReplayGainBatch(_req, res) {
      res.json({ data: { batch: replayGain.getBatch() } });
    },

    /**
     * POST /api/bulk/replaygain/stop — arrête le lot après le fichier en cours.
     * @param {import('express').Request} _req
     * @param {import('express').Response} res
     */
    stopReplayGainBatch(_req, res) {
      res.json({ data: { batch: replayGain.stopBatch() } });
    },

    /**
     * POST /api/bulk/convert-utf8 — convertit des fichiers en UTF-8 sans BOM.
     *
     * - `{ dryRun: true }` → `{ data: { items: [{ id, artist, title, file, from, modifiedAt }] } }`
     * - `{ items: [{ id, expectedModifiedAt }] }` (au plus 200) →
     *   `{ data: { results: [{ id, status: 'converted' | 'unchanged' | 'error', code?, backup? }] } }`
     *
     * @param {import('express').Request} req
     * @param {import('express').Response} res
     */
    async convertToUtf8(req, res) {
      if (catalog.getStatus().state !== 'ready') {
        res
          .status(503)
          .json({ error: { code: 'CATALOG_LOADING', message: 'Song catalog is not ready' } });
        return;
      }
      const { dryRun, items } = req.body ?? {};

      if (dryRun === true) {
        const candidates = catalog
          .getSongs()
          .filter((song) => song.encoding !== 'utf-8')
          .map((song) => ({
            id: song.id,
            artist: song.artist,
            title: song.title,
            file: `${song.folder}/${song.txtFile}`,
            from: song.encoding,
            modifiedAt: song.modifiedAt,
          }));
        res.json({ data: { items: candidates } });
        return;
      }

      if (!isValidItems(items)) {
        res.status(400).json({
          error: {
            code: 'INVALID_REQUEST',
            message: `Expected dryRun: true, or 1 to ${MAX_BULK_ITEMS} items { id, expectedModifiedAt }`,
          },
        });
        return;
      }

      /** @type {{ id: string, status: string, code?: string, backup?: string | null }[]} */
      const results = [];
      // Un fichier après l'autre : chacun est sauvegardé puis écrit de façon atomique.
      for (const { id, expectedModifiedAt } of items) {
        try {
          const result = await editor.convertToUtf8(id, { expectedModifiedAt });
          results.push({
            id,
            status: result.changed ? 'converted' : 'unchanged',
            backup: result.backup,
          });
        } catch (error) {
          if (!(error instanceof SongEditError)) throw error;
          results.push({ id, status: 'error', code: error.code });
        }
      }
      res.json({ data: { results } });
    },

    /**
     * POST /api/bulk/convert-mp3 — conversion en MP3 des musiques signalées « pas en MP3 ».
     *
     * - `{ dryRun: true }` → `{ data: { available, backup, items: [{ id, artist, title, file,
     *   format, target, size, sharedBy, modifiedAt }] } }`
     * - `{ items: [{ id, expectedModifiedAt }] }` (au plus 200) → `202 { data: { batch } }` :
     *   lot traité en tâche de fond (suivre avec GET).
     *
     * @param {import('express').Request} req
     * @param {import('express').Response} res
     */
    async convertMp3(req, res) {
      if (!ensureReady(res)) return;
      if (!audio) throw new Error('Audio converter not configured');
      const { dryRun, items } = req.body ?? {};
      if (dryRun === true) {
        res.json({ data: await audio.listCandidates() });
        return;
      }
      if (!isValidItems(items)) {
        res.status(400).json({
          error: {
            code: 'INVALID_REQUEST',
            message: `Expected dryRun: true, or 1 to ${MAX_BULK_ITEMS} items { id, expectedModifiedAt }`,
          },
        });
        return;
      }
      try {
        const batch = await audio.startBatch(
          items.map(({ id, expectedModifiedAt }) => ({ id, expectedModifiedAt })),
        );
        res.status(202).json({ data: { batch } });
      } catch (error) {
        if (!(error instanceof SongEditError)) throw error;
        res.status(error.status).json({ error: { code: error.code, message: error.message } });
      }
    },

    /**
     * GET /api/bulk/convert-mp3 — état du lot : `{ data: { batch } }`.
     * @param {import('express').Request} _req
     * @param {import('express').Response} res
     */
    getMp3Batch(_req, res) {
      res.json({ data: { batch: audio?.getBatch() ?? null } });
    },

    /**
     * POST /api/bulk/convert-mp3/stop — arrête le lot après la chanson en cours.
     * @param {import('express').Request} _req
     * @param {import('express').Response} res
     */
    stopMp3Batch(_req, res) {
      res.json({ data: { batch: audio?.stopBatch() ?? null } });
    },

    /**
     * POST /api/bulk/playlists — lignes de playlist sans chanson correspondante.
     *
     * - `{ dryRun: true }` → `{ data: { configured, items: [{ file, name, modifiedAt,
     *   missing: [{ artist, title, fromLog, suggestions: [{ id, artist, title, score,
     *   modifiedAt, canFixSong }] }] }], usdxRejected: [{ file, name, artist, title, songId }],
     *   usdxStale: [{ file, name, artist, title }],
     *   usdxCopies: { configured, items: [{ file, name, status }] }, logStartedAt } }` —
     *   `fromLog` et `usdxRejected` viennent du journal d'UltraStar Deluxe (dernière session),
     *   s'il est configuré ; `usdxStale` : lignes du journal venant d'une copie de playlist
     *   pas à jour chez UltraStar Deluxe (`usdxCopies`, voir parsers/playlistSync.js) ;
     *   `missing[].repeated` : ligne présente plusieurs fois ; `missing[].separator` (avec
     *   `line`) : ligne « Artiste - Titre » à réécrire « Artiste : Titre ».
     * - `{ items: [{ file, expectedModifiedAt, changes: [{ artist, title, songId | null,
     *   keepFirst?, line? }] }] }` (au plus 200 lignes en tout ; `songId: null` retire la
     *   ligne, `keepFirst: true` n'en retire que les répétitions, `line` désigne une ligne mal
     *   formée par son texte exact) →
     *   `{ data: { results: [{ file, status: 'converted' | 'unchanged' | 'error', code?,
     *   replaced?, removed?, backup? }] } }`
     *
     * @param {import('express').Request} req
     * @param {import('express').Response} res
     */
    async repairPlaylists(req, res) {
      if (!ensureReady(res)) return;
      const { dryRun, items } = req.body ?? {};
      if (dryRun === true) {
        const configured = playlists.isConfigured();
        if (!configured) {
          res.json({ data: { configured, items: [], usdxRejected: [], logStartedAt: null } });
          return;
        }
        const [plan, all, log, usdxCopies] = await Promise.all([
          playlists.planRepairs(),
          playlists.list(),
          usdx ? usdx.getLog() : null,
          playlists.compareWithUsdx(),
        ]);
        // Copie d'UltraStar Deluxe différente : ses lignes refusées ne visent pas la chanson.
        const staleFiles = usdxCopies.items
          .filter((item) => item.status === 'outdated' || item.status === 'newerInUsdx')
          .map((item) => item.file);
        const merged = mergeUsdxMisses(plan, all, log?.entries ?? [], staleFiles);
        res.json({
          data: {
            configured,
            ...merged,
            usdxCopies,
            logStartedAt: log?.available ? log.startedAt : null,
          },
        });
        return;
      }
      /** @param {any} change */
      const validChange = (change) =>
        change !== null &&
        typeof change === 'object' &&
        typeof change.artist === 'string' &&
        typeof change.title === 'string' &&
        (change.songId === null || typeof change.songId === 'string') &&
        // line : ligne mal formée (« Artiste - Titre ») désignée par son texte exact.
        (change.line === undefined ||
          (typeof change.line === 'string' &&
            change.line.length > 0 &&
            change.line.length <= 1000)) &&
        // keepFirst : retirer les répétitions d'une ligne (garder la première), sans chanson.
        (change.keepFirst === undefined ||
          (typeof change.keepFirst === 'boolean' && (!change.keepFirst || change.songId === null)));
      const valid =
        Array.isArray(items) &&
        items.length > 0 &&
        items.every(
          (item) =>
            item !== null &&
            typeof item === 'object' &&
            typeof item.file === 'string' &&
            typeof item.expectedModifiedAt === 'number' &&
            Array.isArray(item.changes) &&
            item.changes.length > 0 &&
            item.changes.every(validChange),
        ) &&
        items.reduce((total, item) => total + item.changes.length, 0) <= MAX_BULK_ITEMS;
      if (!valid) {
        res.status(400).json({
          error: {
            code: 'INVALID_REQUEST',
            message: `Expected dryRun: true, or items { file, expectedModifiedAt, changes } (at most ${MAX_BULK_ITEMS} lines)`,
          },
        });
        return;
      }
      /** @type {{ file: string, status: string, code?: string, replaced?: number, removed?: number, backup?: string | null }[]} */
      const results = [];
      for (const { file, expectedModifiedAt, changes } of items) {
        try {
          const result = await playlists.repair(file, { expectedModifiedAt, changes });
          results.push({
            file,
            status: result.backup ? 'converted' : 'unchanged',
            ...result,
          });
        } catch (error) {
          if (!(error instanceof SongEditError)) throw error;
          results.push({ file, status: 'error', code: error.code });
        }
      }
      res.json({ data: { results } });
    },

    /**
     * POST /api/bulk/migrate-format — passage au format 1.1.0 des chansons signalées
     * « format antérieur à 1.1 » (avertissement activé dans les préférences ; sinon aucune).
     *
     * - `{ dryRun: true }` → `{ data: { items: [{ id, artist, title, file, version, from,
     *   changes: [{ before, after }], blocked?, modifiedAt }] } }` : chaque fichier est relu,
     *   rien n'est écrit ;
     * - `{ items: [{ id, expectedModifiedAt }] }` (au plus 200) →
     *   `{ data: { results: [{ id, status: 'converted' | 'unchanged' | 'error', code?, backup? }] } }`
     *
     * @param {import('express').Request} req
     * @param {import('express').Response} res
     */
    async migrateFormat(req, res) {
      if (!ensureReady(res)) return;
      const { dryRun, items } = req.body ?? {};

      if (dryRun === true) {
        const songs = catalog
          .getSongs()
          .filter((song) => song.warnings.some((w) => w.code === 'FORMAT_OUTDATED'));
        const candidates = [];
        for (const song of songs) {
          const item = {
            id: song.id,
            artist: song.artist,
            title: song.title,
            file: `${song.folder}/${song.txtFile}`,
            version: song.formatVersion,
            modifiedAt: song.modifiedAt,
          };
          try {
            const plan = await editor.migrateFormat(song.id, {
              expectedModifiedAt: song.modifiedAt,
              dryRun: true,
            });
            candidates.push({ ...item, from: plan.from, changes: plan.changes });
          } catch (error) {
            if (!(error instanceof SongEditError)) throw error;
            // Mode relatif, fichier modifié ou disparu : montré, mais non sélectionnable.
            candidates.push({ ...item, from: song.encoding, changes: [], blocked: error.code });
          }
        }
        res.json({ data: { items: candidates } });
        return;
      }

      if (!isValidItems(items)) {
        res.status(400).json({
          error: {
            code: 'INVALID_REQUEST',
            message: `Expected dryRun: true, or 1 to ${MAX_BULK_ITEMS} items { id, expectedModifiedAt }`,
          },
        });
        return;
      }

      /** @type {{ id: string, status: string, code?: string, backup?: string | null }[]} */
      const results = [];
      for (const { id, expectedModifiedAt } of items) {
        try {
          const result = await editor.migrateFormat(id, { expectedModifiedAt });
          results.push({
            id,
            status: result.backup === null ? 'unchanged' : 'converted',
            backup: result.backup,
          });
        } catch (error) {
          if (!(error instanceof SongEditError)) throw error;
          results.push({ id, status: 'error', code: error.code });
        }
      }
      res.json({ data: { results } });
    },
  };
}
