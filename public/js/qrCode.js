// @ts-check
/**
 * Générateur de QR code minimal, sans dépendance (norme ISO/IEC 18004).
 * Limité à ce dont l'invitation a besoin : mode octet (texte UTF-8), niveau de correction M,
 * versions 1 à 10 (jusqu'à 213 octets, largement assez pour une adresse réseau).
 *
 * Logique pure, sans DOM : le dessin (SVG) est fait par l'appelant.
 * Les coordonnées internes suivent la norme : x = colonne, y = ligne ; la matrice renvoyée
 * se lit `matrix[ligne][colonne]`, `true` = module noir.
 *
 * @module qrCode
 */

/** Plus grande version gérée. */
const MAX_VERSION = 10;

/**
 * Niveau M, par version : codewords de correction par bloc, puis groupes de blocs
 * `[nombre de blocs, codewords de données par bloc]`.
 * @type {ReadonlyArray<readonly [number, ReadonlyArray<readonly [number, number]>]>}
 */
const BLOCKS_M = [
  [10, [[1, 16]]],
  [16, [[1, 28]]],
  [26, [[1, 44]]],
  [18, [[2, 32]]],
  [24, [[2, 43]]],
  [16, [[4, 27]]],
  [18, [[4, 31]]],
  [
    22,
    [
      [2, 38],
      [2, 39],
    ],
  ],
  [
    22,
    [
      [3, 36],
      [2, 37],
    ],
  ],
  [
    26,
    [
      [4, 43],
      [1, 44],
    ],
  ],
];

/** Centres des motifs d'alignement, par version (1 : aucun). */
const ALIGNMENT_POSITIONS = [
  [],
  [6, 18],
  [6, 22],
  [6, 26],
  [6, 30],
  [6, 34],
  [6, 22, 38],
  [6, 24, 42],
  [6, 26, 46],
  [6, 28, 50],
];

/** Indicateur de mode « octet ». */
const BYTE_MODE = 0b0100;
/** Octets de remplissage, en alternance. */
const PAD_BYTES = [0xec, 0x11];
/** Polynôme du corps de Galois GF(256). */
const GF_POLYNOMIAL = 0x11d;
/** Polynôme BCH et masque XOR des bits de format. */
const FORMAT_GENERATOR = 0x537;
const FORMAT_MASK = 0x5412;
/** Polynôme BCH des bits de version (versions 7 et plus). */
const VERSION_GENERATOR = 0x1f25;
/** Pénalités des quatre règles de choix du masque. */
const PENALTY = Object.freeze({ run: 3, block: 3, finder: 40, balance: 10 });
/** Motif ressemblant à un repérage (règle 3), avec 4 modules clairs d'un côté. */
const FINDER_LIKE = [
  [true, false, true, true, true, false, true, false, false, false, false],
  [false, false, false, false, true, false, true, true, true, false, true],
];

