// @ts-check
/**
 * Réponses de l'API MVSEP (https://mvsep.com/en/full_api), séparation voix / instrumental.
 * FONCTIONS PURES : aucune requête, jamais d'exception sur une réponse inattendue.
 *
 * Le contenu de `data.files` n'est pas documenté : les champs `url` et `download` viennent du
 * client d'exemple publié par MVSEP (github.com/ZFTurbo/MVSep-API-Examples).
 *
 * @module parsers/mvsep
 */

/** États de MVSEP → états utiles ici (gros fichiers : distributing puis merging). */
const STATES = Object.freeze({
  waiting: 'waiting',
  processing: 'processing',
  distributing: 'processing',
  merging: 'processing',
  done: 'done',
  failed: 'failed',
  error: 'failed',
  not_found: 'not_found',
});
/** Mots qui désignent une piste : groupe 1 = sans la voix, sinon la voix. */
const STEM_WORDS = /(no[ _-]?vocals?|instrum(?:ental)?|other)|vocals?/gi;
const MVSEP_HOST = 'mvsep.com';

/**
 * @typedef {{ name: string, url: string }} MvsepFile  Piste produite.
 * @typedef {'waiting' | 'processing' | 'done' | 'failed' | 'not_found' | 'unknown'} MvsepState
 */

/**
 * @param {unknown} value
 * @returns {Record<string, unknown>}  Objet vide si la valeur n'en est pas un.
 */
const asObject = (value) =>
  value !== null && typeof value === 'object' ? /** @type {Record<string, unknown>} */ (value) : {};

/** @param {unknown} value */
const asText = (value) => (typeof value === 'string' && value !== '' ? value : null);

/**
 * Réponse à la création d'une séparation.
 * @param {unknown} json
 * @returns {{ hash: string } | { error: string }}
 */
export function parseMvsepCreate(json) {
  const { success, data, message } = asObject(json);
  const details = asObject(data);
  const hash = asText(details.hash);
  if (success === true && hash) return { hash };
  return { error: asText(details.message) ?? asText(message) ?? 'Unexpected response' };
}

/**
 * Nom d'une piste : `download`, sinon la fin de l'adresse.
 * @param {unknown} entry
 * @returns {MvsepFile | null}
 */
function parseFile(entry) {
  const { url, download } = asObject(entry);
  const address = asText(url);
  if (!address) return null;
  return {
    name: asText(download) ?? address.split(/[?#]/)[0].split('/').pop() ?? '',
    url: address,
  };
}

/**
 * Réponse au suivi d'une séparation.
 * @param {unknown} json
 * @returns {{ state: MvsepState, position: number | null, message: string | null,
 *   files: MvsepFile[] }}
 */
export function parseMvsepStatus(json) {
  const { status, data } = asObject(json);
  const { current_order: position, message, files } = asObject(data);
  const known = typeof status === 'string' && Object.hasOwn(STATES, status);
  return {
    state: known
      ? /** @type {MvsepState} */ (STATES[/** @type {keyof typeof STATES} */ (status)])
      : 'unknown',
    position: Number.isInteger(position) ? /** @type {number} */ (position) : null,
    message: asText(message),
    files: (Array.isArray(files) ? files : []).map(parseFile).filter((file) => file !== null),
  };
}

/**
 * Reconnaît la voix et l'instrumental d'après le nom des pistes. Le dernier mot trouvé décide :
 * le nom du modèle, placé avant, peut lui aussi contenir « vocal ».
 * @param {MvsepFile[]} files
 * @returns {{ instrumental: MvsepFile | null, vocals: MvsepFile | null }}
 */
export function pickStems(files) {
  /** @param {MvsepFile} file */
  const kindOf = (file) => {
    const last = [...file.name.matchAll(STEM_WORDS)].at(-1);
    if (!last) return null;
    return last[1] ? 'instrumental' : 'vocals';
  };
  return {
    instrumental: files.find((file) => kindOf(file) === 'instrumental') ?? null,
    vocals: files.find((file) => kindOf(file) === 'vocals') ?? null,
  };
}

/**
 * Adresse HTTPS de mvsep.com ou d'un de ses sous-domaines (seules adresses téléchargées).
 * @param {string} url
 */
export function isMvsepUrl(url) {
  if (!URL.canParse(url)) return false;
  const { protocol, hostname } = new URL(url);
  return protocol === 'https:' && (hostname === MVSEP_HOST || hostname.endsWith(`.${MVSEP_HOST}`));
}
