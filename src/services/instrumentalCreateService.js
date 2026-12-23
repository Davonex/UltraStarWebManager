// @ts-check
/**
 * Création de la piste instrumentale d'une chanson avec MVSEP, en tâche de fond.
 *
 * Étapes : envoi de l'audio → file d'attente et séparation chez MVSEP → téléchargement dans des
 * fichiers temporaires cachés → contrôle (vrai MP3) → renommage → #INSTRUMENTAL (et #VOCALS)
 * ajouté dans chaque .txt du dossier qui utilise cet audio (sauvegarde datée de chacun).
 *
 * - Tout ce qui peut être refusé l'est avant l'envoi : une séparation peut coûter des crédits.
 * - Aucun fichier existant n'est remplacé.
 * - Le .txt peut changer pendant la séparation (quelques minutes) : la ligne est ajoutée à sa
 *   version actuelle.
 * - Une seule séparation à la fois (limite des comptes gratuits de MVSEP).
 *
 * @module services/instrumentalCreateService
 */
import { access, open, rm, stat } from 'node:fs/promises';
import path from 'node:path';
import { pickStems } from '../parsers/mvsep.js';
import {
  duetPattern,
  expectedName,
  isDuetVersion,
  titleWithoutDuetMark,
} from '../parsers/naming.js';
import { isMp3Data } from '../parsers/replayGain.js';
import { resolveInside } from '../utils/safePath.js';
import { LOCKED_FILE_CODES, renameWithRetry } from './fileWriter.js';
import { MvsepError } from './mvsepService.js';
import { SongEditError } from './songEditService.js';

/** Écart toléré sur la date de modification du .txt, en ms. */
const MTIME_TOLERANCE_MS = 1;
/** Octets lus pour reconnaître un MP3. */
const MP3_HEAD_BYTES = 4;

/** @typedef {import('./catalogService.js').Song} Song */

/**
 * @typedef {object} InstrumentalPlan
 * @property {string} from             Fichier audio envoyé à MVSEP.
 * @property {string} instrumental     Piste instrumentale créée.
 * @property {string | null} vocals    Voix seule créée (si demandée).
 * @property {string[]} txtFiles       .txt du dossier qui seront modifiés.
 * @property {number | null} duration  Durée de l'audio (s), null si ffprobe est absent.
 */

/**
 * @typedef {object} InstrumentalJob  Création en cours ou terminée (la dernière par chanson).
 * @property {string} songId
 * @property {'running' | 'done' | 'error'} state
 * @property {'uploading' | 'waiting' | 'processing' | 'downloading' | 'saving'} step
 * @property {number | null} position  Rang dans la file d'attente de MVSEP.
 * @property {InstrumentalPlan} plan
 * @property {string | null} backup    Sauvegarde du .txt de la chanson.
 * @property {string[]} updatedIds     Chansons dont le .txt a été modifié.
 * @property {string[]} notUpdated     Autres .txt du dossier qui n'ont pas pu être modifiés.
 * @property {string | null} code      Code d'erreur (état « error »).
 * @property {Record<string, unknown> | null} params  Variables du message d'erreur.
 * @property {number} startedAt
 * @property {number | null} finishedAt
 */

/** @param {string} file */
const exists = (file) =>
  access(file).then(
    () => true,
    () => false,
  );

/** @param {string | null | undefined} name  Clé de comparaison (Windows ignore la casse). */
const fileKey = (name) => name?.toLowerCase() ?? null;

/** @param {string} file */
async function isMp3File(file) {
  const handle = await open(file, 'r');
  try {
    const { bytesRead, buffer } = await handle.read(new Uint8Array(MP3_HEAD_BYTES));
    return isMp3Data(buffer.subarray(0, bytesRead));
  } finally {
    await handle.close();
  }
}

/** @param {string} name */
const targetExists = (name) =>
  new SongEditError('INSTRUMENTAL_TARGET_EXISTS', `${name} already exists`, 409, { file: name });

/**
 * Code et variables d'une erreur, pour l'interface.
 * @param {unknown} error
 */
function describeError(error) {
  if (error instanceof SongEditError || error instanceof MvsepError) {
    return { code: error.code, params: error.params ?? null };
  }
  const code = /** @type {NodeJS.ErrnoException} */ (error)?.code ?? '';
  return { code: LOCKED_FILE_CODES.has(code) ? 'FILE_LOCKED' : 'INTERNAL_ERROR', params: null };
}

/**
 * @param {object} options
 * @param {import('./catalogService.js').Catalog} options.catalog
 * @param {import('./songEditService.js').SongEditor} options.editor
 * @param {import('./mvsepService.js').Mvsep} options.mvsep
 * @param {Pick<import('./ffmpegService.js').Ffmpeg, 'probe'>} options.ffmpeg
 * @param {() => import('../parsers/naming.js').NamingRules} options.getNaming  Modèles de nommage.
 * @param {Pick<Console, 'info' | 'warn'>} [options.logger]
 */
