// @ts-check
/**
 * Pochettes téléchargées sur Discogs ou le Cover Art Archive (MusicBrainz) — FONCTIONS PURES.
 *
 * - seules les adresses HTTPS de ces sites sont acceptées (le serveur télécharge lui-même :
 *   une adresse quelconque permettrait de lui faire appeler n'importe quel site) ;
 * - le contenu doit être une vraie image JPEG ou PNG (formats lus par UltraStar), reconnue
 *   à ses premiers octets et non à l'extension annoncée.
 *
 * @module parsers/coverImage
 */

/** Taille maximale d'une pochette téléchargée. */
export const MAX_COVER_BYTES = 15 * 1024 * 1024;

/** Sites autorisés : nom exact, ou sous-domaine de archive.org (stockage du Cover Art Archive). */
const ALLOWED_HOSTS = new Set([
  'i.discogs.com',
  'img.discogs.com',
  'coverartarchive.org',
  'archive.org',
]);

/**
 * L'adresse est-elle une image de Discogs ou du Cover Art Archive ?
 * @param {string} url
 * @returns {boolean}
 */
export function isAllowedCoverUrl(url) {
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    return false;
  }
  if (parsed.protocol !== 'https:' || parsed.username || parsed.password || parsed.port)
    return false;
  const host = parsed.hostname.toLowerCase();
  return ALLOWED_HOSTS.has(host) || host.endsWith('.archive.org');
}

/**
 * Format d'une image d'après ses premiers octets.
 * @param {Uint8Array} bytes
 * @returns {'jpg' | 'png' | null}
 */
export function imageTypeOf(bytes) {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff)
    return 'jpg';
  const png = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (bytes.length >= 8 && png.every((byte, i) => bytes[i] === byte)) return 'png';
  return null;
}

/**
 * @typedef {object} CoverProposal  Pochette proposée.
 * @property {string} url          Adresse de l'image (autorisée par isAllowedCoverUrl).
 * @property {number | null} width
 * @property {number | null} height
 */

/**
 * Pochette d'un disque Discogs (champ `images`) : l'image principale, sinon la première.
 * @param {any} data  Master ou édition.
 * @returns {CoverProposal | null}
 */
export function discogsCover(data) {
  const images = Array.isArray(data?.images) ? data.images : [];
  const image = images.find((/** @type {any} */ i) => i?.type === 'primary') ?? images[0];
  const url = typeof image?.uri === 'string' ? image.uri : null;
  if (!url || !isAllowedCoverUrl(url)) return null;
  return { url, width: Number(image.width) || null, height: Number(image.height) || null };
}

/**
 * Pochette d'un album dans le Cover Art Archive (/release-group/:id) : l'image de face, en
 * 1200 px si elle existe (UltraStar : 1920 px au plus), sinon la plus grande disponible.
 * @param {any} json
 * @returns {CoverProposal | null}
 */
export function coverArtArchiveCover(json) {
  const images = Array.isArray(json?.images) ? json.images : [];
  const front = images.find((/** @type {any} */ i) => i?.front === true);
  if (!front) return null;
  const thumbnails = front.thumbnails ?? {};
  const url = [thumbnails['1200'], thumbnails.large, front.image].find(
    (candidate) =>
      typeof candidate === 'string' && isAllowedCoverUrl(candidate.replace(/^http:/, 'https:')),
  );
  return url ? { url: url.replace(/^http:/, 'https:'), width: null, height: null } : null;
}
