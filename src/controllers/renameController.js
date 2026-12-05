// @ts-check
/**
 * Renommage d'un dossier de chanson selon les normes de nommage (simulation, application,
 * annulation).
 * @module controllers/renameController
 */
import { SongEditError } from '../services/songEditService.js';

const INVALID_REQUEST = Object.freeze({ code: 'INVALID_REQUEST', message: 'Invalid request body' });
const NOT_READY = Object.freeze({ code: 'CATALOG_LOADING', message: 'Song catalog is loading' });
/** Bornes des données reçues. */
const MAX_FILES = 500;
const MAX_NAME_LENGTH = 255;
/** Renommage en masse : chansons par requête d'application. */
const MAX_BULK_RENAMES = 50;
/** Avertissements de nommage : les chansons qui les portent sont proposées en masse. */
const NAMING_WARNING = /^NAMING_/;

/**
 * Valeur de type objet simple (pas un tableau).
 * @param {unknown} value
 * @returns {value is Record<string, unknown>}
 */
const isObject = (value) => typeof value === 'object' && value !== null && !Array.isArray(value);

/**
 * Noms saisis : `{ folder?: string, files?: { [nom actuel]: nouveau nom } }`.
 * @param {unknown} value
 * @returns {{ folder?: string, files?: Record<string, string> } | null}  null : invalide.
 */
function parseOverrides(value) {
  if (value === undefined) return {};
  if (!isObject(value)) return null;
  const { folder, files } = value;
  if (folder !== undefined && (typeof folder !== 'string' || folder.length > MAX_NAME_LENGTH)) {
    return null;
  }
  if (files === undefined) return { folder };
  if (!isObject(files) || Object.keys(files).length > MAX_FILES) return null;
  for (const [from, to] of Object.entries(files)) {
    if (from.length > MAX_NAME_LENGTH || typeof to !== 'string' || to.length > MAX_NAME_LENGTH) {
      return null;
    }
  }
  return { folder, files: /** @type {Record<string, string>} */ (files) };
}

/**
 * État vu lors de la simulation : `{ listing: string, txts: { [nom]: date } }`.
 * @param {unknown} value
 * @returns {import('../services/renameService.js').RenameExpected | null}
 */
function parseExpected(value) {
  if (!isObject(value) || typeof value.listing !== 'string' || !isObject(value.txts)) return null;
  if (!Object.values(value.txts).every((v) => typeof v === 'number')) return null;
  return {
    listing: value.listing,
    txts: /** @type {Record<string, number>} */ (value.txts),
  };
}

/**
 * @param {import('express').Response} res
 * @param {unknown} error
 */
function sendError(res, error) {
  if (!(error instanceof SongEditError)) throw error;
  res.status(error.status).json({
    error: {
      code: error.code,
      message: error.message,
      ...(error.params ? { params: error.params } : {}),
    },
  });
}

/**
 * @param {import('../services/catalogService.js').Catalog} catalog
 * @param {import('../services/renameService.js').Renamer} renamer
 */
