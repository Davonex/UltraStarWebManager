// @ts-check
/**
 * Contrôleur des playlists (.upl).
 * @module controllers/playlistsController
 */

const CATALOG_LOADING = Object.freeze({
  code: 'CATALOG_LOADING',
  message: 'Song catalog is loading',
});
const CATALOG_UNAVAILABLE = Object.freeze({
  code: 'CATALOG_UNAVAILABLE',
  message: 'Song catalog is not available',
});

import { isValidPlaylistEntry } from '../parsers/ultrastarPlaylist.js';
import { SongEditError } from '../services/songEditService.js';

/** Nombre maximal de lignes d'une playlist enregistrée par l'éditeur. */
const MAX_ENTRIES = 20_000;

/**
 * @param {import('../services/catalogService.js').Catalog} catalog
 * @param {import('../services/playlistService.js').Playlists} playlists
 */
export function createPlaylistsController(catalog, playlists) {
  /**
   * @param {'add' | 'remove'} action
   * @param {import('express').Request<{ file: string }>} req
   * @param {import('express').Response} res
   */
  async function changeSong(action, req, res) {
    if (catalog.getStatus().state !== 'ready') {
      res.status(503).json({ error: CATALOG_LOADING });
      return;
    }
    const { songId, expectedModifiedAt } = req.body ?? {};
    if (typeof songId !== 'string' || typeof expectedModifiedAt !== 'number') {
      res.status(400).json({
        error: { code: 'INVALID_REQUEST', message: 'Expected { songId, expectedModifiedAt }' },
      });
      return;
    }
    try {
      const change = action === 'add' ? playlists.addSong : playlists.removeSong;
      const { changed, backup } = await change(req.params.file, songId, expectedModifiedAt);
      const playlist = await playlists.get(req.params.file);
      res.json({ data: { playlist, changed, backup } });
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
  }

  return {
    /**
     * GET /api/playlists — playlists reliées aux chansons du catalogue.
     * Réponse : `{ data: Playlist[], meta: { configured: boolean } }`
     * (liste vide si PLAYLIST_DIR n'est pas configuré).
     * 503 tant que le catalogue n'est pas prêt (rapprochement impossible).
     *
     * @param {import('express').Request} _req
     * @param {import('express').Response} res
     */
    async listPlaylists(_req, res) {
      const { state } = catalog.getStatus();
      if (state !== 'ready') {
        const loading = state === 'loading' || state === 'empty';
        res.status(503).json({ error: loading ? CATALOG_LOADING : CATALOG_UNAVAILABLE });
        return;
      }
      res.json({ data: await playlists.list(), meta: { configured: playlists.isConfigured() } });
    },

    /**
     * POST /api/playlists/:file/songs — ajoute une chanson. Corps : `{ songId, expectedModifiedAt }`.
     * Réponse : `{ data: { playlist, changed, backup } }`.
     *
     * @param {import('express').Request<{ file: string }>} req
     * @param {import('express').Response} res
     */
    addSong: (req, res) => changeSong('add', req, res),

    /**
     * DELETE /api/playlists/:file/songs — retire une chanson. Corps : `{ songId, expectedModifiedAt }`.
     * Réponse : `{ data: { playlist, changed, backup } }`.
     *
     * @param {import('express').Request<{ file: string }>} req
     * @param {import('express').Response} res
     */
    removeSong: (req, res) => changeSong('remove', req, res),

    /**
     * POST /api/playlists — crée une playlist vide. Corps : `{ name, file? }` (nom affiché ;
     * nom du fichier, « .upl » facultatif, par défaut le nom affiché). Réponse 201 :
     * `{ data: { playlist } }` ; 409 si le fichier existe.
     *
     * @param {import('express').Request} req
     * @param {import('express').Response} res
     */
    async createPlaylist(req, res) {
      if (catalog.getStatus().state !== 'ready') {
        res.status(503).json({ error: CATALOG_LOADING });
        return;
      }
      const { name, file } = req.body ?? {};
      if (typeof name !== 'string' || (file !== undefined && typeof file !== 'string')) {
        res
          .status(400)
          .json({ error: { code: 'INVALID_REQUEST', message: 'Expected { name, file? }' } });
        return;
      }
      try {
        res.status(201).json({ data: { playlist: await playlists.create(name, file) } });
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
     * POST /api/playlists/all — crée ou met à jour la playlist de toutes les chansons
     * (all.upl). Corps : `{ dryRun? }`. Réponse : `{ data: { file, created, added, removed,
     * moved, renamed, backup } }`.
     *
     * @param {import('express').Request} req
     * @param {import('express').Response} res
     */
    async syncAll(req, res) {
      if (catalog.getStatus().state !== 'ready') {
        res.status(503).json({ error: CATALOG_LOADING });
        return;
      }
      const { dryRun } = req.body ?? {};
      if (dryRun !== undefined && typeof dryRun !== 'boolean') {
        res
          .status(400)
          .json({ error: { code: 'INVALID_REQUEST', message: 'Expected { dryRun? }' } });
        return;
      }
      try {
        res.json({ data: await playlists.syncAllPlaylist({ dryRun }) });
      } catch (error) {
        if (!(error instanceof SongEditError)) throw error;
        res.status(error.status).json({ error: { code: error.code, message: error.message } });
      }
    },

    /**
     * GET /api/playlists/:file/entries — éditeur : toutes les lignes avec leur état
     * (`ok`, `spelling`, `missing`). Réponse : `{ data: { file, name, modifiedAt, entries } }`.
     *
     * @param {import('express').Request<{ file: string }>} req
     * @param {import('express').Response} res
     */
    async getEntries(req, res) {
      if (catalog.getStatus().state !== 'ready') {
        res.status(503).json({ error: CATALOG_LOADING });
        return;
      }
      try {
        res.json({ data: await playlists.getEntries(req.params.file) });
      } catch (error) {
        if (!(error instanceof SongEditError)) throw error;
        res.status(error.status).json({ error: { code: error.code, message: error.message } });
      }
    },

    /**
     * PUT /api/playlists/:file/entries — éditeur : réécrit le nom et les lignes.
     * Corps : `{ expectedModifiedAt, name, entries: [{ artist, title }], dryRun? }`.
     * Réponse : `{ data: { added, removed, moved, renamed, backup } }`.
     *
     * @param {import('express').Request<{ file: string }>} req
     * @param {import('express').Response} res
     */
    async saveEntries(req, res) {
      if (catalog.getStatus().state !== 'ready') {
        res.status(503).json({ error: CATALOG_LOADING });
        return;
      }
      const { expectedModifiedAt, name, entries, dryRun } = req.body ?? {};
      const valid =
        typeof expectedModifiedAt === 'number' &&
        typeof name === 'string' &&
        name.trim() !== '' &&
        name.length <= 200 &&
        !/[\r\n]/.test(name) &&
        Array.isArray(entries) &&
        entries.length <= MAX_ENTRIES &&
        entries.every(isValidPlaylistEntry) &&
        (dryRun === undefined || typeof dryRun === 'boolean');
      if (!valid) {
        res.status(400).json({
          error: {
            code: 'INVALID_REQUEST',
            message: 'Expected { expectedModifiedAt, name, entries: [{ artist, title }] }',
          },
        });
        return;
      }
      try {
        res.json({
          data: await playlists.saveEntries(req.params.file, {
            expectedModifiedAt,
            name,
            entries,
            dryRun,
          }),
        });
      } catch (error) {
        if (!(error instanceof SongEditError)) throw error;
        res.status(error.status).json({ error: { code: error.code, message: error.message } });
      }
    },
  };
}
