// @ts-check
/**
 * Fusion des `.txt` instrumentaux — fonctions pures.
 *
 * Certaines chansons ont, dans le même dossier, un `.txt` normal et une copie « instru » qui
 * ne diffère que par son audio (piste instrumentale), son titre et quelques en-têtes. La norme
 * 1.1.0 prévoit le tag `#INSTRUMENTAL` dans le `.txt` unique : ces fonctions repèrent les
 * copies instru, trouvent le `.txt` normal qui a les mêmes notes (type, beat, durée, hauteur ;
 * les paroles peuvent différer) et préparent la fusion. Rien n'est lu ni écrit ici.
 *
 * @module parsers/instrumentalMerge
 */
import { parseNumber, parseUltrastarTxt } from './ultrastarTxt.js';

/** Marque d'une version instrumentale dans un nom de fichier ou un titre. */
const INSTRUMENTAL_MARK = /[([](?:instru|instrumental|instr)[)\]]/i;
/** En-têtes qui diffèrent forcément entre les deux versions : non listés. */
const IGNORED_HEADER_DIFFS = new Set(['TITLE', 'EDITION', 'MP3', 'AUDIO']);
/** Ligne de note : type, beat, durée, hauteur, puis la syllabe (espaces de tête conservés). */
const NOTE_LINE = /^([:*FRG])\s+(-?\d+)\s+(-?\d+)\s+(-?\d+)(?: (.*))?$/;

/** @typedef {{ name: string, text: string }} FolderTxt  Nom du .txt et texte décodé. */
/** @typedef {{ beat: number, normal: string, instru: string }} LyricDiff */
/** @typedef {{ header: string, normal: string | null, instru: string | null }} HeaderDiff */
/**
 * @typedef {'NO_TARGET' | 'NOTES_DIFFER' | 'TIMING_DIFFER' | 'RELATIVE_MODE' | 'AMBIGUOUS_TARGET'
 *   | 'AUDIO_MISSING' | 'INSTRUMENTAL_CONFLICT'} MergeBlock
 */
/**
 * @typedef {object} MergePlan  Fusion prévue d'un `.txt` instru dans son `.txt` normal.
 * @property {string} instruFile      `.txt` instru (effacé).
 * @property {string | null} targetFile  `.txt` normal qui reçoit `#INSTRUMENTAL`.
 * @property {string | null} audio    Piste instrumentale, écrite comme dans le dossier.
 * @property {boolean} addsHeader     Faux si la cible a déjà ce `#INSTRUMENTAL`.
 * @property {LyricDiff[]} lyricDiffs
 * @property {HeaderDiff[]} headerDiffs
 * @property {MergeBlock} [blocked]   Raison pour laquelle la fusion est impossible.
 */
/** @typedef {'NOTES_DIFFER' | 'TIMING_DIFFER' | 'RELATIVE_MODE'} CompareReason */

/**
 * Le `.txt` est-il une version instrumentale (marque dans le nom ou le titre, édition
 * « Instrumental ») ?
 * @param {string} fileName
 * @param {Record<string, string>} headers  En-têtes bruts, clés en majuscules.
 * @returns {boolean}
 */
export function isInstrumentalTxt(fileName, headers) {
  const base = fileName.replace(/\.txt$/i, '');
  return (
    INSTRUMENTAL_MARK.test(base) ||
    INSTRUMENTAL_MARK.test(headers.TITLE ?? '') ||
    (headers.EDITION ?? '').trim().toLowerCase() === 'instrumental'
  );
}

/**
 * Lignes du corps : après les en-têtes, jusqu'à `E`, lignes vides retirées.
 * @param {string} text
 * @returns {string[]}
 */
function bodyLines(text) {
  const lines = [];
  let inBody = false;
  for (const line of text.split(/\r\n|\r|\n/)) {
    if (!inBody && line.startsWith('#')) continue;
    if (line.trim() === '') continue;
    inBody = true;
    if (line.trim() === 'E') break;
    lines.push(line);
  }
  return lines;
}

/**
 * Compare deux corps : mêmes lignes (notes, sauts de ligne, P1/P2) ; syllabes différentes
 * listées. Renvoie null si les notes diffèrent.
 * @param {string[]} normal
 * @param {string[]} instru
 * @returns {LyricDiff[] | null}
 */
function compareBodies(normal, instru) {
  if (normal.length !== instru.length) return null;
  /** @type {LyricDiff[]} */
  const diffs = [];
  for (const [index, line] of normal.entries()) {
    const a = NOTE_LINE.exec(line);
    const b = NOTE_LINE.exec(instru[index]);
    if (!a || !b) {
      const clean = (/** @type {string} */ s) => s.trim().replace(/\s+/g, ' ');
      if (a || b || clean(line) !== clean(instru[index])) return null;
      continue;
    }
    if (a.slice(1, 5).join(' ') !== b.slice(1, 5).join(' ')) return null;
    const [textA, textB] = [a[5] ?? '', b[5] ?? ''];
    // Espace en fin de syllabe ou au début de la suivante : même paroles, pas une différence.
    if (textA.trim() !== textB.trim()) {
      diffs.push({ beat: Number(a[2]), normal: textA, instru: textB });
    }
  }
  return diffs;
}

/**
 * En-têtes présents ou différents d'un seul côté (hors TITLE, EDITION, MP3, AUDIO).
 * @param {Record<string, string>} normal
 * @param {Record<string, string>} instru
 * @returns {HeaderDiff[]}
 */
