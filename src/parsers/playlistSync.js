// @ts-check
/**
 * Comparaison des playlists de PLAYLIST_DIR avec celles qu'UltraStar Deluxe lit réellement
 * (ULTRASTAR_DIR/playlists). FONCTIONS PURES : les fichiers sont lus par le service.
 *
 * UltraStar Deluxe ne lit que son propre dossier playlists. Quand on édite les playlists
 * ailleurs (ici, puis copie avec FreeFileSync…), une copie oubliée fait croire à un problème
 * de chanson : le journal cite des lignes qui n'existent plus dans la version corrigée.
 *
 * La comparaison porte sur le CONTENU (empreinte), pas sur la date : une copie identique mais
 * plus récente reste « à jour ». Noms de fichiers comparés sans la casse (Windows).
 *
 * @module parsers/playlistSync
 */

/**
 * @typedef {object} PlaylistCopyInfo
 * @property {string} file        Nom du fichier .upl.
 * @property {number} modifiedAt  Date de modification (ms).
 * @property {string} hash        Empreinte du contenu.
 */

/**
 * État de la copie d'UltraStar Deluxe :
 * - `outdated`      : contenus différents, la version de PLAYLIST_DIR est la plus récente ;
 * - `newerInUsdx`   : contenus différents, la copie d'UltraStar est plus récente (modifiée
 *                     dans le jeu ?) : ne pas l'écraser sans regarder ;
 * - `missingInUsdx` : absente du dossier d'UltraStar Deluxe ;
 * - `onlyInUsdx`    : présente seulement chez UltraStar Deluxe (créée dans le jeu ?).
 * @typedef {'outdated' | 'newerInUsdx' | 'missingInUsdx' | 'onlyInUsdx'} PlaylistCopyStatus
 */

/**
 * @param {PlaylistCopyInfo[]} sources  Playlists de PLAYLIST_DIR.
 * @param {PlaylistCopyInfo[]} copies   Playlists du dossier d'UltraStar Deluxe.
 * @returns {{ file: string, status: PlaylistCopyStatus }[]}  Seulement les écarts, triés
 *   par nom de fichier (nom de PLAYLIST_DIR quand il existe).
 */
export function comparePlaylistCopies(sources, copies) {
  const key = (/** @type {string} */ file) => file.toLowerCase();
  const copyByKey = new Map(copies.map((copy) => [key(copy.file), copy]));
  /** @type {{ file: string, status: PlaylistCopyStatus }[]} */
  const result = [];
  for (const source of sources) {
    const copy = copyByKey.get(key(source.file));
    copyByKey.delete(key(source.file));
    if (!copy) result.push({ file: source.file, status: 'missingInUsdx' });
    else if (copy.hash !== source.hash) {
      result.push({
        file: source.file,
        status: copy.modifiedAt > source.modifiedAt ? 'newerInUsdx' : 'outdated',
      });
    }
  }
  for (const copy of copyByKey.values()) result.push({ file: copy.file, status: 'onlyInUsdx' });
  return result.sort((a, b) => a.file.localeCompare(b.file, 'fr', { sensitivity: 'base' }));
}
