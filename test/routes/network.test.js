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
  const server = createApp(loadConfig(env), { catalog, facetImages }).listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  const { port } = /** @type {import('node:net').AddressInfo} */ (server.address());
  return {
    url: `http://127.0.0.1:${port}`,
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}

describe('GET /api/network/addresses', () => {
  it('indique qu’un serveur réservé à ce PC ne peut pas inviter', async () => {
    const app = await start({});
    try {
      const response = await fetch(`${app.url}/api/network/addresses`);
      assert.equal(response.status, 200);
      const { data } = await response.json();
      assert.deepEqual(data, { isOpen: false, urls: [], publicRead: true });
    } finally {
      await app.close();
    }
  });

  it('lecture protégée par clé : 401 sans connexion', async () => {
    const app = await start({ READ_KEY: 'lecture-123456', TRUST_LOCALHOST: 'false' });
    try {
      assert.equal((await fetch(`${app.url}/api/network/addresses`)).status, 401);
    } finally {
      await app.close();
    }
  });
});
