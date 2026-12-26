// @ts-check
/**
 * Faux client MVSEP pour les tests : aucune requête, pistes écrites sur le disque.
 * @module test/helpers/fakeMvsep
 */
import { writeFile } from 'node:fs/promises';
import { MvsepError } from '../../src/services/mvsepService.js';
import { FAKE_MP3 } from './fakeFfmpeg.js';

/**
 * @param {object} [options]
 * @param {boolean} [options.configured]
 * @param {string[]} [options.files]  Noms des pistes produites.
 * @param {Promise<void>} [options.gate]  La séparation attend cette promesse.
 * @param {string | Buffer} [options.body]  Contenu des pistes.
 * @param {import('../../src/services/mvsepService.js').MvsepError} [options.failure]  Séparation échouée.
 * @returns {import('../../src/services/mvsepService.js').Mvsep & { calls: string[] }}
 */
export function createFakeMvsep({
  configured = true,
  files = ['audio_vocals.mp3', 'audio_instrum.mp3'],
  gate,
  body = FAKE_MP3,
  failure,
} = {}) {
  /** @type {string[]} */
  const calls = [];
  return {
    calls,
    isConfigured: () => configured,
    async submit(file) {
      if (!configured) throw new MvsepError('MVSEP_NOT_CONFIGURED', 'MVSEP_TOKEN is not set');
      calls.push(`submit:${file}`);
      return 'hash-1';
    },
    async waitForResult(_hash, onStatus) {
      onStatus?.({ state: 'waiting', position: 3 });
      await gate;
      if (failure) throw failure;
      return files.map((name) => ({ name, url: `https://mvsep.com/${name}` }));
    },
    async download(url, target) {
      calls.push(`download:${url}`);
      await writeFile(target, body);
    },
  };
}
