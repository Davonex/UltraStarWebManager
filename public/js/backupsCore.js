// @ts-check
/**
 * Logique pure du nettoyage des sauvegardes (sans DOM, testée dans test/public/).
 * @module backupsCore
 */

/** @typedef {import('./api.js').BackupItem} BackupItem */

/**
 * @typedef {object} BackupGroup  Sauvegardes d'une même chanson (ou des playlists).
 * @property {string} key
 * @property {'song' | 'root' | 'playlists'} kind  « root » : fichiers à la racine de la bibliothèque.
 * @property {string} name  Dossier de la chanson, vide pour « root » et « playlists ».
 * @property {number} size
 * @property {BackupItem[]} items  De la plus récente à la plus ancienne.
 */

/** Unités, de la plus grande à la plus petite (préfixes décimaux, comme les tailles affichées ailleurs). */
const UNITS = Object.freeze([
  { unit: 'gigabyte', bytes: 1_000_000_000 },
  { unit: 'megabyte', bytes: 1_000_000 },
  { unit: 'kilobyte', bytes: 1000 },
]);
/** Plus petite taille affichée (ko) : un fichier non vide n'est jamais « 0 ». */
const MIN_KILOBYTES = 0.1;

/**
 * Taille lisible, dans la langue de l'interface (« 18,4 Go »).
 * @param {number} size  Octets.
 * @param {string} language
 */
export function formatSize(size, language) {
  const { unit, bytes } = UNITS.find((u) => size >= u.bytes) ?? UNITS[UNITS.length - 1];
  return new Intl.NumberFormat(language, {
    style: 'unit',
    unit,
    maximumFractionDigits: 1,
  }).format(size === 0 ? 0 : Math.max(size / bytes, MIN_KILOBYTES));
}

/**
 * @param {BackupItem} item
 * @returns {Pick<BackupGroup, 'kind' | 'name'>}
 */
function groupOf({ kind, original }) {
  if (kind === 'playlists') return { kind: 'playlists', name: '' };
  if (kind === 'deleted') return { kind: 'song', name: original };
  const slash = original.lastIndexOf('/');
  return slash < 0 ? { kind: 'root', name: '' } : { kind: 'song', name: original.slice(0, slash) };
}

/**
 * Réunit les sauvegardes par chanson, les groupes les plus lourds d'abord.
 * @param {readonly BackupItem[]} items
 * @returns {BackupGroup[]}
 */
export function groupBackups(items) {
  /** @type {Map<string, BackupGroup>} */
  const groups = new Map();
  for (const item of items) {
    const { kind, name } = groupOf(item);
    const key = `${kind}|${name.toLowerCase()}`;
    const group = groups.get(key) ?? { key, kind, name, size: 0, items: [] };
    group.items.push(item);
    group.size += item.size;
    groups.set(key, group);
  }
  for (const group of groups.values()) group.items.sort((a, b) => b.date - a.date);
  return [...groups.values()].sort(
    (a, b) => b.size - a.size || a.name.localeCompare(b.name, undefined, { numeric: true }),
  );
}

/**
 * Bilan de ce qui est coché.
 * @param {readonly BackupItem[]} items
 * @param {ReadonlySet<string>} selected  Chemins cochés.
 */
export function summarizeSelection(items, selected) {
  const summary = { items: 0, files: 0, size: 0, lastCopies: 0 };
  for (const item of items) {
    if (!selected.has(item.path)) continue;
    summary.items += 1;
    summary.files += item.files;
    summary.size += item.size;
    if (item.isLastCopy) summary.lastCopies += 1;
  }
  return summary;
}

/**
 * Ordre d'effacement : la plus récente en dernier. Interrompu en route, il reste toujours la
 * dernière version ; et le serveur refuse d'effacer une copie devenue la seule sans qu'on l'ait dit.
 * @param {readonly BackupItem[]} items
 */
export function deletionOrder(items) {
  return [...items].sort((a, b) => a.date - b.date);
}
