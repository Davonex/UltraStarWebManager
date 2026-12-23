// @ts-check
/**
 * Client de l'API MVSEP (https://mvsep.com/en/full_api), avec `fetch` intégré à Node.
 *
 * - la clé (MVSEP_TOKEN) n'est jamais journalisée ni renvoyée ;
 * - le fichier part sous un nom neutre, jamais en « démo » (résultat public) ;
 * - l'envoi n'est jamais répété (un doublon consommerait des crédits) ; le suivi et le
 *   téléchargement, eux, supportent les coupures passagères ;
 * - seules les adresses HTTPS de mvsep.com sont téléchargées, redirections comprises.
 *
 * @module services/mvsepService
 */
import { createWriteStream, openAsBlob } from 'node:fs';
import { rm } from 'node:fs/promises';
import path from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { isMvsepUrl, parseMvsepCreate, parseMvsepStatus } from '../parsers/mvsep.js';

const API_ROOT = 'https://mvsep.com/api/';
/** Modèle BS Roformer (voix, instrumental), réglages par défaut du service. */
const SEPARATION_TYPE = '40';
/** MP3 320 kb/s. */
const OUTPUT_FORMAT = '0';
const POLL_MS = 20_000;
const MAX_WAIT_MS = 60 * 60 * 1000;
const MAX_BYTES = 200_000_000;
const REQUEST_TIMEOUT_MS = 30_000;
/** Envoi et téléchargement : fichiers de plusieurs Mo, connexion parfois lente. */
const TRANSFER_TIMEOUT_MS = 15 * 60 * 1000;
const MAX_RETRY_AFTER_MS = 5 * 60 * 1000;
const MAX_REDIRECTS = 3;
const DOWNLOAD_ATTEMPTS = 3;
/** Réponses « not_found » de suite avant d'abandonner (séparation à peine créée). */
const MAX_NOT_FOUND = 3;

/** Statut HTTP renvoyé au navigateur pour chaque code d'erreur. */
const ERROR_STATUS = Object.freeze({
  MVSEP_NOT_CONFIGURED: 503,
  MVSEP_UNAUTHORIZED: 502,
  MVSEP_UNAVAILABLE: 502,
  MVSEP_BUSY: 503,
  MVSEP_REJECTED: 502,
  MVSEP_FAILED: 502,
  MVSEP_TIMEOUT: 504,
  MVSEP_UNEXPECTED_RESULT: 502,
});

/** Erreur de MVSEP (clé absente ou refusée, réseau, séparation échouée…). */
export class MvsepError extends Error {
  /**
   * @param {keyof typeof ERROR_STATUS} code
   * @param {string} message
   * @param {{ reason: string }} [params]  Raison donnée par MVSEP.
   */
  constructor(code, message, params) {
    super(message);
    this.name = 'MvsepError';
    this.code = code;
    this.status = ERROR_STATUS[code];
    this.params = params;
  }
}

/** @param {number} ms */
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Attente demandée par une réponse 429 (en-tête Retry-After, en secondes), sinon `fallback`.
 * @param {Response} response
 * @param {number} fallback
 */
function retryDelay(response, fallback) {
  const header = response.headers.get('retry-after');
  const seconds = Number(header);
  if (response.status !== 429 || !header || !(seconds >= 0)) return fallback;
  return Math.min(seconds * 1000, MAX_RETRY_AFTER_MS);
}

/**
 * Laisse passer les données jusqu'à `maxBytes`, puis échoue.
 * @param {number} maxBytes
 */
function limitSize(maxBytes) {
  let total = 0;
  /** @param {AsyncIterable<Uint8Array>} source */
  return async function* limited(source) {
    for await (const chunk of source) {
      total += chunk.length;
      if (total > maxBytes) {
        throw new MvsepError('MVSEP_UNEXPECTED_RESULT', 'MVSEP file is too large');
      }
      yield chunk;
    }
  };
}

/**
 * @param {object} options
 * @param {string | null} options.token  Clé de l'API (MVSEP_TOKEN) ; null = désactivé.
 * @param {typeof fetch} [options.fetch]  Remplaçable dans les tests.
 * @param {number} [options.pollMs]     Intervalle de suivi.
 * @param {number} [options.maxWaitMs]  Abandon du suivi au-delà.
 * @param {number} [options.maxBytes]   Taille maximale d'une piste téléchargée.
 * @param {Pick<Console, 'info' | 'warn'>} [options.logger]
 */
