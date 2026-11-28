// @ts-check
/**
 * Conversion de la musique d'une chanson en MP3 (M4A, OGG, FLAC, WAV…, ou faux MP3 : WAV
 * renommé). Le MP3 est le format le plus compatible (UltraStar, éditeurs, navigateurs) et le
 * seul qui reçoit le ReplayGain.
 *
 * Étapes : ffmpeg écrit un MP3 temporaire (VBR qualité 2) → contrôle (non vide) →
 * - autre extension : renommé en `<nom>.mp3`, puis #AUDIO / #MP3 mis à jour dans chaque .txt du
 *   dossier qui utilise ce fichier (sauvegarde datée de chacun) ; l'original n'est retiré que
 *   si plus aucun .txt ne l'utilise ;
 * - faux MP3 : le fichier est remplacé sous le même nom (.txt inchangé).
 * L'original est copié dans BACKUP_DIR avant d'être retiré ou remplacé (désactivable dans les
 * préférences).
 *
 * En masse (corrections en masse, onglet « Musique pas en MP3 ») : un lot traité en tâche de
 * fond, chanson après chanson, que l'on peut arrêter après la chanson en cours.
 *
 * @module services/audioConvertService
 */
import { access, rm, stat, unlink } from 'node:fs/promises';
import path from 'node:path';
import { resolveInside } from '../utils/safePath.js';
import { FfmpegError } from './ffmpegService.js';
import { backupFile, renameWithRetry, replaceFile } from './fileWriter.js';
import { readAudioContainer } from './replayGainService.js';
import { SongEditError } from './songEditService.js';

/** Écart toléré sur la date de modification du .txt, en ms. */
const MTIME_TOLERANCE_MS = 1;

/** @param {string} file */
const exists = (file) =>
  access(file).then(
    () => true,
    () => false,
  );

/**
 * @typedef {object} AudioConversionPlan
 * @property {string} from          Fichier audio actuel.
 * @property {string} to            MP3 produit.
 * @property {boolean} replaces     Même nom (faux MP3) : le .txt ne change pas.
 * @property {boolean} keepOriginal L'original est sauvegardé (préférence).
 * @property {string[]} txtFiles    .txt du dossier qui utilisent ce fichier (mis à jour).
 */

/**
 * @typedef {object} Mp3Candidate  Musique à convertir (simulation en masse).
 * @property {string} id
 * @property {string | null} artist
 * @property {string | null} title
 * @property {string} file        « dossier/fichier audio ».
 * @property {string} format      Format actuel (« M4A », « WAV »…).
 * @property {string} target      Nom du MP3 produit.
 * @property {number | null} size Taille du fichier audio (octets).
 * @property {number} sharedBy    Nombre de .txt du dossier qui l'utilisent (duo…).
 * @property {number} modifiedAt  Date du .txt.
 */

/**
 * @typedef {object} Mp3BatchItem
 * @property {string} id
 * @property {string | null} artist
 * @property {string | null} title
 * @property {'pending' | 'running' | 'converted' | 'error' | 'skipped'} status
 * @property {string | null} code
 */

/**
 * @typedef {object} Mp3Batch  Lot de conversions en MP3 (un seul à la fois).
 * @property {'running' | 'done' | 'stopped'} state
 * @property {boolean} stopRequested
 * @property {number} startedAt
 * @property {number | null} finishedAt
 * @property {Mp3BatchItem[]} items
 */

/**
 * @param {object} options
 * @param {import('./catalogService.js').Catalog} options.catalog
 * @param {import('./songEditService.js').SongEditor} options.editor
 * @param {import('./ffmpegService.js').Ffmpeg} options.ffmpeg
 * @param {string} options.backupDir
 * @param {() => boolean} [options.backupOriginal]  Préférence : sauvegarder l'original.
 * @param {Pick<Console, 'info' | 'warn'>} [options.logger]
 */
