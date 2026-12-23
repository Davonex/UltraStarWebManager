// @ts-check
/**
 * Pistes instrumentales : fusion des `.txt` instrumentaux (correction en masse, niveau admin : un
 * fichier est effacé) et création d'une piste avec MVSEP (niveau écriture).
 * @module controllers/instrumentalController
 */
import { LOCKED_FILE_CODES } from '../services/fileWriter.js';
import { MvsepError } from '../services/mvsepService.js';
import { SongEditError } from '../services/songEditService.js';
import { MAX_BULK_ITEMS } from './bulkController.js';

const INVALID_REQUEST = Object.freeze({
  code: 'INVALID_REQUEST',
  message: `Expected dryRun: true, or 1 to ${MAX_BULK_ITEMS} items { id, expectedModifiedAt, targetId, targetExpectedModifiedAt }`,
});
const INVALID_CREATION = Object.freeze({
  code: 'INVALID_REQUEST',
  message: 'Expected { expectedModifiedAt: number, withVocals?: boolean, dryRun?: boolean }',
});
const NOT_READY = Object.freeze({ code: 'CATALOG_LOADING', message: 'Song catalog is not ready' });

/** @param {unknown} value */
const isOptionalBoolean = (value) => value === undefined || typeof value === 'boolean';

/**
 * @param {unknown} value
 * @returns {value is string}
 */
const isId = (value) => typeof value === 'string' && value !== '';

/**
 * Paires à fusionner : 1 à MAX_BULK_ITEMS objets aux 4 champs attendus.
 * @param {unknown} items
 * @returns {items is { id: string, expectedModifiedAt: number, targetId: string,
 *   targetExpectedModifiedAt: number }[]}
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
        isId(item.id) &&
        isId(item.targetId) &&
        Number.isFinite(item.expectedModifiedAt) &&
        Number.isFinite(item.targetExpectedModifiedAt),
    )
  );
}

/**
 * Résultat en erreur d'une paire. Une erreur disque inattendue (fichier verrouillé…) devient
 * un code par élément : le lot continue et l'interface garde le bilan des paires déjà
 * fusionnées. Les variables du message (caractère non encodable…) sont transmises.
 * @param {string} id
 * @param {unknown} error
 * @param {Pick<Console, 'error'>} logger
 * @returns {{ id: string, status: 'error', code: string, params?: Record<string, unknown> }}
 */
function errorResult(id, error, logger) {
  if (error instanceof SongEditError) {
    return {
      id,
      status: 'error',
      code: error.code,
      ...(error.params ? { params: error.params } : {}),
    };
  }
  logger.error(error);
  const code = /** @type {NodeJS.ErrnoException} */ (error)?.code ?? '';
  return {
    id,
    status: 'error',
    code: LOCKED_FILE_CODES.has(code) ? 'FILE_LOCKED' : 'INTERNAL_ERROR',
  };
}

/**
 * @param {import('../services/catalogService.js').Catalog} catalog
 * @param {ReturnType<typeof import('../services/instrumentalMergeService.js').createInstrumentalMerger>} merger
 * @param {import('../services/instrumentalCreateService.js').InstrumentalCreator} creator
 * @param {Pick<Console, 'error'>} [logger]
 */
export function createInstrumentalController(catalog, merger, creator, logger = console) {
  return {
    /**
     * POST /api/bulk/merge-instrumental
     *
     * - `{ dryRun: true }` → `{ data: { items: MergeCandidate[] } }` : rien n'est écrit ;
     * - `{ items: [{ id, expectedModifiedAt, targetId, targetExpectedModifiedAt }] }` →
     *   `{ data: { results: [{ id, status: 'merged' | 'error', code?, backups? }] } }`
     *
     * @param {import('express').Request} req
     * @param {import('express').Response} res
     */
    async merge(req, res) {
      if (catalog.getStatus().state !== 'ready') {
        res.status(503).json({ error: NOT_READY });
        return;
      }
      const { dryRun, items } = req.body ?? {};
      if (dryRun === true) {
        res.json({ data: { items: await merger.listCandidates() } });
        return;
      }
      if (!isValidItems(items)) {
        res.status(400).json({ error: INVALID_REQUEST });
        return;
      }
      /** @type {{ id: string, status: string, code?: string, params?: Record<string, unknown>, backups?: string[] }[]} */
      const results = [];
      for (const item of items) {
        try {
          const { backups } = await merger.merge(item);
          results.push({ id: item.id, status: 'merged', backups });
        } catch (error) {
          results.push(errorResult(item.id, error, logger));
        }
      }
      res.json({ data: { results } });
    },

    /**
     * POST /api/songs/:id/create-instrumental — crée la piste instrumentale avec MVSEP.
     * Corps : `{ expectedModifiedAt: number, withVocals?: boolean, dryRun?: boolean }`.
     * Réponse : simulation `200 { data: { plan } }` (rien n'est envoyé), sinon
     * `202 { data: { plan, job } }` : la création continue en tâche de fond (suivre avec GET).
     *
     * @param {import('express').Request<{ id: string }>} req
     * @param {import('express').Response} res
     */
    async create(req, res) {
      if (catalog.getStatus().state !== 'ready') {
        res.status(503).json({ error: NOT_READY });
        return;
      }
      const { expectedModifiedAt, withVocals, dryRun } = req.body ?? {};
      if (
        !Number.isFinite(expectedModifiedAt) ||
        !isOptionalBoolean(withVocals) ||
        !isOptionalBoolean(dryRun)
      ) {
        res.status(400).json({ error: INVALID_CREATION });
        return;
      }
      try {
        const data = await creator.start(req.params.id, { expectedModifiedAt, withVocals, dryRun });
        res.status(dryRun ? 200 : 202).json({ data });
      } catch (error) {
        if (!(error instanceof SongEditError || error instanceof MvsepError)) throw error;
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
     * GET /api/songs/:id/create-instrumental — état de la dernière création :
     * `{ data: { job } }` (job null si aucune).
     *
     * @param {import('express').Request<{ id: string }>} req
     * @param {import('express').Response} res
     */
    getJob(req, res) {
      res.json({ data: { job: creator.getJob(req.params.id) } });
    },
  };
}
