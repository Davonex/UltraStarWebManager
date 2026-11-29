// @ts-check
/**
 * Passage d'un fichier chanson au format UltraStar 1.1.0 — FONCTIONS PURES.
 *
 * Choix de l'utilisateur (conversion « complète », #MP3 conservé) :
 * - `#VERSION:1.1.0` en première ligne (ou valeur remplacée sur place) ;
 * - `#AUDIO` ajouté juste après `#MP3`, avec le même fichier ; `#MP3` est GARDÉ pour les
 *   applications plus anciennes (si les deux existent, la 1.1.0 lit `#AUDIO`) ;
 * - en-têtes dépréciés renommés sur place : `#AUTHOR` → `#CREATOR`,
 *   `#DUETSINGERP1/2` → `#P1/#P2`, `#PREVIEW` → `#PREVIEWSTART` (supprimés si le nouvel
 *   en-tête existe déjà) ;
 * - `#ENCODING` et `#RELATIVE:no` supprimés (UTF-8 imposé, temps toujours absolus) ;
 * - l'encodage UTF-8 sans BOM est appliqué par le service à l'écriture.
 * Un fichier en mode relatif (`#RELATIVE:yes`) n'est pas converti : il faudrait recalculer
 * tous les temps.
 * Le corps (notes) et les fins de ligne restent identiques.
 *
 * @module parsers/formatMigration
 */

/** Version cible. */
export const TARGET_VERSION = '1.1.0';

/** En-têtes dépréciés renommés : ancien → nouveau. */
const RENAMED = Object.freeze({
  AUTHOR: 'CREATOR',
  DUETSINGERP1: 'P1',
  DUETSINGERP2: 'P2',
  PREVIEW: 'PREVIEWSTART',
});

/**
 * La version déclarée est-elle antérieure à 1.1 ? (absente = ancien format)
 * @param {string | null | undefined} version  Valeur de #VERSION.
 * @returns {boolean}
 */
export function isOutdatedVersion(version) {
  const match = /^\s*(\d+)(?:\.(\d+))?/.exec(version ?? '');
  if (!match) return true;
  const major = Number(match[1]);
  const minor = Number(match[2] ?? 0);
  return major < 1 || (major === 1 && minor < 1);
}

/**
 * @typedef {object} MigrationChange  Ligne d'en-tête ajoutée, modifiée ou supprimée.
 * @property {string | null} before  Ligne d'origine (null = ajoutée).
 * @property {string | null} after   Nouvelle ligne (null = supprimée).
 */

/**
 * @typedef {object} MigrationPlan
 * @property {string} text                 Texte converti (identique si rien à faire ou bloqué).
 * @property {MigrationChange[]} changes
 * @property {'RELATIVE' | null} blocked   Raison pour laquelle le fichier n'est pas converti.
 */

/**
 * @param {string} line
 * @returns {{ key: string, name: string, value: string } | null}  name = casse d'origine.
 */
function headerOf(line) {
  const trimmed = line.trim();
  if (!trimmed.startsWith('#')) return null;
  const sep = trimmed.indexOf(':');
  if (sep === -1) return null;
  const name = trimmed.slice(1, sep).trim();
  return { key: name.toUpperCase(), name, value: trimmed.slice(sep + 1).trim() };
}

/**
 * Prépare le passage en 1.1.0 (rien n'est écrit).
 * @param {string} text  Contenu décodé du fichier.
 * @returns {MigrationPlan}
 */
export function planFormatMigration(text) {
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  const lines = text.split(/\r?\n/);

  // Bloc d'en-têtes : jusqu'à la première ligne non vide qui n'est pas un en-tête.
  let headerEnd = lines.length;
  /** @type {Set<string>} */
  const present = new Set();
  /** @type {Map<string, string>} */
  const values = new Map();
  for (const [index, line] of lines.entries()) {
    const header = headerOf(line);
    if (header) {
      present.add(header.key);
      if (!values.has(header.key)) values.set(header.key, header.value);
    } else if (line.trim() !== '') {
      headerEnd = index;
      break;
    }
  }

  if ((values.get('RELATIVE') ?? '').toLowerCase() === 'yes') {
    return { text, changes: [], blocked: 'RELATIVE' };
  }

  /** @type {MigrationChange[]} */
  const changes = [];
  /** @type {string[]} */
  const result = [];
  const versionLine = `#VERSION:${TARGET_VERSION}`;
  if (!present.has('VERSION')) {
    result.push(versionLine);
    changes.push({ before: null, after: versionLine });
  }

  /** @type {Set<string>} */
  const written = new Set();
  for (const [index, line] of lines.entries()) {
    const header = index < headerEnd ? headerOf(line) : null;
    if (!header) {
      result.push(line);
      continue;
    }
    const { key, value } = header;
    /** @param {string | null} after */
    const replace = (after) => {
      if (after !== null) result.push(after);
      if (after !== line) changes.push({ before: line, after });
    };

    if (key === 'VERSION') {
      replace(written.has(key) ? null : versionLine);
    } else if (key === 'ENCODING' || (key === 'RELATIVE' && value.toLowerCase() !== 'yes')) {
      replace(null);
    } else if (key in RENAMED) {
      const target = RENAMED[/** @type {keyof typeof RENAMED} */ (key)];
      // Le nouvel en-tête existe déjà (ou a déjà été écrit) : l'ancien est en trop.
      replace(present.has(target) || written.has(target) ? null : `#${target}:${value}`);
      written.add(target);
    } else {
      result.push(line);
      if (key === 'MP3' && !present.has('AUDIO') && !written.has('AUDIO')) {
        const audio = `#AUDIO:${value}`;
        result.push(audio);
        changes.push({ before: null, after: audio });
      }
    }
    written.add(key);
  }
  return { text: changes.length > 0 ? result.join(eol) : text, changes, blocked: null };
}
