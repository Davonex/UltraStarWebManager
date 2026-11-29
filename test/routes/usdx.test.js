// @ts-check
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createApp } from '../../src/app.js';
import { loadConfig } from '../../src/config/index.js';
import { createCatalog } from '../../src/services/catalogService.js';
import { createFacetImages } from '../../src/services/facetImageService.js';

const silentLogger = { info() {}, warn() {}, error() {} };

/**
 * @param {NodeJS.ProcessEnv} env
 */
async function start(env) {
  const catalog = createCatalog({ songDir: null, logger: silentLogger });
  const facetImages = createFacetImages({ dir: null, logger: silentLogger });
  const usdx = {
    getStats: async () => ({
      available: false,
      reason: 'NOT_CONFIGURED',
      songs: {},
      unmatched: [],
    }),
    getLog: async () => ({
      available: true,
      reason: null,
      version: 'v1',
      startedAt: null,
      entries: [],
    }),
  };
  const server = createApp(loadConfig(env), {
    catalog,
    facetImages,
    usdx: /** @type {any} */ (usdx),
  }).listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  const { port } = /** @type {import('node:net').AddressInfo} */ (server.address());
  return {
    url: `http://127.0.0.1:${port}`,
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}

describe('GET /api/usdx/*', () => {
  it('renvoie les scores et le journal d’UltraStar Deluxe', async () => {
    const app = await start({});
    try {
      const stats = await (await fetch(`${app.url}/api/usdx/stats`)).json();
      assert.equal(stats.data.reason, 'NOT_CONFIGURED');
      const log = await (await fetch(`${app.url}/api/usdx/log`)).json();
      assert.equal(log.data.version, 'v1');
    } finally {
      await app.close();
    }
  });

  it('lecture protégée par clé : 401 sans connexion', async () => {
    const app = await start({ READ_KEY: 'lecture-123456', TRUST_LOCALHOST: 'false' });
    try {
      assert.equal((await fetch(`${app.url}/api/usdx/stats`)).status, 401);
      assert.equal((await fetch(`${app.url}/api/usdx/log`)).status, 401);
    } finally {
      await app.close();
    }
  });
});
