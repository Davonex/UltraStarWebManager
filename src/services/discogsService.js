// @ts-check
/**
 * Client de l'API Discogs (https://api.discogs.com), avec `fetch` intégré à Node (aucune
 * dépendance).
 *
 * Règles de Discogs respectées :
 * - jeton personnel obligatoire pour la recherche (DISCOGS_TOKEN, en-tête Authorization) ;
 * - User-Agent identifiant l'application ;
 * - au plus 60 requêtes par minute : une par seconde (file d'attente) ;
 * - réponses gardées en mémoire (pas de requête répétée pour la même chanson).
 *
 * @module services/discogsService
 */
import { APP_VERSION } from '../config/index.js';
import {
  buildDiscogsSearches,
  buildDiscogsSuggestion,
  DISCOGS_ID_PATTERN,
  hasOfficialDisc,
  parseDiscogsSearch,
} from '../parsers/discogs.js';

const API_ROOT = 'https://api.discogs.com/';
/** Intervalle minimal entre deux requêtes (ms) : 60 par minute au plus. */
export const MIN_INTERVAL_MS = 1050;
const TIMEOUT_MS = 15_000;
const CACHE_SIZE = 300;
/** Résultats demandés à Discogs (une seule requête), triés ici puis réduits à MAX_CANDIDATES. */
const SEARCH_PAGE_SIZE = 50;
/** Propositions affichées. */
const MAX_CANDIDATES = 10;

/** Erreur d'accès à Discogs (jeton absent ou refusé, réseau, limite de débit…). */
export class DiscogsError extends Error {
  /**
   * @param {'DISCOGS_NOT_CONFIGURED' | 'DISCOGS_UNAUTHORIZED' | 'DISCOGS_UNAVAILABLE'
   *   | 'DISCOGS_BUSY' | 'DISCOGS_NOT_FOUND'} code
   * @param {string} message
   * @param {number} status  Statut HTTP à renvoyer au navigateur.
   */
  constructor(code, message, status) {
    super(message);
    this.name = 'DiscogsError';
    this.code = code;
    this.status = status;
  }
}

/**
 * @param {object} options
 * @param {string | null} options.token  Jeton personnel (DISCOGS_TOKEN) ; null = désactivé.
 * @param {typeof fetch} [options.fetch]  Remplaçable dans les tests.
 * @param {string} [options.userAgent]
 * @param {number} [options.minIntervalMs]
 * @param {Pick<Console, 'warn'>} [options.logger]
 */
export function createDiscogs({
  token,
  fetch: fetchImpl = globalThis.fetch,
  userAgent = `UltraStarWebManager/${APP_VERSION} +https://github.com/Davonex/UltraStarWebManager`,
  minIntervalMs = MIN_INTERVAL_MS,
  logger = console,
}) {
  /** @type {Map<string, unknown>} */
  const cache = new Map();
  /** File d'attente : chaque requête attend la fin de la précédente + l'intervalle. */
  let queue = Promise.resolve();
  let lastRequestAt = 0;

  /**
   * GET JSON sur l'API (file d'attente, cache).
   * @param {string} path  Chemin relatif à la racine de l'API, avec ses paramètres.
   * @returns {Promise<any>}
   */
  function get(path) {
    if (!token) {
      return Promise.reject(
        new DiscogsError('DISCOGS_NOT_CONFIGURED', 'DISCOGS_TOKEN is not set', 503),
      );
    }
    const url = new URL(path, API_ROOT).toString();
    if (cache.has(url)) return Promise.resolve(cache.get(url));

    const result = queue.then(async () => {
      const wait = lastRequestAt + minIntervalMs - Date.now();
      if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
      lastRequestAt = Date.now();
      let response;
      try {
        response = await fetchImpl(url, {
          headers: {
            'User-Agent': userAgent,
            Accept: 'application/json',
            Authorization: `Discogs token=${token}`,
          },
          signal: AbortSignal.timeout(TIMEOUT_MS),
        });
      } catch (error) {
        logger.warn(`Discogs unreachable: ${/** @type {Error} */ (error).message}`);
        throw new DiscogsError('DISCOGS_UNAVAILABLE', 'Discogs is unreachable', 502);
      }
      if (response.status === 401 || response.status === 403) {
        throw new DiscogsError('DISCOGS_UNAUTHORIZED', 'Discogs refused the token', 502);
      }
      if (response.status === 404) {
        throw new DiscogsError('DISCOGS_NOT_FOUND', 'Not found on Discogs', 404);
      }
      if (response.status === 429 || response.status === 503) {
        throw new DiscogsError('DISCOGS_BUSY', 'Discogs is busy, try again', 503);
      }
      if (!response.ok) {
        logger.warn(`Discogs HTTP ${response.status} for ${path.split('?')[0]}`);
        throw new DiscogsError('DISCOGS_UNAVAILABLE', `HTTP ${response.status}`, 502);
      }
      const json = await response.json();
      if (cache.size >= CACHE_SIZE) cache.delete(/** @type {string} */ (cache.keys().next().value));
      cache.set(url, json);
      return json;
    });
    // La file continue même si cette requête échoue.
    queue = result.then(
      () => {},
      () => {},
    );
    return result;
  }

  return {
    /** Le jeton est-il configuré ? */
    isConfigured: () => Boolean(token),

    /**
     * Disques contenant la chanson, triés (voir parseDiscogsSearch) : singles de la chanson
     * d'abord, pirates en dernier. Les recherches s'enchaînent tant qu'aucun disque officiel
     * n'est trouvé (une réponse de pirates seuls ne suffit pas) ; leurs résultats sont fusionnés.
     * @param {string} artist
     * @param {string} title
     * @returns {Promise<import('../parsers/discogs.js').DiscogsCandidate[]>}
     */
    async search(artist, title) {
      /** @type {unknown[]} */
      const results = [];
      for (const params of buildDiscogsSearches(artist, title)) {
        const query = new URLSearchParams({ ...params, per_page: String(SEARCH_PAGE_SIZE) });
        const json = await get(`database/search?${query}`);
        if (Array.isArray(json?.results)) results.push(...json.results);
        if (hasOfficialDisc(json)) break;
      }
      // Les doublons entre recherches sont retirés par parseDiscogsSearch.
      return parseDiscogsSearch({ results }, title).slice(0, MAX_CANDIDATES);
    },

    /**
     * Valeurs proposées (artiste, titre, année, genres) pour un disque choisi.
     * @param {string} id  « master:123 » ou « release:456 » (vérifié).
     * @param {string} songTitle  Titre actuel, pour retrouver la piste.
     * @returns {Promise<import('../parsers/musicBrainz.js').MbSuggestion>}
     */
    async suggest(id, songTitle) {
      if (!DISCOGS_ID_PATTERN.test(id)) {
        throw new DiscogsError('DISCOGS_NOT_FOUND', 'Invalid Discogs id', 404);
      }
      const [type, number] = id.split(':');
      const data = await get(`${type === 'master' ? 'masters' : 'releases'}/${number}`);
      // Édition : l'année d'origine est celle de son master (facultatif).
      const masterId = type === 'release' ? Number(data?.master_id) : 0;
      const master = masterId > 0 ? await get(`masters/${masterId}`).catch(() => null) : null;
      return buildDiscogsSuggestion(data, songTitle, master);
    },
  };
}

/** @typedef {ReturnType<typeof createDiscogs>} Discogs */