export function createMvsep({
  token,
  fetch: fetchImpl = globalThis.fetch,
  pollMs = POLL_MS,
  maxWaitMs = MAX_WAIT_MS,
  maxBytes = MAX_BYTES,
  logger = console,
}) {
  /**
   * Requête réseau ; une coupure devient MVSEP_UNAVAILABLE.
   * @param {string} url
   * @param {RequestInit} init
   * @param {number} timeoutMs
   */
  async function send(url, init, timeoutMs) {
    try {
      return await fetchImpl(url, { ...init, signal: AbortSignal.timeout(timeoutMs) });
    } catch (error) {
      logger.warn(`MVSEP unreachable: ${/** @type {Error} */ (error).message}`);
      throw new MvsepError('MVSEP_UNAVAILABLE', 'MVSEP is unreachable');
    }
  }

  /**
   * Erreur portant la raison donnée par MVSEP (sans la clé, au cas où il la répéterait).
   * @param {'MVSEP_REJECTED' | 'MVSEP_FAILED'} code
   * @param {string} text
   */
  function refusal(code, text) {
    const reason = token ? text.replaceAll(token, '***') : text;
    logger.warn(`${code}: ${reason}`);
    return new MvsepError(code, `MVSEP: ${reason}`, { reason });
  }

  /**
   * Une lecture de l'état : null si la réponse est inutilisable (on réessaiera).
   * @param {string} hash
   */
  async function readStatus(hash) {
    const url = `${API_ROOT}separation/get?hash=${encodeURIComponent(hash)}`;
    try {
      const response = await send(url, {}, REQUEST_TIMEOUT_MS);
      if (!response.ok) return { status: null, delay: retryDelay(response, pollMs) };
      return { status: parseMvsepStatus(await response.json()), delay: pollMs };
    } catch {
      return { status: null, delay: pollMs };
    }
  }

  /**
   * Ouvre une adresse de MVSEP en vérifiant chaque redirection.
   * @param {string} url
   */
  async function openDownload(url) {
    let address = url;
    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      if (!isMvsepUrl(address)) break;
      const response = await send(address, { redirect: 'manual' }, TRANSFER_TIMEOUT_MS);
      const location = response.headers.get('location');
      if (response.status >= 300 && response.status < 400 && location) {
        address = URL.canParse(location, address) ? new URL(location, address).href : '';
        continue;
      }
      if (!response.ok || !response.body) {
        throw new MvsepError('MVSEP_UNAVAILABLE', `MVSEP download: HTTP ${response.status}`);
      }
      return response.body;
    }
    throw new MvsepError('MVSEP_UNEXPECTED_RESULT', 'MVSEP download address refused');
  }

  /**
   * @param {string} url
   * @param {string} target
   */
  async function downloadOnce(url, target) {
    const body = await openDownload(url);
    try {
      await pipeline(
        Readable.fromWeb(/** @type {import('node:stream/web').ReadableStream} */ (body)),
        limitSize(maxBytes),
        createWriteStream(target),
      );
    } catch (error) {
      await rm(target, { force: true });
      if (error instanceof MvsepError) throw error;
      // Erreur du disque (EPERM, ENOSPC…) : transmise telle quelle, réessayer n'aiderait pas.
      if (/** @type {NodeJS.ErrnoException} */ (error).syscall) throw error;
      throw new MvsepError('MVSEP_UNAVAILABLE', 'MVSEP download interrupted');
    }
  }

  return {
    /** La clé est-elle configurée ? */
    isConfigured: () => Boolean(token),

    /**
     * Envoie un fichier audio à séparer.
     * @param {string} file  Chemin absolu.
     * @returns {Promise<string>}  Identifiant de la séparation.
     * @throws {MvsepError}
     */
    async submit(file) {
      if (!token) throw new MvsepError('MVSEP_NOT_CONFIGURED', 'MVSEP_TOKEN is not set');
      const form = new FormData();
      form.set('api_token', token);
      form.set('sep_type', SEPARATION_TYPE);
      form.set('output_format', OUTPUT_FORMAT);
      form.set('is_demo', '0');
      form.set('audiofile', await openAsBlob(file), `audio${path.extname(file).toLowerCase()}`);
      const url = `${API_ROOT}separation/create`;
      // Aucune redirection suivie : elle enverrait la clé et la musique ailleurs.
      const response = await send(
        url,
        { method: 'POST', body: form, redirect: 'error' },
        TRANSFER_TIMEOUT_MS,
      );
      if (response.status === 401 || response.status === 403) {
        throw new MvsepError('MVSEP_UNAUTHORIZED', 'MVSEP refused the API key');
      }
      if (response.status === 429 || response.status === 503) {
        throw new MvsepError('MVSEP_BUSY', 'MVSEP is busy, try again');
      }
      const json = await response.json().catch(() => null);
      if (json === null || response.status >= 500) {
        logger.warn(`MVSEP create: HTTP ${response.status}`);
        throw new MvsepError('MVSEP_UNAVAILABLE', `MVSEP: HTTP ${response.status}`);
      }
      const created = parseMvsepCreate(json);
      if ('error' in created) throw refusal('MVSEP_REJECTED', created.error);
      return created.hash;
    },

    /**
     * Suit une séparation jusqu'à la fin.
     * @param {string} hash
     * @param {(status: { state: 'waiting' | 'processing', position: number | null }) => void} [onStatus]
     * @returns {Promise<import('../parsers/mvsep.js').MvsepFile[]>}
     * @throws {MvsepError}
     */
    async waitForResult(hash, onStatus = () => {}) {
      const end = Date.now() + maxWaitMs;
      let notFound = 0;
      for (;;) {
        const { status, delay } = await readStatus(hash);
        const state = status?.state;
        if (status && state === 'done') return status.files;
        notFound = state === 'not_found' ? notFound + 1 : 0;
        if (state === 'failed' || notFound >= MAX_NOT_FOUND) {
          throw refusal('MVSEP_FAILED', status?.message ?? state ?? '');
        }
        if (status && (state === 'waiting' || state === 'processing')) {
          onStatus({ state, position: status.position });
        }
        if (Date.now() >= end) throw new MvsepError('MVSEP_TIMEOUT', 'MVSEP took too long');
        await sleep(delay);
      }
    },

    /**
     * Télécharge une piste (nouvel essai après une coupure). Rien ne reste en cas d'échec.
     * @param {string} url
     * @param {string} target  Fichier à créer (chemin absolu).
     * @throws {MvsepError}
     */
    async download(url, target) {
      for (let attempt = 1; ; attempt++) {
        try {
          await downloadOnce(url, target);
          return;
        } catch (error) {
          const isRetryable = error instanceof MvsepError && error.code === 'MVSEP_UNAVAILABLE';
          if (!isRetryable || attempt >= DOWNLOAD_ATTEMPTS) throw error;
          await sleep(pollMs);
        }
      }
    },
  };
}

/** @typedef {ReturnType<typeof createMvsep>} Mvsep */