function compareHeaders(normal, instru) {
  const keys = new Set([...Object.keys(normal), ...Object.keys(instru)]);
  return [...keys]
    .filter((key) => !IGNORED_HEADER_DIFFS.has(key))
    .filter((key) => (normal[key] ?? '').trim() !== (instru[key] ?? '').trim())
    .map((key) => ({ header: key, normal: normal[key] ?? null, instru: instru[key] ?? null }));
}

/** @param {Record<string, string>} headers */
const isRelative = (headers) => (headers.RELATIVE ?? '').trim().toLowerCase() === 'yes';

/**
 * Compare un `.txt` normal et un `.txt` instru.
 * @param {string} normalText
 * @param {string} instruText
 * @returns {{ isSameNotes: boolean, lyricDiffs: LyricDiff[], headerDiffs: HeaderDiff[],
 *   reason?: CompareReason }}
 */
export function compareSongTexts(normalText, instruText) {
  const normal = parseUltrastarTxt(normalText).headers;
  const instru = parseUltrastarTxt(instruText).headers;
  const headerDiffs = compareHeaders(normal, instru);
  /** @param {CompareReason} reason */
  const differ = (reason) => ({ isSameNotes: false, lyricDiffs: [], headerDiffs, reason });
  if (isRelative(normal) || isRelative(instru)) return differ('RELATIVE_MODE');
  for (const key of ['BPM', 'GAP']) {
    if ((parseNumber(normal[key]) ?? 0) !== (parseNumber(instru[key]) ?? 0)) {
      return differ('TIMING_DIFFER');
    }
  }
  const lyricDiffs = compareBodies(bodyLines(normalText), bodyLines(instruText));
  if (lyricDiffs === null) return differ('NOTES_DIFFER');
  return { isSameNotes: true, lyricDiffs, headerDiffs };
}

/**
 * Nom comparable d'un `.txt` : sans extension ni marque instru, espaces resserrés, minuscules.
 * @param {string} name
 */
function baseKey(name) {
  return name
    .replace(/\.txt$/i, '')
    .replace(new RegExp(INSTRUMENTAL_MARK.source, 'gi'), ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

/**
 * Choisit la cible parmi les `.txt` voisins comparés à l'instru.
 * @param {string} instruName
 * @param {{ name: string, headers: Record<string, string>, result: ReturnType<typeof compareSongTexts> }[]} compared
 * @returns {{ target: typeof compared[number] | null, blocked?: MergeBlock }}
 */
function chooseTarget(instruName, compared) {
  if (compared.length === 0) return { target: null, blocked: 'NO_TARGET' };
  const named = (/** @type {typeof compared} */ list) =>
    list.find((c) => baseKey(c.name) === baseKey(instruName));
  const matches = compared.filter((c) => c.result.isSameNotes);
  if (matches.length === 1) return { target: matches[0] };
  if (matches.length > 1) {
    const target = named(matches);
    return target ? { target } : { target: null, blocked: 'AMBIGUOUS_TARGET' };
  }
  const closest = named(compared) ?? compared[0];
  return { target: closest, blocked: closest.result.reason };
}

/**
 * Prépare la fusion d'un `.txt` instru.
 * @param {FolderTxt & { headers: Record<string, string> }} instru
 * @param {(FolderTxt & { headers: Record<string, string> })[]} others  `.txt` non instru.
 * @param {string[]} fileNames
 * @returns {MergePlan}
 */
function planOne(instru, others, fileNames) {
  const wanted = (instru.headers.AUDIO ?? instru.headers.MP3 ?? '').trim().toLowerCase();
  const audio = fileNames.find((name) => name.toLowerCase() === wanted) ?? null;
  const compared = others.map((o) => ({ ...o, result: compareSongTexts(o.text, instru.text) }));
  const { target, blocked } = chooseTarget(instru.name, compared);
  /** @type {MergePlan} */
  const plan = {
    instruFile: instru.name,
    targetFile: target?.name ?? null,
    audio,
    addsHeader: true,
    lyricDiffs: blocked ? [] : (target?.result.lyricDiffs ?? []),
    headerDiffs: target?.result.headerDiffs ?? [],
  };
  if (blocked || !target) return { ...plan, blocked: blocked ?? 'NO_TARGET' };
  if (!audio) return { ...plan, blocked: 'AUDIO_MISSING' };
  const existing = (target.headers.INSTRUMENTAL ?? '').trim().toLowerCase();
  if (existing === '') return plan;
  if (existing === audio.toLowerCase()) return { ...plan, addsHeader: false };
  return { ...plan, blocked: 'INSTRUMENTAL_CONFLICT' };
}

/**
 * Fusions possibles dans un dossier : une par `.txt` instru.
 * @param {FolderTxt[]} txts      `.txt` du dossier, textes décodés.
 * @param {string[]} fileNames    Noms de tous les fichiers du dossier.
 * @returns {MergePlan[]}
 */
export function planInstrumentalMerges(txts, fileNames) {
  const parsed = txts.map((txt) => ({ ...txt, headers: parseUltrastarTxt(txt.text).headers }));
  const isInstru = (/** @type {typeof parsed[number]} */ t) => isInstrumentalTxt(t.name, t.headers);
  const others = parsed.filter((t) => !isInstru(t));
  return parsed.filter(isInstru).map((instru) => planOne(instru, others, fileNames));
}
