// @ts-check
/** @module controllers/networkController */

/**
 * @param {import('../services/networkService.js').Network} network
 */
export function createNetworkController(network) {
  return {
    /**
     * GET /api/network/addresses — adresses à donner aux invités (QR code).
     * @param {import('express').Request} req
     * @param {import('express').Response} res
     */
    getAddresses(req, res) {
      res.json({ data: network.getAddresses(req.hostname) });
    },
  };
}
