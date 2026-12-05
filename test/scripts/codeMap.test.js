// @ts-check
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { extractRoutes, extractSymbols, moduleSummary } from '../../scripts/codeMap.js';

const SOURCE = `// @ts-check
/**
 * Module d'exemple. Détail ignoré.
 * @module demo
 */
export class DemoError extends Error {}

/**
 * Fabrique la démo.
 * @param {number} a
 */
export function createDemo(a) {
  // Double la valeur
  const twice = (x) => x * 2;
  return {
    async run() {
      if (a) {
        return twice(a);
      }
    },
  };
}
`;

describe('cartographie du code', () => {
  it('relève classes, fonctions, fonctions internes et méthodes avec leur ligne', () => {
    const found = extractSymbols(SOURCE).map((s) => [s.name, s.line, s.depth, s.isExported]);
    assert.deepEqual(found, [
      ['DemoError', 6, 0, true],
      ['createDemo', 12, 0, true],
      ['twice', 14, 1, false],
      ['run', 16, 2, false],
    ]);
  });

  it('résume le module et les fonctions par leur première phrase', () => {
    assert.equal(moduleSummary(SOURCE), "Module d'exemple.");
    assert.equal(extractSymbols(SOURCE)[1].summary, 'Fabrique la démo.');
  });

  it("relève les routes avec leur niveau d'accès", () => {
    const routes = extractRoutes(
      "router.get('/health', getHealth);\nrouter.put('/settings', requireRole('admin'), prefs.update);",
    );
    assert.deepEqual(
      routes.map((r) => [r.method, r.url, r.role, r.handler, r.line]),
      [
        ['GET', '/api/health', 'public', 'getHealth', 1],
        ['PUT', '/api/settings', 'admin', 'prefs.update', 2],
      ],
    );
  });
});
