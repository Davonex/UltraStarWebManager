// @ts-check
/**
 * Génère docs/CARTOGRAPHIE.md : l'index des modules, classes, fonctions et routes, avec leurs
 * numéros de ligne. Lancement : `npm run map`.
 * L'analyse se fait ligne à ligne et s'appuie sur l'indentation imposée par Biome.
 *
 * @module scripts/codeMap
 */
import { readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const SOURCE_DIRS = ['src', 'public/js', 'scripts', 'test/helpers'];
const OUTPUT = 'docs/CARTOGRAPHIE.md';
const MAX_SUMMARY = 110;

/** Déclarations reconnues : indentation, mot-clé `export`, nature, nom. */
const DECLARATIONS = [
  { kind: 'class', pattern: /^()(export )?(?:default )?class (\w+)/ },
  { kind: 'fn', pattern: /^( *)(export )?(?:default )?(?:async )?function\*? ?(\w+)/ },
  // Fonction fléchée : `const x = (…) =>`, `const x = async y =>` ou paramètres sur plusieurs lignes
  {
    kind: 'fn',
    pattern: /^( *)(export )?const (\w+) = (?:async )?(?:\($|\(.*\)\s*=>|\w+\s*=>)/,
  },
  { kind: 'const', pattern: /^()(export )?const ([A-Z][A-Z0-9_]+) =/ },
  // Méthode d'une classe ou d'un objet renvoyé par une fabrique
  {
    kind: 'method',
    pattern:
      /^( {2,4})()(?:static )?(?:async )?(?:get |set )?(?!if|for|while|switch|catch)(\w+)\(.*\) \{$/,
  },
];

/**
 * @typedef {object} CodeSymbol
 * @property {'class' | 'fn' | 'const' | 'method'} kind
 * @property {string} name
 * @property {number} line      Numéro de ligne (à partir de 1).
 * @property {number} depth     0 = niveau module, 1 = interne à une fonction ou une classe…
 * @property {boolean} isExported
 * @property {string} summary   Première phrase du commentaire qui précède.
 */

/**
 * Première phrase d'un bloc de commentaire (sans les étiquettes JSDoc).
 * @param {string} comment
 * @returns {string}
 */
export function summarize(comment) {
  const lines = comment.split('\n').map((l) =>
    l
      .replace(/^\s*(\/\*\*?|\*\/|\*|\/\/)\s?/, '')
      .replace(/\*\/\s*$/, '')
      .trim(),
  );
  const firstTag = lines.findIndex((l) => l.startsWith('@'));
  const text = (firstTag === -1 ? lines : lines.slice(0, firstTag)).join(' ').trim();
  const sentence = text.split(/(?<=\.)\s/)[0] ?? '';
  return sentence.length > MAX_SUMMARY ? `${sentence.slice(0, MAX_SUMMARY - 1)}…` : sentence;
}

/**
 * Commentaire collé au-dessus de la ligne `index` (chaîne vide s'il n'y en a pas).
 * @param {string[]} lines
 * @param {number} index
 * @returns {string}
 */
function commentAbove(lines, index) {
  let start = index - 1;
  if (/^\s*\/\//.test(lines[start] ?? '')) {
    while (/^\s*\/\//.test(lines[start - 1] ?? '')) start -= 1;
    return lines.slice(start, index).join('\n');
  }
  if (!lines[start]?.trim().endsWith('*/')) return '';
  while (start > 0 && !lines[start].includes('/*')) start -= 1;
  return lines.slice(start, index).join('\n');
}

/**
 * Symboles déclarés dans un module.
 * @param {string} source
 * @returns {CodeSymbol[]}
 */
export function extractSymbols(source) {
  const lines = source.split(/\r?\n/);
  return lines.flatMap((text, index) => {
    for (const { kind, pattern } of DECLARATIONS) {
      const match = pattern.exec(text);
      if (!match) continue;
      const [, indent, exported, name] = match;
      const summary = summarize(commentAbove(lines, index));
      const depth = indent.length / 2;
      return [{ kind, name, line: index + 1, depth, isExported: Boolean(exported), summary }];
    }
    return [];
  });
}

/**
 * Description du module : le commentaire qui porte l'étiquette `@module`.
 * @param {string} source
 * @returns {string}
 */
export function moduleSummary(source) {
  const block = source.match(/\/\*\*(?:(?!\*\/)[\s\S])*?@module[\s\S]*?\*\//);
  return block ? summarize(block[0].replace(/\r/g, '')) : '';
}

/**
 * Routes déclarées par `router.<verbe>('/chemin', …, contrôleur)`.
 * @param {string} source
 * @returns {{ method: string, url: string, role: string, handler: string, line: number }[]}
 */
export function extractRoutes(source) {
  const pattern = /router\.(get|post|put|patch|delete)\(\s*'([^']+)',\s*([\s\S]*?)\);/g;
  return [...source.matchAll(pattern)].map((match) => {
    const [, verb, url, rest] = match;
    const args = rest
      .split(',')
      .map((a) => a.trim())
      .filter(Boolean);
    const guard = args.length > 1 ? args[0] : '';
    const role = guard.match(/requireRole\('(\w+)'\)/)?.[1] ?? guard;
    return {
      method: verb.toUpperCase(),
      url: `/api${url}`,
      role: role || 'public',
      handler: args.at(-1) ?? '',
      line: source.slice(0, match.index).split('\n').length,
    };
  });
}

/**
 * Section Markdown d'un module.
 * @param {string} file   Chemin relatif à la racine, avec des `/`.
 * @param {string} source
 * @returns {string}
 */
export function renderModule(file, source) {
  const rows = extractSymbols(source).map((s) => {
    const label =
      s.kind === 'class' ? `class ${s.name}` : s.kind === 'const' ? s.name : `${s.name}()`;
    const mark = s.isExported ? `**${label}**` : label;
    const summary = s.summary ? ` — ${s.summary}` : '';
    return `${'  '.repeat(s.depth)}- ${mark} :${s.line}${summary}`;
  });
  const title = `### [${file}](../${file})`;
  return [title, moduleSummary(source), rows.join('\n')].filter(Boolean).join('\n\n');
}

/**
 * Fichiers .js d'un dossier (récursif), triés.
 * @param {string} dir  Relatif à la racine.
 * @returns {Promise<string[]>}
 */
async function listSources(dir) {
  const entries = await readdir(path.join(ROOT, dir), { recursive: true });
  return entries
    .filter((name) => name.endsWith('.js'))
    .map((name) => `${dir}/${name.replaceAll('\\', '/')}`)
    .sort();
}

/** @param {string} file */
const readSource = (file) => readFile(path.join(ROOT, file), 'utf8');

/** Construit la cartographie complète et l'écrit dans docs/. */
async function main() {
  const routes = extractRoutes(await readSource('src/routes/api.js')).map(
    (r) => `| ${r.method} | \`${r.url}\` | ${r.role} | \`${r.handler}\` | ${r.line} |`,
  );
  const sections = [];
  for (const dir of SOURCE_DIRS) {
    const files = await listSources(dir);
    const modules = await Promise.all(files.map(async (f) => renderModule(f, await readSource(f))));
    sections.push(`## ${dir}`, ...modules);
  }
  const header = [
    '# Cartographie du code',
    '> Fichier **généré** par `npm run map` : ne pas le modifier à la main.',
    [
      "Mode d'emploi : chercher dans ce fichier (nom de fonction, mot-clé français) plutôt que le",
      'lire en entier, puis lire seulement les lignes voulues du module.',
      '`:42` = numéro de ligne ; **gras** = exporté ; retrait = fonction ou méthode interne.',
      'Une route `bulk.x` ou `songs.x` désigne la méthode `x` du contrôleur correspondant.',
    ].join('\n'),
    '## Routes de l’API (src/routes/api.js)',
    [
      '| Verbe | URL | Accès | Contrôleur | Ligne |',
      '| --- | --- | --- | --- | --- |',
      ...routes,
    ].join('\n'),
  ];
  await writeFile(path.join(ROOT, OUTPUT), `${[...header, ...sections].join('\n\n')}\n`);
  console.info(`${OUTPUT} updated`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