export function createAudioConverter({
  catalog,
  editor,
  ffmpeg,
  backupDir,
  backupOriginal = () => true,
  logger = console,
}) {
  /** Une conversion à la fois (ffmpeg décode tout le morceau). */
  let busy = false;
  /** Lot en cours ou dernier lot terminé. @type {(Omit<Mp3Batch, 'items'> & { items: (Mp3BatchItem & { expectedModifiedAt: number })[] }) | null} */
  let batch = null;

  /**
   * Copie publique du lot (sans les dates attendues).
   * @param {NonNullable<typeof batch>} target
   * @returns {Mp3Batch}
   */
  function copyBatch(target) {
    return {
      ...target,
      items: target.items.map(({ expectedModifiedAt: _, ...item }) => ({ ...item })),
    };
  }

  /**
   * Traite le lot chanson après chanson ; s'arrête proprement si l'arrêt est demandé.
   * @param {NonNullable<typeof batch>} target
   */
  async function runBatch(target) {
    for (const item of target.items) {
      if (target.stopRequested) {
        item.status = 'skipped';
        continue;
      }
      item.status = 'running';
      try {
        await convert(await prepare(item.id, item.expectedModifiedAt), item.expectedModifiedAt);
        item.status = 'converted';
      } catch (error) {
        // Musique partagée (duo) déjà convertie avec la chanson précédente : rien à faire.
        if (error instanceof SongEditError && error.code === 'AUDIO_ALREADY_MP3') {
          item.status = 'converted';
          continue;
        }
        if (!(error instanceof SongEditError)) logger.warn(`MP3 batch: ${error}`);
        item.status = 'error';
        item.code = error instanceof SongEditError ? error.code : 'AUDIO_CONVERSION_FAILED';
      }
    }
    target.state = target.stopRequested ? 'stopped' : 'done';
    target.finishedAt = Date.now();
    const converted = target.items.filter((i) => i.status === 'converted').length;
    logger.info(`MP3 batch ${target.state}: ${converted}/${target.items.length} converted`);
  }

  /**
   * Vérifications et plan (aucune écriture).
   * @param {string} id
   * @param {number} expectedModifiedAt
   */
  async function prepare(id, expectedModifiedAt) {
    const song = catalog.getSong(id);
    if (!song) throw new SongEditError('SONG_NOT_FOUND', 'Song not found', 404);
    const folder = catalog.resolveSongFolder(song);
    const name = song.files.audio;
    const source = folder && name ? resolveInside(folder, name) : null;
    if (!folder || !name || !source) {
      throw new SongEditError('AUDIO_NOT_FOUND', 'This song has no audio file', 404);
    }
    if (song.files.video && song.files.video.toLowerCase() === name.toLowerCase()) {
      // Vidéo qui sert de musique : « Créer le MP3 » (extraction), pas une conversion.
      throw new SongEditError('VIDEO_IS_AUDIO', 'The audio file is the video file', 409);
    }
    const isMp3 = path.extname(name).toLowerCase() === '.mp3';
    if (isMp3 && (await readAudioContainer(source)) !== 'wav') {
      throw new SongEditError('AUDIO_ALREADY_MP3', 'The audio file is already an MP3', 409);
    }
    const to = isMp3 ? name : `${path.parse(name).name}.mp3`;
    const target = path.join(folder, to);
    if (!isMp3 && (await exists(target))) {
      throw new SongEditError('AUDIO_TARGET_EXISTS', `${to} already exists`, 409, { file: to });
    }
    const info = await stat(/** @type {string} */ (catalog.resolveSongFile(song))).catch(
      () => null,
    );
    if (!info || Math.abs(info.mtimeMs - expectedModifiedAt) > MTIME_TOLERANCE_MS) {
      throw new SongEditError(
        'SONG_CHANGED',
        'The song file changed since it was displayed: refresh and try again',
        409,
      );
    }
    const key = name.toLowerCase();
    const users = catalog
      .getSongs()
      .filter((other) => other.folder === song.folder && other.files.audio?.toLowerCase() === key);
    /** @type {AudioConversionPlan} */
    const plan = {
      from: name,
      to,
      replaces: isMp3,
      keepOriginal: backupOriginal(),
      txtFiles: users.map((other) => other.txtFile),
    };
    return { song, folder, source, target, plan, users };
  }

  /**
   * Conversion (ffmpeg réservé par l'appelant).
   * @param {Awaited<ReturnType<typeof prepare>>} prepared
   * @param {number} expectedModifiedAt
   */
  async function convert({ song, folder, source, target, plan, users }, expectedModifiedAt) {
    const temp = path.join(folder, `.${path.parse(plan.to).name}.usm-converting.mp3`);
    try {
      await ffmpeg.extractAudioToMp3({ input: source, output: temp });
      const { size } = await stat(temp);
      if (size === 0) {
        throw new SongEditError('AUDIO_CONVERSION_FAILED', 'Converted MP3 is empty', 500);
      }
      const backup = plan.keepOriginal
        ? await backupFile({ file: source, relativePath: `${song.folder}/${plan.from}`, backupDir })
        : null;

      if (plan.replaces) {
        await replaceFile(temp, source); // le fichier peut être en cours de lecture
        for (const other of users) await catalog.refreshSong(other.id);
        logger.info(
          `Audio converted to MP3: ${song.folder}/${plan.from} (backup: ${backup ?? 'disabled'})`,
        );
        return { plan, song: catalog.getSong(song.id) ?? song, backup, headers: [] };
      }

      await renameWithRetry(temp, target);
      /** @type {string[]} */
      let headers = [];
      try {
        const result = await editor.setAudioFile(song.id, { audio: plan.to, expectedModifiedAt });
        headers = result.headers;
      } catch (error) {
        await rm(target, { force: true }); // le .txt n'a pas changé : on revient en arrière
        throw error;
      }
      // Autres .txt du dossier (duo…) qui utilisent le même fichier.
      let unused = true;
      for (const other of users) {
        if (other.id === song.id) continue;
        try {
          await editor.setAudioFile(other.id, {
            audio: plan.to,
            expectedModifiedAt: other.modifiedAt,
          });
        } catch (error) {
          unused = false; // .txt modifié ailleurs : l'original reste pour ne pas le casser
          logger.warn(`Audio kept for ${other.folder}/${other.txtFile}: ${error}`);
        }
      }
      if (unused) await unlink(source);
      logger.info(
        `Audio converted to MP3: ${song.folder}/${plan.from} → ${plan.to} (backup: ${backup ?? 'disabled'})`,
      );
      return { plan, song: catalog.getSong(song.id) ?? song, backup, headers };
    } catch (error) {
      if (error instanceof FfmpegError) {
        throw new SongEditError(
          error.code === 'FFMPEG_NOT_AVAILABLE' ? error.code : 'AUDIO_CONVERSION_FAILED',
          error.message,
          error.code === 'FFMPEG_NOT_AVAILABLE' ? 503 : 500,
        );
      }
      throw error;
    } finally {
      await rm(temp, { force: true });
    }
  }

  return {
    /**
     * Convertit la musique d'une chanson en MP3 (ou simule avec `dryRun`).
     * @param {string} id
     * @param {{ expectedModifiedAt: number, dryRun?: boolean }} request
     * @returns {Promise<{ plan: AudioConversionPlan, song: import('./catalogService.js').Song,
     *   backup: string | null, headers: string[] }>}
     * @throws {SongEditError}
     */
    async convertToMp3(id, { expectedModifiedAt, dryRun = false }) {
      const prepared = await prepare(id, expectedModifiedAt);
      if (dryRun) return { plan: prepared.plan, song: prepared.song, backup: null, headers: [] };
      if (!(await ffmpeg.isAvailable())) {
        throw new SongEditError('FFMPEG_NOT_AVAILABLE', 'ffmpeg is not available', 503);
      }
      if (busy) throw new SongEditError('CONVERSION_BUSY', 'Another conversion is running', 409);
      busy = true;
      try {
        return await convert(prepared, expectedModifiedAt);
      } finally {
        busy = false;
      }
    },

    /**
     * Musiques à convertir (simulation en masse) : chansons signalées « musique pas en MP3 »
     * (avertissement détecté dans les préférences). Un fichier utilisé par plusieurs .txt du
     * dossier (duo) n'apparaît qu'une fois : sa conversion met à jour tous ces .txt.
     * @returns {Promise<{ available: boolean, backup: boolean, items: Mp3Candidate[] }>}
     */
    async listCandidates() {
      const songs = catalog
        .getSongs()
        .filter((song) => song.warnings.some((w) => w.code === 'AUDIO_NOT_MP3'));
      /** @type {Map<string, Mp3Candidate>} */
      const byFile = new Map();
      for (const song of songs) {
        const audio = /** @type {string} */ (song.files.audio);
        const key = `${song.folder}/${audio}`.toLowerCase();
        const existing = byFile.get(key);
        if (existing) {
          existing.sharedBy += 1;
          continue;
        }
        const folder = catalog.resolveSongFolder(song);
        const file = folder ? resolveInside(folder, audio) : null;
        const size = file
          ? await stat(file).then(
              (s) => s.size,
              () => null,
            )
          : null;
        const warning = song.warnings.find((w) => w.code === 'AUDIO_NOT_MP3');
        const isMp3 = path.extname(audio).toLowerCase() === '.mp3';
        byFile.set(key, {
          id: song.id,
          artist: song.artist,
          title: song.title,
          file: `${song.folder}/${audio}`,
          format: String(warning?.params?.format ?? '?'),
          target: isMp3 ? audio : `${path.parse(audio).name}.mp3`,
          size,
          sharedBy: 1,
          modifiedAt: song.modifiedAt,
        });
      }
      return {
        available: await ffmpeg.isAvailable(),
        backup: backupOriginal(),
        items: [...byFile.values()],
      };
    },

    /**
     * Lance un lot de conversions en tâche de fond (un seul lot ou conversion à la fois).
     * @param {{ id: string, expectedModifiedAt: number }[]} items
     * @returns {Promise<Mp3Batch>}
     * @throws {SongEditError} FFMPEG_NOT_AVAILABLE, CONVERSION_BUSY
     */
    async startBatch(items) {
      if (!(await ffmpeg.isAvailable())) {
        throw new SongEditError('FFMPEG_NOT_AVAILABLE', 'ffmpeg is not available', 503);
      }
      if (busy) throw new SongEditError('CONVERSION_BUSY', 'Another conversion is running', 409);
      const created = {
        state: /** @type {const} */ ('running'),
        stopRequested: false,
        startedAt: Date.now(),
        finishedAt: null,
        items: items.map(({ id, expectedModifiedAt }) => {
          const song = catalog.getSong(id);
          return {
            id,
            expectedModifiedAt,
            artist: song?.artist ?? null,
            title: song?.title ?? null,
            status: /** @type {Mp3BatchItem['status']} */ ('pending'),
            code: null,
          };
        }),
      };
      batch = /** @type {NonNullable<typeof batch>} */ (created);
      busy = true;
      runBatch(batch).finally(() => {
        busy = false;
      });
      return copyBatch(batch);
    },

    /** Lot en cours ou dernier lot terminé (null s'il n'y en a pas eu). @returns {Mp3Batch | null} */
    getBatch() {
      return batch ? copyBatch(batch) : null;
    },

    /** Demande l'arrêt du lot après la chanson en cours. @returns {Mp3Batch | null} */
    stopBatch() {
      if (batch?.state === 'running') batch.stopRequested = true;
      return batch ? copyBatch(batch) : null;
    },
  };
}

/** @typedef {ReturnType<typeof createAudioConverter>} AudioConverter */
