// @ts-check
/**
 * Fichiers qu'un en-tête peut désigner (#AUDIO / #MP3, #VIDEO, #COVER, #BACKGROUND), d'après
 * leur extension. Sert au choix d'un fichier dans la fenêtre info. FONCTIONS PURES.
 *
 * @module parsers/mediaFiles
 */

/** Extensions acceptées par type de fichier (en minuscules, avec le point). */
export const MEDIA_EXTENSIONS = Object.freeze({
  audio: ['.mp3', '.ogg', '.m4a', '.opus', '.flac', '.wav', '.aac', '.wma', '.mp4', '.webm'],
  video: [
    '.mp4',
    '.m4v',
    '.avi',
    '.mkv',
    '.webm',
    '.mov',
    '.mpg',
    '.mpeg',
    '.flv',
    '.wmv',
    '.divx',
  ],
  image: ['.jpg', '.jpeg', '.png', '.webp', '.bmp', '.gif'],
});

/** Type de fichier attendu par chaque en-tête modifiable. */
export const FILE_HEADER_KINDS = Object.freeze({
  AUDIO: 'audio',
  VIDEO: 'video',
  COVER: 'image',
  BACKGROUND: 'image',
});

/**
 * Le fichier convient-il à cet en-tête (d'après son extension) ?
 * @param {keyof typeof FILE_HEADER_KINDS} header
 * @param {string} name
 */
export function fitsFileHeader(header, name) {
  const dot = name.lastIndexOf('.');
  const extension = dot > 0 ? name.slice(dot).toLowerCase() : '';
  return MEDIA_EXTENSIONS[FILE_HEADER_KINDS[header]].includes(extension);
}

/**
 * Fichiers d'un dossier qui conviennent à un en-tête, triés (fichiers cachés exclus).
 * @param {keyof typeof FILE_HEADER_KINDS} header
 * @param {string[]} fileNames
 */
export function filesForHeader(header, fileNames) {
  return fileNames
    .filter((name) => !name.startsWith('.') && fitsFileHeader(header, name))
    .sort((a, b) => a.localeCompare(b));
}
