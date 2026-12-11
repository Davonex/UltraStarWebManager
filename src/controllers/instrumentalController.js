// @ts-check
/**
 * Fusion des `.txt` instrumentaux (correction en masse, niveau admin : un fichier est effacé).
 * @module controllers/instrumentalController
 */
import { SongEditError } from '../services/songEditService.js';
import { MAX_BULK_ITEMS } from './bulkController.js';

const INVALID_REQUEST = Object.freeze({
  code: 'INVALID_REQUEST',
  message: `Expected dryRun: true, or 1 to ${MAX_BULK_ITEMS} items { id, expectedModifiedAt, targetId, targetExpectedModifiedAt }`,
});
const NOT_READY = Object.freeze({ code: 'CATALOG_LOADING', message: 'Song catalog is not ready' });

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
 * @param {import('../services/catalogService.js').Catalog} catalog
 * @param {ReturnType<typeof import('../services/instrumentalMergeService.js').createInstrumentalMerger>} merger
 */
export function createInstrumentalController(catalog, merger) {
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
      /** @type {{ id: string, status: string, code?: string, backups?: string[] }[]} */
      const results = [];
      for (const item of items) {
        try {
          const { backups } = await merger.merge(item);
          results.push({ id: item.id, status: 'merged', backups });
        } catch (error) {
          if (!(error instanceof SongEditError)) throw error;
          results.push({ id: item.id, status: 'error', code: error.code });
        }
      }
      res.json({ data: { results } });
    },
  };
}
