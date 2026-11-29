// @ts-check
/**
 * Lecture du `config.ini` d'UltraStar Deluxe (dossiers des chansons). FONCTION PURE.
 *
 * Extrait de la section [Directories] :
 *   SongDir1=C:\Users\…\songs
 *   #SongDir2=E:\songs        (ligne commentée : ignorée)
 *
 * @module parsers/usdxConfig
 */

/**
 * Dossiers des chansons déclarés (SongDir1, SongDir2…), dans l'ordre du fichier.
 * @param {string} text  Contenu du config.ini.
 * @returns {string[]}
 */
export function parseUsdxSongDirs(text) {
  /** @type {string[]} */
  const dirs = [];
  let inDirectories = false;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (line.startsWith('[')) {
      inDirectories = line.toLowerCase() === '[directories]';
      continue;
    }
    if (!inDirectories || line.startsWith('#') || line.startsWith(';')) continue;
    const match = /^SongDir\d*\s*=\s*(.+)$/i.exec(line);
    if (match?.[1].trim()) dirs.push(match[1].trim());
  }
  return dirs;
}