export function createRenameController(catalog, renamer) {
  /**
   * Simulation du renommage en masse : un plan par dossier dont une chanson porte un
   * avertissement de nommage.
   */
  async function planBulk() {
    /** @type {Set<string>} */
    const folders = new Set();
    const songs = catalog.getSongs().filter((song) => {
      if (!song.warnings.some((w) => NAMING_WARNING.test(w.code))) return false;
      // Le renommage traite tout le dossier (solo et duo compris) : une chanson suffit.
      const key = song.folder.toLowerCase();
      if (folders.has(key)) return false;
      folders.add(key);
      return true;
    });
    const items = [];
    for (const song of songs) {
      const base = { id: song.id, artist: song.artist, title: song.title, songFolder: song.folder };
      try {
        const plan = await renamer.preview(song.id);
        const txtChanges = plan.txts.reduce((n, txt) => n + txt.changes.length, 0);
        if (plan.renameCount === 0 && txtChanges === 0) continue;
        items.push({
          ...base,
          folder: plan.folder,
          files: plan.files.filter((file) => file.action === 'rename' || file.error),
          txtChanges,
          renameCount: plan.renameCount,
          errorCount: plan.errorCount,
          expected: plan.expected,
          ...(plan.errorCount > 0 ? { blocked: 'RENAME_CONFLICT' } : {}),
        });
      } catch (error) {
        if (!(error instanceof SongEditError)) throw error;
        items.push({ ...base, blocked: error.code });
      }
    }
    // Deux chansons qui prendraient le même nom de dossier (souvent un doublon) : la
    // seconde est bloquée, sinon son renommage échouerait de toute façon.
    /** @type {Map<string, string>} */
    const targets = new Map();
    for (const item of items) {
      if (item.blocked || !item.folder) continue;
      const parent = item.songFolder.split('/').slice(0, -1).join('/');
      const key = `${parent}/${item.folder.to}`.toLowerCase();
      if (targets.has(key)) item.blocked = 'RENAME_SAME_TARGET';
      else targets.set(key, item.id);
    }
    return items;
  }

  return {
    /**
     * POST /api/songs/:id/rename
     * - `{ dryRun: true, overrides? }` → `{ data: plan }` (rien n'est écrit) ;
     * - `{ overrides?, expected }` → `{ data: { songId, journal, renamed, backups } }`.
     * @param {import('express').Request<{ id: string }>} req
     * @param {import('express').Response} res
     */
    async rename(req, res) {
      if (catalog.getStatus().state !== 'ready') {
        res.status(503).json({ error: NOT_READY });
        return;
      }
      const body = req.body ?? {};
      const overrides = parseOverrides(body.overrides);
      if (!overrides || (body.dryRun !== undefined && typeof body.dryRun !== 'boolean')) {
        res.status(400).json({ error: INVALID_REQUEST });
        return;
      }
      try {
        if (body.dryRun) {
          res.json({ data: await renamer.preview(req.params.id, { overrides }) });
          return;
        }
        const expected = parseExpected(body.expected);
        if (!expected) {
          res.status(400).json({ error: INVALID_REQUEST });
          return;
        }
        res.json({ data: await renamer.apply(req.params.id, { overrides, expected }) });
      } catch (error) {
        sendError(res, error);
      }
    },

    /**
     * POST /api/bulk/rename — renommage en masse selon les normes (mêmes étapes et mêmes
     * protections que le renommage d'une chanson : simulation, contrôle du dossier,
     * sauvegarde des .txt, journal d'annulation). Aucun nom saisi : la norme seule.
     *
     * - `{ dryRun: true }` → `{ data: { items: [{ id, artist, title, songFolder, folder,
     *   files, txtChanges, renameCount, errorCount, expected, blocked? }] } }` : chansons
     *   portant un avertissement de nommage, une seule par dossier (le renommage couvre tout le
     *   dossier), seulement celles qui changent. `blocked` : code d'erreur (nom invalide, cible
     *   déjà prise, y compris par une autre chanson de la liste — souvent un doublon).
     * - `{ items: [{ id, expected }] }` (au plus 50) → `{ data: { results: [{ id, status:
     *   'converted' | 'unchanged' | 'error', code?, songId?, journal?, renamed? }] } }`.
     *   Une chanson à la fois, dans l'ordre : une erreur n'arrête pas les suivantes.
     *
     * @param {import('express').Request} req
     * @param {import('express').Response} res
     */
    async bulkRename(req, res) {
      if (catalog.getStatus().state !== 'ready') {
        res.status(503).json({ error: NOT_READY });
        return;
      }
      const { dryRun, items } = req.body ?? {};
      if (dryRun === true) {
        res.json({ data: { items: await planBulk() } });
        return;
      }
      const valid =
        Array.isArray(items) &&
        items.length > 0 &&
        items.length <= MAX_BULK_RENAMES &&
        items.every((item) => isObject(item) && typeof item.id === 'string');
      const requests = valid
        ? items.map((item) => ({ id: item.id, expected: parseExpected(item.expected) }))
        : [];
      if (!valid || requests.some((r) => r.expected === null)) {
        res.status(400).json({
          error: {
            code: 'INVALID_REQUEST',
            message: `Expected dryRun: true, or items [{ id, expected }] (at most ${MAX_BULK_RENAMES})`,
          },
        });
        return;
      }
      const results = [];
      for (const { id, expected } of requests) {
        try {
          const done = await renamer.apply(id, {
            expected: /** @type {import('../services/renameService.js').RenameExpected} */ (
              expected
            ),
          });
          results.push({
            id,
            status: done.journal ? 'converted' : 'unchanged',
            songId: done.songId,
            journal: done.journal,
            renamed: done.renamed,
          });
        } catch (error) {
          if (!(error instanceof SongEditError)) throw error;
          results.push({ id, status: 'error', code: error.code });
        }
      }
      res.json({ data: { results } });
    },

    /**
     * POST /api/renames/:journal/undo — annule un renommage : `{ data: { songIds } }`.
     * @param {import('express').Request<{ journal: string }>} req
     * @param {import('express').Response} res
     */
    async undo(req, res) {
      try {
        res.json({ data: await renamer.undo(req.params.journal) });
      } catch (error) {
        sendError(res, error);
      }
    },
  };
}