/** Conditions des 8 masques (x = colonne, y = ligne). */
const MASKS = [
  (/** @type {number} */ x, /** @type {number} */ y) => (x + y) % 2 === 0,
  (/** @type {number} */ _x, /** @type {number} */ y) => y % 2 === 0,
  (/** @type {number} */ x) => x % 3 === 0,
  (/** @type {number} */ x, /** @type {number} */ y) => (x + y) % 3 === 0,
  (/** @type {number} */ x, /** @type {number} */ y) =>
    (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0,
  (/** @type {number} */ x, /** @type {number} */ y) => ((x * y) % 2) + ((x * y) % 3) === 0,
  (/** @type {number} */ x, /** @type {number} */ y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0,
  (/** @type {number} */ x, /** @type {number} */ y) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0,
];

/**
 * Multiplication dans GF(256).
 * @param {number} a
 * @param {number} b
 * @returns {number}
 */
function gfMultiply(a, b) {
  let result = 0;
  for (let bit = 7; bit >= 0; bit--) {
    result = (result << 1) ^ ((result >>> 7) * GF_POLYNOMIAL);
    if ((b >>> bit) & 1) result ^= a;
  }
  return result;
}

/**
 * Polynôme générateur de Reed-Solomon de degré donné (coefficients, terme dominant omis).
 * @param {number} degree
 * @returns {number[]}
 */
function generatorPolynomial(degree) {
  const result = new Array(degree).fill(0);
  result[degree - 1] = 1;
  let root = 1;
  for (let i = 0; i < degree; i++) {
    for (let j = 0; j < degree; j++) {
      result[j] = gfMultiply(result[j], root);
      if (j + 1 < degree) result[j] ^= result[j + 1];
    }
    root = gfMultiply(root, 2);
  }
  return result;
}

/**
 * Codewords de correction d'erreur (reste de la division de Reed-Solomon).
 * @param {number[]} data  Codewords de données d'un bloc.
 * @param {number} degree  Nombre de codewords de correction.
 * @returns {number[]}
 */
export function reedSolomonRemainder(data, degree) {
  const generator = generatorPolynomial(degree);
  const result = new Array(degree).fill(0);
  for (const byte of data) {
    const factor = byte ^ /** @type {number} */ (result.shift());
    result.push(0);
    for (let i = 0; i < degree; i++) result[i] ^= gfMultiply(generator[i], factor);
  }
  return result;
}

/**
 * Bits de format (15 bits) pour le niveau M et un masque.
 * @param {number} maskIndex  0 à 7.
 * @returns {number}
 */
export function formatBits(maskIndex) {
  const data = maskIndex; // niveau M = 00 sur les deux bits de poids fort
  let remainder = data;
  for (let i = 0; i < 10; i++) {
    remainder = (remainder << 1) ^ ((remainder >>> 9) * FORMAT_GENERATOR);
  }
  return ((data << 10) | remainder) ^ FORMAT_MASK;
}

/**
 * Bits de version (18 bits), dessinés à partir de la version 7.
 * @param {number} version
 * @returns {number}
 */
export function versionBits(version) {
  let remainder = version;
  for (let i = 0; i < 12; i++) {
    remainder = (remainder << 1) ^ ((remainder >>> 11) * VERSION_GENERATOR);
  }
  return (version << 12) | remainder;
}

/**
 * Codewords de données disponibles pour une version.
 * @param {number} version
 * @returns {number}
 */
function dataCodewords(version) {
  const [, groups] = BLOCKS_M[version - 1];
  return groups.reduce((sum, [count, size]) => sum + count * size, 0);
}

/**
 * Plus petite version qui contient ces octets.
 * @param {number} byteCount
 * @returns {number}
 */
function chooseVersion(byteCount) {
  for (let version = 1; version <= MAX_VERSION; version++) {
    const countBits = version < 10 ? 8 : 16;
    if (4 + countBits + byteCount * 8 <= dataCodewords(version) * 8) return version;
  }
  throw new RangeError(`Text too long for a QR code (${byteCount} bytes)`);
}

/**
 * Suite de bits → codewords de données complets (en-tête, terminateur, remplissage).
 * @param {Uint8Array} bytes
 * @param {number} version
 * @returns {number[]}
 */
function buildDataCodewords(bytes, version) {
  /** @type {number[]} */
  const bits = [];
  const push = (/** @type {number} */ value, /** @type {number} */ length) => {
    for (let i = length - 1; i >= 0; i--) bits.push((value >>> i) & 1);
  };
  push(BYTE_MODE, 4);
  push(bytes.length, version < 10 ? 8 : 16);
  for (const byte of bytes) push(byte, 8);
  const capacity = dataCodewords(version) * 8;
  push(0, Math.min(4, capacity - bits.length));
  push(0, (8 - (bits.length % 8)) % 8);
  const codewords = [];
  for (let i = 0; i < bits.length; i += 8) {
    codewords.push(bits.slice(i, i + 8).reduce((byte, bit) => (byte << 1) | bit, 0));
  }
  for (let i = 0; codewords.length < capacity / 8; i++) codewords.push(PAD_BYTES[i % 2]);
  return codewords;
}

/**
 * Découpe en blocs, ajoute la correction de chaque bloc, puis entrelace.
 * @param {number[]} data
 * @param {number} version
 * @returns {number[]}
 */
function addErrorCorrection(data, version) {
  const [ecPerBlock, groups] = BLOCKS_M[version - 1];
  /** @type {number[][]} */
  const blocks = [];
  let offset = 0;
  for (const [count, size] of groups) {
    for (let i = 0; i < count; i++) {
      blocks.push(data.slice(offset, offset + size));
      offset += size;
    }
  }
  const corrections = blocks.map((block) => reedSolomonRemainder(block, ecPerBlock));
  return [...interleave(blocks), ...interleave(corrections)];
}

/**
 * Entrelacement : 1er codeword de chaque bloc, puis le 2e, etc.
 * @param {number[][]} blocks
 * @returns {number[]}
 */
function interleave(blocks) {
  const longest = Math.max(...blocks.map((block) => block.length));
  const result = [];
  for (let i = 0; i < longest; i++) {
    for (const block of blocks) if (i < block.length) result.push(block[i]);
  }
  return result;
}

/**
 * @typedef {object} Grid
 * @property {number} size
 * @property {boolean[][]} modules     [ligne][colonne], true = noir.
 * @property {boolean[][]} isFunction  Modules fixes (repérage, synchro…), jamais masqués.
 */

/**
 * @param {number} version
 * @returns {Grid}
 */
function createGrid(version) {
  const size = 17 + 4 * version;
  const blank = () => Array.from({ length: size }, () => new Array(size).fill(false));
  return { size, modules: blank(), isFunction: blank() };
}

/**
 * Pose un module fixe.
 * @param {Grid} grid
 * @param {number} x
 * @param {number} y
 * @param {boolean} isDark
 */
function setFunction(grid, x, y, isDark) {
  grid.modules[y][x] = isDark;
  grid.isFunction[y][x] = true;
}

/**
 * Motif de repérage 7 × 7 et sa marge claire, centré en (x, y).
 * @param {Grid} grid
 * @param {number} x
 * @param {number} y
 */
function drawFinder(grid, x, y) {
  for (let dy = -4; dy <= 4; dy++) {
    for (let dx = -4; dx <= 4; dx++) {
      const distance = Math.max(Math.abs(dx), Math.abs(dy));
      const [xx, yy] = [x + dx, y + dy];
      if (xx >= 0 && xx < grid.size && yy >= 0 && yy < grid.size) {
        setFunction(grid, xx, yy, distance !== 2 && distance !== 4);
      }
    }
  }
}

/**
 * Motifs d'alignement 5 × 5 (sauf aux coins occupés par les repérages).
 * @param {Grid} grid
 * @param {number} version
 */
function drawAlignments(grid, version) {
  const positions = ALIGNMENT_POSITIONS[version - 1];
  const last = positions.length - 1;
  positions.forEach((y, i) => {
    positions.forEach((x, j) => {
      if ((i === 0 && j === 0) || (i === 0 && j === last) || (i === last && j === 0)) return;
      for (let dy = -2; dy <= 2; dy++) {
        for (let dx = -2; dx <= 2; dx++) {
          setFunction(grid, x + dx, y + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
        }
      }
    });
  });
}

/**
 * Bits de format (deux copies) et module toujours sombre.
 * @param {Grid} grid
 * @param {number} maskIndex
 */
function drawFormat(grid, maskIndex) {
  const bits = formatBits(maskIndex);
  const bit = (/** @type {number} */ i) => ((bits >>> i) & 1) === 1;
  const { size } = grid;
  for (let i = 0; i <= 5; i++) setFunction(grid, 8, i, bit(i));
  setFunction(grid, 8, 7, bit(6));
  setFunction(grid, 8, 8, bit(7));
  setFunction(grid, 7, 8, bit(8));
  for (let i = 9; i < 15; i++) setFunction(grid, 14 - i, 8, bit(i));
  for (let i = 0; i < 8; i++) setFunction(grid, size - 1 - i, 8, bit(i));
  for (let i = 8; i < 15; i++) setFunction(grid, 8, size - 15 + i, bit(i));
  setFunction(grid, 8, size - 8, true);
}

/**
 * Bits de version (deux blocs 6 × 3), à partir de la version 7.
 * @param {Grid} grid
 * @param {number} version
 */
function drawVersion(grid, version) {
  if (version < 7) return;
  const bits = versionBits(version);
  for (let i = 0; i < 18; i++) {
    const isDark = ((bits >>> i) & 1) === 1;
    const a = grid.size - 11 + (i % 3);
    const b = Math.floor(i / 3);
    setFunction(grid, a, b, isDark);
    setFunction(grid, b, a, isDark);
  }
}

/**
 * Tous les motifs fixes ; le format est réservé (réécrit avec le masque choisi).
 * @param {Grid} grid
 * @param {number} version
 */
function drawFunctionPatterns(grid, version) {
  for (let i = 0; i < grid.size; i++) {
    setFunction(grid, 6, i, i % 2 === 0);
    setFunction(grid, i, 6, i % 2 === 0);
  }
  drawFinder(grid, 3, 3);
  drawFinder(grid, grid.size - 4, 3);
  drawFinder(grid, 3, grid.size - 4);
  drawAlignments(grid, version);
  drawFormat(grid, 0);
  drawVersion(grid, version);
}

/**
 * Place les codewords en zigzag, par colonnes de deux, de droite à gauche.
 * @param {Grid} grid
 * @param {number[]} codewords
 */
function drawCodewords(grid, codewords) {
  const { size } = grid;
  let i = 0;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5; // la colonne de synchronisation est sautée
    const isUpward = ((right + 1) & 2) === 0;
    for (let vert = 0; vert < size; vert++) {
      const y = isUpward ? size - 1 - vert : vert;
      for (let j = 0; j < 2; j++) {
        const x = right - j;
        if (grid.isFunction[y][x] || i >= codewords.length * 8) continue;
        grid.modules[y][x] = ((codewords[i >>> 3] >>> (7 - (i & 7))) & 1) === 1;
        i++;
      }
    }
  }
}

/**
 * Applique (ou retire : l'opération est sa propre inverse) un masque.
 * @param {Grid} grid
 * @param {number} maskIndex
 */
function applyMask(grid, maskIndex) {
  const condition = MASKS[maskIndex];
  for (let y = 0; y < grid.size; y++) {
    for (let x = 0; x < grid.size; x++) {
      if (!grid.isFunction[y][x] && condition(x, y)) grid.modules[y][x] = !grid.modules[y][x];
    }
  }
}

/**
 * Pénalités d'une ligne (règle 1 : suites de 5 et plus ; règle 3 : faux repérages).
 * @param {boolean[]} line
 * @returns {number}
 */
function linePenalty(line) {
  let result = 0;
  let run = 1;
  for (let i = 1; i <= line.length; i++) {
    if (i < line.length && line[i] === line[i - 1]) {
      run++;
      continue;
    }
    if (run >= 5) result += PENALTY.run + run - 5;
    run = 1;
  }
  const padded = [false, false, false, false, ...line, false, false, false, false];
  for (let i = 0; i + 11 <= padded.length; i++) {
    for (const pattern of FINDER_LIKE) {
      if (pattern.every((value, k) => padded[i + k] === value)) result += PENALTY.finder;
    }
  }
  return result;
}

/**
 * Score de pénalité d'une matrice (plus bas = plus facile à lire).
 * @param {boolean[][]} modules
 * @returns {number}
 */
function penaltyScore(modules) {
  const size = modules.length;
  let result = 0;
  let dark = 0;
  for (let i = 0; i < size; i++) {
    result += linePenalty(modules[i]) + linePenalty(modules.map((row) => row[i]));
  }
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if (modules[y][x]) dark++;
      if (x === size - 1 || y === size - 1) continue;
      const color = modules[y][x];
      const isBlock =
        modules[y][x + 1] === color &&
        modules[y + 1][x] === color &&
        modules[y + 1][x + 1] === color;
      if (isBlock) result += PENALTY.block;
    }
  }
  const total = size * size;
  return result + (Math.ceil(Math.abs(dark * 20 - total * 10) / total) - 1) * PENALTY.balance;
}

/**
 * Encode un texte (UTF-8) en QR code, niveau de correction M.
 * @param {string} text
 * @returns {boolean[][]}  Matrice carrée [ligne][colonne], true = module noir.
 * @throws {RangeError} Si le texte dépasse la capacité de la version 10 (213 octets).
 */
export function encodeQr(text) {
  const bytes = new TextEncoder().encode(text);
  const version = chooseVersion(bytes.length);
  const grid = createGrid(version);
  drawFunctionPatterns(grid, version);
  drawCodewords(grid, addErrorCorrection(buildDataCodewords(bytes, version), version));
  let bestMask = 0;
  let bestScore = Number.POSITIVE_INFINITY;
  for (let mask = 0; mask < MASKS.length; mask++) {
    applyMask(grid, mask);
    drawFormat(grid, mask);
    const score = penaltyScore(grid.modules);
    if (score < bestScore) [bestMask, bestScore] = [mask, score];
    applyMask(grid, mask);
  }
  applyMask(grid, bestMask);
  drawFormat(grid, bestMask);
  return grid.modules;
}
