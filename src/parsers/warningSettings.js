// @ts-check
/**
 * Types d'avertissement réglables dans les préférences (« Avertissements ») : chacun peut être
 * détecté (affiché) ou ignoré. FONCTIONS PURES.
 *
 * Un type = un code d'avertissement, sauf :
 * - en-tête manquant : un type par en-tête (« MISSING_HEADER:YEAR »…) ;
 * - nommage : tous les NAMING_* regroupés (« NAMING »), comme dans le filtre.
 *
 * @module parsers/warningSettings
 */

/** Types, dans l'ordre d'affichage des préférences. */
export const WARNING_SETTING_KEYS = Object.freeze([
  'MISSING_HEADER:TITLE',
  'MISSING_HEADER:ARTIST',
  'MISSING_HEADER:AUDIO',
  'MISSING_HEADER:BPM',
  'MISSING_HEADER:YEAR',
  'MISSING_HEADER:LANGUAGE',
  'MISSING_HEADER:EDITION',
  'DUPLICATE_HEADER',
  'MALFORMED_HEADER',
  'UNKNOWN_LINE',
  'NO_NOTES',
  'MISSING_END',
  'MISSING_FILE',
  'ENCODING_NOT_UTF8',
  'ENCODING_UTF8_BOM',
  'ENCODING_MOJIBAKE',
  'FORMAT_OUTDATED',
  'AUDIO_NOT_MP3',
  'REPLAYGAIN_MISSING',
  'VIDEO_NOT_H264',
  'VIDEO_TOO_LARGE',
  'VIDEO_IS_AUDIO',
  'NAMING',
]);

/**
 * Types non détectés par défaut : « format antérieur à 1.1 » concerne presque toute une
 * bibliothèque ancienne ; on l'active quand on veut migrer.
 */
const OFF_BY_DEFAULT = new Set(['FORMAT_OUTDATED']);

/** @returns {Record<string, boolean>} Valeurs par défaut : tout est détecté, sauf OFF_BY_DEFAULT. */
export function defaultWarningSettings() {
  return Object.fromEntries(WARNING_SETTING_KEYS.map((key) => [key, !OFF_BY_DEFAULT.has(key)]));
}

/**
 * Type réglable d'un avertissement.
 * @param {{ code: string, params?: Record<string, unknown> }} warning
 * @returns {string}
 */
export function warningSettingKey(warning) {
  if (warning.code.startsWith('NAMING_')) return 'NAMING';
  if (warning.code === 'MISSING_HEADER') return `MISSING_HEADER:${warning.params?.header ?? ''}`;
  return warning.code;
}

/**
 * Retire les avertissements des types désactivés. Un type absent des réglages (nouveau, ou
 * non réglable) reste affiché.
 * @template {{ code: string, params?: Record<string, unknown> }} W
 * @param {W[]} warnings
 * @param {Record<string, boolean>} settings
 * @returns {W[]}
 */
export function filterWarnings(warnings, settings) {
  return warnings.filter((warning) => settings[warningSettingKey(warning)] !== false);
}
