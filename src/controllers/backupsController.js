// @ts-check
/**
 * Évaluation et nettoyage des sauvegardes (niveau admin).
 * @module controllers/backupsController
 */
import { BACKUP_FILE_KINDS } from '../parsers/backupFiles.js';
import { SongEditError } from '../services/songEditService.js';

/** Nombre maximal d'éléments effacés par requête. */
const MAX_ITEMS = 200;
/** Bornes des règles : un siècle, mille versions. */
const MAX_AGE_DAYS = 36_500;
const MAX_VERSIONS = 1000;

const INVALID_REQUEST = Object.freeze({
  code: 'INVALID_REQUEST',
  message:
    'Expected { dryRun: true, rules: { minAgeDays, keepVersions, kinds, includeLastCopies } }, ' +
    `or 1 to ${MAX_ITEMS} items { path, expected, isLastCopy }`,
});

/** @param {unknown} value @param {number} max */
const isCount = (value, max) =>
  Number.isInteger(value) && Number(value) >= 0 && Number(value) <= max;

/** @param {any} rules */
function isValidRules(rules) {
  return (
    isCount(rules?.minAgeDays, MAX_AGE_DAYS) &&
    isCount(rules.keepVersions, MAX_VERSIONS) &&
    typeof rules.includeLastCopies === 'boolean' &&
    Array.isArray(rules.kinds) &&
    rules.kinds.length > 0 &&
    rules.kinds.every((/** @type {any} */ kind) => BACKUP_FILE_KINDS.includes(kind))
  );
}

/** @param {any} items */
function isValidItems(items) {
  return (
    Array.isArray(items) &&
    items.length > 0 &&
    items.length <= MAX_ITEMS &&
    items.every(
      (item) =>
        typeof item?.path === 'string' &&
        typeof item.expected === 'string' &&
        typeof item.isLastCopy === 'boolean',
    )
  );
}

/** @param {import('../services/backupCleanService.js').BackupCleaner} cleaner */
export function createBackupsController(cleaner) {
  return {
    /**
     * GET /api/backups → `{ data: BackupReport }`.
     * @param {import('express').Request} _req
     * @param {import('express').Response} res
     */
    async getReport(_req, res) {
      res.json({ data: await cleaner.report() });
    },

    /**
     * POST /api/backups/clean
     * - `{ dryRun: true, rules }` → `{ data: { items, kept } }` (rien n'est effacé) ;
     * - `{ items: [{ path, expected, isLastCopy }] }` → `{ data: { results } }` (définitif).
     * @param {import('express').Request} req
     * @param {import('express').Response} res
     */
    async clean(req, res) {
      const { dryRun, rules, items } = req.body ?? {};
      const isPreview = dryRun === true && items === undefined && isValidRules(rules);
      const isDelete = dryRun === undefined && isValidItems(items);
      if (!isPreview && !isDelete) {
        res.status(400).json({ error: INVALID_REQUEST });
        return;
      }
      try {
        const data = isPreview
          ? await cleaner.preview(rules)
          : { results: await cleaner.apply(items) };
        res.json({ data });
      } catch (error) {
        if (!(error instanceof SongEditError)) throw error;
        res.status(error.status).json({ error: { code: error.code, message: error.message } });
      }
    },
  };
}