export function createInstrumentalCreator({
  catalog,
  editor,
  mvsep,
  ffmpeg,
  getNaming,
  logger = console,
}) {
  /** @type {Map<string, InstrumentalJob>} */
  const jobs = new Map();
  let isBusy = false;

  /**
   * Nom d'une piste selon les préférences. Un audio propre au duo (la version solo en a un
   * autre) prend « [DUET] », comme les autres médias.
   * @param {'instrumental' | 'vocals'} kind
   * @param {Song} song
   * @param {Song[]} users  Chansons du dossier qui utilisent le même audio.
   */
  function trackName(kind, song, users) {
    if (!song.artist?.trim() || !song.title?.trim()) {
      const stem = path.parse(song.files.audio ?? '').name;
      return `${stem} ${kind === 'vocals' ? '[VOC]' : '[INSTR]'}.mp3`;
    }
    const hasOtherVersion = catalog
      .getSongs()
      .some((other) => other.folder === song.folder && !isDuetVersion(other));
    const { pattern } = getNaming()[kind];
    const chosen = users.every(isDuetVersion) && hasOtherVersion ? duetPattern(pattern) : pattern;
    return `${expectedName(chosen, song.artist, titleWithoutDuetMark(song.title))}.mp3`;
  }

  /** @param {Song} song @param {number} expectedModifiedAt */
  async function checkUnchanged(song, expectedModifiedAt) {
    const file = catalog.resolveSongFile(song);
    const info = file ? await stat(file).catch(() => null) : null;
    if (!info || Math.abs(info.mtimeMs - expectedModifiedAt) > MTIME_TOLERANCE_MS) {
      throw new SongEditError(
        'SONG_CHANGED',
        'The song file changed since it was displayed: refresh and try again',
        409,
      );
    }
  }

  /**
   * Vérifications et plan (aucune écriture, aucun envoi).
   * @param {string} id
   * @param {number} expectedModifiedAt
   * @param {boolean} withVocals
   */
  async function prepare(id, expectedModifiedAt, withVocals) {
    if (!mvsep.isConfigured()) {
      throw new MvsepError('MVSEP_NOT_CONFIGURED', 'MVSEP_TOKEN is not set');
    }
    const song = catalog.getSong(id);
    if (!song) throw new SongEditError('SONG_NOT_FOUND', 'Song not found', 404);
    const folder = catalog.resolveSongFolder(song);
    const from = song.files.audio;
    const source = folder && from ? resolveInside(folder, from) : null;
    if (!folder || !from || !source) {
      throw new SongEditError('AUDIO_NOT_FOUND', 'This song has no audio file', 404);
    }
    if (fileKey(song.files.video) === fileKey(from)) {
      throw new SongEditError('VIDEO_IS_AUDIO', 'The audio file is the video file', 409);
    }
    if (song.files.instrumental) {
      throw new SongEditError('INSTRUMENTAL_EXISTS', 'This song has an instrumental track', 409);
    }
    await checkUnchanged(song, expectedModifiedAt);

    const users = catalog
      .getSongs()
      .filter(
        (other) => other.folder === song.folder && fileKey(other.files.audio) === fileKey(from),
      );
    const updated = users.filter((other) => !other.files.instrumental);
    const instrumental = trackName('instrumental', song, users);
    const vocals = withVocals ? trackName('vocals', song, users) : null;
    for (const name of [instrumental, vocals]) {
      if (name && (await exists(path.join(folder, name)))) throw targetExists(name);
    }
    const duration = await ffmpeg.probe(source).then(
      (info) => info.duration,
      () => null,
    );
    /** @type {InstrumentalPlan} */
    const plan = {
      from,
      instrumental,
      vocals,
      txtFiles: updated.map((other) => other.txtFile),
      duration,
    };
    return { song, folder, source, plan, songIds: updated.map((other) => other.id) };
  }

  /**
   * Télécharge les pistes demandées, les contrôle, puis leur donne leur nom définitif.
   * @param {string} folder
   * @param {InstrumentalPlan} plan
   * @param {import('../parsers/mvsep.js').MvsepFile[]} files
   * @param {InstrumentalJob} job
   */
  async function saveTracks(folder, plan, files, job) {
    const stems = pickStems(files);
    const tracks = [
      { name: plan.instrumental, stem: stems.instrumental },
      ...(plan.vocals ? [{ name: plan.vocals, stem: stems.vocals }] : []),
    ].map((track) => ({
      ...track,
      target: path.join(folder, track.name),
      // Fichier caché : ignoré par le catalogue s'il traîne après une coupure.
      temp: path.join(folder, `.${path.parse(track.name).name}.usm-mvsep.mp3`),
    }));
    /** @type {string[]} */
    const created = [];
    try {
      for (const { stem, temp } of tracks) {
        if (!stem) {
          const names = files.map((file) => file.name).join(', ');
          throw new MvsepError('MVSEP_UNEXPECTED_RESULT', `Unknown MVSEP tracks: ${names}`);
        }
        await mvsep.download(stem.url, temp);
        if (!(await isMp3File(temp))) {
          throw new MvsepError('MVSEP_UNEXPECTED_RESULT', `${stem.name} is not an MP3`);
        }
      }
      job.step = 'saving';
      for (const { name, target } of tracks) {
        if (await exists(target)) throw targetExists(name);
      }
      for (const { temp, target } of tracks) {
        await renameWithRetry(temp, target);
        created.push(target);
      }
    } catch (error) {
      for (const target of created) await rm(target, { force: true });
      throw error;
    } finally {
      for (const { temp } of tracks) await rm(temp, { force: true });
    }
  }

  /**
   * Déclare les pistes dans la version actuelle d'un .txt.
   * @param {string} id
   * @param {InstrumentalPlan} plan
   * @returns {Promise<string | null>}  Sauvegarde du .txt.
   */
  async function declareTracks(id, plan) {
    const song = await catalog.refreshSong(id);
    if (!song || fileKey(song.files.audio) !== fileKey(plan.from)) {
      throw new Error('the song is gone or uses another audio file');
    }
    const { backup } = await editor.setInstrumentalFile(id, {
      instrumental: plan.instrumental,
      vocals: plan.vocals,
      expectedModifiedAt: song.modifiedAt,
    });
    return backup;
  }

  /**
   * Met à jour les .txt. Les pistes sont conservées même en cas d'échec : la séparation a
   * peut-être été payée.
   * @param {Awaited<ReturnType<typeof prepare>>} prepared
   * @param {InstrumentalJob} job
   */
  async function declareEverywhere({ song, plan, songIds }, job) {
    let isDeclared = false;
    for (const [index, id] of songIds.entries()) {
      try {
        const backup = await declareTracks(id, plan);
        job.updatedIds.push(id);
        if (id !== song.id) continue;
        job.backup = backup;
        isDeclared = true;
      } catch (error) {
        logger.warn(
          `Instrumental not declared in ${song.folder}/${plan.txtFiles[index]}: ${error}`,
        );
        if (id !== song.id) job.notUpdated.push(plan.txtFiles[index]);
      }
    }
    if (!isDeclared) {
      throw new SongEditError(
        'INSTRUMENTAL_NOT_DECLARED',
        'The tracks were saved but the song file could not be updated',
        500,
        { file: plan.instrumental },
      );
    }
  }

  /**
   * Déroulé complet (tâche de fond : les erreurs sont reportées dans le job).
   * @param {Awaited<ReturnType<typeof prepare>>} prepared
   * @param {InstrumentalJob} job
   */
  async function run(prepared, job) {
    const { song, folder, source, plan } = prepared;
    try {
      const hash = await mvsep.submit(source);
      logger.info(`MVSEP separation ${hash} started for ${song.folder}/${plan.from}`);
      job.step = 'waiting';
      const files = await mvsep.waitForResult(hash, ({ state, position }) => {
        job.step = state;
        job.position = position;
      });
      job.step = 'downloading';
      job.position = null;
      // Chanson supprimée ou renommée entre-temps : son dossier n'est plus le même.
      if (!catalog.getSong(song.id)) {
        throw new SongEditError('SONG_NOT_FOUND', 'The song moved during the separation', 404);
      }
      await saveTracks(folder, plan, files, job);
      await declareEverywhere(prepared, job);
      logger.info(`Instrumental created: ${song.folder}/${plan.instrumental}`);
      job.state = 'done';
    } catch (error) {
      logger.warn(`Instrumental creation failed for ${song.folder}: ${error}`);
      Object.assign(job, { state: 'error', ...describeError(error) });
    } finally {
      job.finishedAt = Date.now();
      isBusy = false;
    }
  }

  return {
    /** La création est-elle possible (clé MVSEP configurée) ? */
    isAvailable: () => mvsep.isConfigured(),

    /**
     * Lance la création (ou la simule avec `dryRun` : rien n'est envoyé).
     * @param {string} id
     * @param {{ expectedModifiedAt: number, withVocals?: boolean, dryRun?: boolean }} request
     * @returns {Promise<{ plan: InstrumentalPlan, job?: InstrumentalJob }>}
     * @throws {SongEditError | MvsepError}
     */
    async start(id, { expectedModifiedAt, withVocals = false, dryRun = false }) {
      const prepared = await prepare(id, expectedModifiedAt, withVocals);
      const { plan } = prepared;
      if (dryRun) return { plan };
      if (isBusy) {
        throw new SongEditError('SEPARATION_BUSY', 'Another separation is running', 409);
      }
      isBusy = true;
      /** @type {InstrumentalJob} */
      const job = {
        songId: id,
        state: 'running',
        step: 'uploading',
        position: null,
        plan,
        backup: null,
        updatedIds: [],
        notUpdated: [],
        code: null,
        params: null,
        startedAt: Date.now(),
        finishedAt: null,
      };
      jobs.set(id, job);
      run(prepared, job);
      return { plan, job: { ...job } };
    },

    /**
     * Dernière création de cette chanson (en cours ou terminée), ou null.
     * @param {string} id
     * @returns {InstrumentalJob | null}
     */
    getJob(id) {
      const job = jobs.get(id);
      return job ? { ...job } : null;
    },
  };
}

/** @typedef {ReturnType<typeof createInstrumentalCreator>} InstrumentalCreator */
