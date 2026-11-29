// @ts-check
/**
 * Pochettes trouvées sur Discogs ou le Cover Art Archive (MusicBrainz) :
 * - `preview(url)` : l'image, relayée par le serveur (la page reste sous CSP stricte : elle
 *   n'affiche que des images de son propre site) ;
 * - `setCover(id, …)` : enregistre l'image dans le dossier de la chanson, sous le nom de la
 *   norme de nommage (« Artiste - Titre [CO].jpg »), puis met à jour #COVER.
 *   Un fichier du même nom est d'abord sauvegardé (dossier de sauvegarde), puis remplacé de
 *   façon atomique. Une ancienne pochette d'un autre nom reste dans le dossier.
 *
 * Seules les adresses HTTPS de Discogs et du Cover Art Archive sont téléchargées, redirections
 * comprises, et seul un vrai JPEG ou PNG est accepté.
 *
 * @module services/coverService
 */
import { access } from 'node:fs/promises';
import path from 'node:path';
import { APP_VERSION } from '../config/index.js';
import { imageTypeOf, isAllowedCoverUrl, MAX_COVER_BYTES } from '../parsers/coverImage.js';
import { expectedName, titleWithoutDuetMark } from '../parsers/naming.js';
import { resolveInside } from '../utils/safePath.js';
import { backupFile, writeFileAtomic } from './fileWriter.js';
import { SongEditError } from './songEditService.js';

const TIMEOUT_MS = 20_000;
const MAX_REDIRECTS = 4;
/** Images gardées en mémoire (l'aperçu puis l'enregistrement ne téléchargent qu'une fois). */
const CACHE_SIZE = 12;

/**
 * @param {object} deps
 * @param {import('./catalogService.js').Catalog} deps.catalog
 * @param {import('./songEditService.js').SongEditor} deps.editor
 * @param {string} deps.backupDir
 * @param {() => import('../parsers/naming.js').NamingRules} deps.getNaming
 * @param {typeof fetch} [deps.fetch]  Remplaçable dans les tests.
 * @param {Pick<Console, 'info' | 'warn'>} [deps.logger]
 */
export function createCovers({
  catalog,
  editor,
  backupDir,
  getNaming,
  fetch: fetchImpl = globalThis.fetch,
  logger = console,
}) {
  /** @type {Map<string, { data: Buffer, type: 'jpg' | 'png' }>} */
  const cache = new Map();

  /**
   * Télécharge une pochette (adresse vérifiée, redirections suivies à la main).
   * @param {string} url
   * @returns {Promise<{ data: Buffer, type: 'jpg' | 'png' }>}
   * @throws {SongEditError}  COVER_URL_REFUSED, COVER_DOWNLOAD_FAILED, COVER_NOT_IMAGE.
   */
  async function download(url) {
    const cached = cache.get(url);
    if (cached) return cached;
    let current = url;
    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      if (!isAllowedCoverUrl(current)) {
        throw new SongEditError(
          'COVER_URL_REFUSED',
          'Only Discogs or Cover Art Archive images',
          400,
        );
      }
      let response;
      try {
        response = await fetchImpl(current, {
          redirect: 'manual',
          headers: { 'User-Agent': `UltraStarWebManager/${APP_VERSION}`, Accept: 'image/*' },
          signal: AbortSignal.timeout(TIMEOUT_MS),
        });
      } catch (error) {
        logger.warn(`Cover download failed: ${/** @type {Error} */ (error).message}`);
        throw new SongEditError('COVER_DOWNLOAD_FAILED', 'Image could not be downloaded', 502);
      }
      if (response.status >= 300 && response.status < 400) {
        const location = response.headers.get('location');
        if (!location) break;
        current = new URL(location, current).toString();
        continue;
      }
      if (!response.ok) break;
      if (Number(response.headers.get('content-length')) > MAX_COVER_BYTES) {
        throw new SongEditError('COVER_TOO_LARGE', 'Image is too large', 413);
      }
      const data = Buffer.from(await response.arrayBuffer());
      if (data.length > MAX_COVER_BYTES) {
        throw new SongEditError('COVER_TOO_LARGE', 'Image is too large', 413);
      }
      const type = imageTypeOf(data);
      if (!type) throw new SongEditError('COVER_NOT_IMAGE', 'Not a JPEG or PNG image', 422);
      if (cache.size >= CACHE_SIZE) cache.delete(/** @type {string} */ (cache.keys().next().value));
      const image = { data, type };
      cache.set(url, image);
      return image;
    }
    throw new SongEditError('COVER_DOWNLOAD_FAILED', 'Image could not be downloaded', 502);
  }

  return {
    /**
     * Image pour l'aperçu.
     * @param {string} url
     */
    preview: download,

    /**
     * Enregistre la pochette d'une chanson.
     * @param {string} id
     * @param {{ url: string, expectedModifiedAt: number }} request
     * @returns {Promise<{ song: import('./catalogService.js').Song, file: string,
     *   coverBackup: string | null, backup: string | null }>}
     *   `coverBackup` : ancienne image du même nom ; `backup` : le .txt (si #COVER a changé).
     * @throws {SongEditError}
     */
    async setCover(id, { url, expectedModifiedAt }) {
      const song = catalog.getSong(id);
      const folder = song ? catalog.resolveSongFolder(song) : null;
      if (!song || !folder) throw new SongEditError('SONG_NOT_FOUND', 'Song not found', 404);
      // Contrôle avant de télécharger (le .txt est revérifié à l'écriture de #COVER).
      if (Math.abs(song.modifiedAt - expectedModifiedAt) > 1) {
        throw new SongEditError(
          'SONG_CHANGED',
          'The song file changed since it was displayed: refresh and try again',
          409,
        );
      }
      const { data, type } = await download(url);

      const pattern = getNaming().cover.pattern;
      const stem = expectedName(pattern, song.artist ?? '', titleWithoutDuetMark(song.title ?? ''));
      const name = `${stem.trim() || 'cover'}.${type}`;
      const target = resolveInside(folder, name);
      if (!target || path.dirname(target) !== path.resolve(folder)) {
        throw new SongEditError('INVALID_FILE_NAME', 'Invalid cover file name', 400);
      }
      const exists = await access(target).then(
        () => true,
        () => false,
      );
      const relativePath = song.folder ? `${song.folder}/${name}` : name;
      const coverBackup = exists
        ? await backupFile({ file: target, relativePath, backupDir })
        : null;
      await writeFileAtomic(target, data);
      logger.info(`Cover saved: ${relativePath}${coverBackup ? ` (backup: ${coverBackup})` : ''}`);

      const result = await editor.editHeaders(id, { values: { COVER: name }, expectedModifiedAt });
      // #COVER déjà à ce nom : le .txt n'a pas changé, mais la chanson est relue (fichier trouvé).
      const refreshed =
        result.changes.length > 0 ? result.song : ((await catalog.refreshSong(id)) ?? result.song);
      return { song: refreshed, file: name, coverBackup, backup: result.backup };
    },
  };
}

/** @typedef {ReturnType<typeof createCovers>} Covers */
