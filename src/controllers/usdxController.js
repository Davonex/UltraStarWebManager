// @ts-check
/**
 * Données d'UltraStar Deluxe : scores (Ultrastar.db) et journal (Error.log), en lecture seule.
 * @module controllers/usdxController
 */

/**
 * @param {import('../services/usdxService.js').Usdx} usdx
 */
export function createUsdxController(usdx) {
  return {
    /**
     * GET /api/usdx/stats — passages et meilleurs scores par chanson.
     * Réponse : `{ data: UsdxStats }` (`available: false` + `reason` si la base est inaccessible).
     *
     * @param {import('express').Request} _req
     * @param {import('express').Response} res
     */
    async getStats(_req, res) {
      res.json({ data: await usdx.getStats() });
    },

    /**
     * GET /api/usdx/log — avertissements et erreurs de la dernière session d'UltraStar Deluxe.
     * Réponse : `{ data: UsdxLogView }`.
     *
     * @param {import('express').Request} _req
     * @param {import('express').Response} res
     */
    async getLog(_req, res) {
      res.json({ data: await usdx.getLog() });
    },
  };
}
