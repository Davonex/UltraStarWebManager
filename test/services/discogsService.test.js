// @ts-check
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createDiscogs, DiscogsError } from '../../src/services/discogsService.js';

const silent = { warn() {} };

/**
 * Faux fetch : réponses par début de chemin, appels enregistrés.
 * @param {Record<string, { status?: number, body?: unknown }>} routes
 */
function fakeFetch(routes) {
  /** @type {{ url: string, headers: Record<string, string> }[]} */
  const calls = [];
  /** @type {typeof fetch} */
  const fetchImpl = async (input, init) => {
    const url = String(input);
    calls.push({ url, headers: /** @type {any} */ (init?.headers) });
    const path = url.replace('https://api.discogs.com/', '');
    const key = Object.keys(routes).find((prefix) => path.startsWith(prefix));
    const route = key ? routes[key] : { status: 404 };
    return new Response(JSON.stringify(route.body ?? {}), { status: route.status ?? 200 });
  };
  return { calls, fetch: fetchImpl };
}

describe('createDiscogs', () => {
  it('sans jeton : DISCOGS_NOT_CONFIGURED, aucune requête', async () => {
    const fake = fakeFetch({});
    const discogs = createDiscogs({
      token: null,
      fetch: fake.fetch,
      minIntervalMs: 0,
      logger: silent,
    });
    assert.equal(discogs.isConfigured(), false);
    await assert.rejects(discogs.search('A', 'T'), { code: 'DISCOGS_NOT_CONFIGURED' });
    assert.equal(fake.calls.length, 0);
  });

  it('recherche : jeton envoyé, recherche suivante si rien trouvé, cache', async () => {
    let first = true;
    /** @type {typeof fetch} */
    const fetchImpl = async (input, init) => {
      calls.push({ url: String(input), headers: /** @type {any} */ (init?.headers) });
      const body = first
        ? { results: [] }
        : { results: [{ type: 'master', id: 7, title: 'Renaud - Mistral Gagnant', year: '1985' }] };
      first = false;
      return new Response(JSON.stringify(body));
    };
    /** @type {{ url: string, headers: Record<string, string> }[]} */
    const calls = [];
    const discogs = createDiscogs({
      token: 'jeton',
      fetch: fetchImpl,
      minIntervalMs: 0,
      logger: silent,
    });
    const candidates = await discogs.search('Renaud', 'Mistral Gagnant');
    assert.deepEqual(
      candidates.map((c) => [c.id, c.year]),
      [['master:7', 1985]],
    );
    assert.equal(calls.length, 2);
    assert.equal(calls[0].headers.Authorization, 'Discogs token=jeton');
    assert.match(
      calls[0].url,
      /database\/search\?type=master&artist=Renaud&track=Mistral\+Gagnant/,
    );
    await discogs.search('Renaud', 'Mistral Gagnant');
    assert.equal(calls.length, 2, 'seconde recherche : tout vient du cache');
  });

  it('que des pirates : recherche suivante, résultats fusionnés et triés', async () => {
    const pirate = {
      type: 'master',
      id: 1,
      title: 'The Beatles - Sessions',
      year: '1985',
      format: ['Vinyl', 'Unofficial Release'],
    };
    const single = {
      type: 'master',
      id: 2,
      title: "The Beatles - I'm Looking Through You",
      year: '1966',
      format: ['Vinyl', '7"', 'Single'],
    };
    /** @type {string[]} */
    const urls = [];
    /** @type {typeof fetch} */
    const fetchImpl = async (input) => {
      urls.push(String(input));
      const results = urls.length === 1 ? [pirate] : [pirate, single];
      return new Response(JSON.stringify({ results }));
    };
    const discogs = createDiscogs({
      token: 'j',
      fetch: fetchImpl,
      minIntervalMs: 0,
      logger: silent,
    });
    const candidates = await discogs.search('Beatles', "I'm Looking Through You");
    assert.deepEqual(
      candidates.map((c) => c.id),
      ['master:2', 'master:1'],
    );
    assert.equal(urls.length, 2, 'arrêt dès qu’un disque officiel est trouvé');
  });

  it('édition : année de son master ; identifiant invalide refusé', async () => {
    const fake = fakeFetch({
      'releases/5': {
        body: {
          year: 1995,
          master_id: 9,
          artists: [{ name: 'Zazie' }],
          tracklist: [{ type_: 'track', title: 'Zen' }],
        },
      },
      'masters/9': { body: { year: 1995 - 1 } },
    });
    const discogs = createDiscogs({
      token: 'j',
      fetch: fake.fetch,
      minIntervalMs: 0,
      logger: silent,
    });
    const suggestion = await discogs.suggest('release:5', 'zen');
    assert.equal(suggestion.year, 1994);
    assert.equal(suggestion.title, 'Zen');
    await assert.rejects(discogs.suggest('artist:5', 'zen'), DiscogsError);
  });

  it('erreurs HTTP traduites : 401 jeton refusé, 429 occupé', async () => {
    const discogs401 = createDiscogs({
      token: 'j',
      fetch: fakeFetch({ 'database/search': { status: 401 } }).fetch,
      minIntervalMs: 0,
      logger: silent,
    });
    await assert.rejects(discogs401.search('A', 'T'), { code: 'DISCOGS_UNAUTHORIZED' });
    const discogs429 = createDiscogs({
      token: 'j',
      fetch: fakeFetch({ 'masters/1': { status: 429 } }).fetch,
      minIntervalMs: 0,
      logger: silent,
    });
    await assert.rejects(discogs429.suggest('master:1', 'T'), { code: 'DISCOGS_BUSY' });
  });
});
