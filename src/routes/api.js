// @ts-check
/**
 * Routes de l'API. Règle : une route ne fait qu'associer une URL à un contrôleur,
 * précédé du niveau d'accès exigé (`requireRole`).
 *
 * Niveaux : read (consulter, écouter) < write (modifier) < admin (supprimer).
 *
 * @module routes/api
 */
import { Router } from 'express';
import { createAudioController } from '../controllers/audioController.js';
import { createAuthController } from '../controllers/authController.js';
import { createBackupsController } from '../controllers/backupsController.js';
import { createBulkController } from '../controllers/bulkController.js';
import { createCoverController } from '../controllers/coverController.js';
import { createDiscogsController } from '../controllers/discogsController.js';
import { createFacetImagesController } from '../controllers/facetImagesController.js';
import { getHealth } from '../controllers/healthController.js';
import { createInstrumentalController } from '../controllers/instrumentalController.js';
import { createMusicBrainzController } from '../controllers/musicBrainzController.js';
import { createNetworkController } from '../controllers/networkController.js';
import { createPlaylistsController } from '../controllers/playlistsController.js';
import { createRenameController } from '../controllers/renameController.js';
import { createReplayGainController } from '../controllers/replayGainController.js';
import { createSettingsController } from '../controllers/settingsController.js';
import { createSongDeleteController } from '../controllers/songDeleteController.js';
import { createSongsController } from '../controllers/songsController.js';
import { createUsdxController } from '../controllers/usdxController.js';
import { createVideoController } from '../controllers/videoController.js';
import { requireRole } from '../middlewares/auth.js';

/**
 * @param {object} deps
 * @param {import('../services/catalogService.js').Catalog} deps.catalog
 * @param {import('../services/facetImageService.js').FacetImages} deps.facetImages
 * @param {import('../services/authService.js').Auth} deps.auth
 * @param {import('../services/songEditService.js').SongEditor} deps.editor
 * @param {import('../services/videoConvertService.js').VideoConverter} deps.videos
 * @param {import('../services/playlistService.js').Playlists} deps.playlists
 * @param {import('../services/musicBrainzService.js').MusicBrainz} deps.musicBrainz
 * @param {import('../services/discogsService.js').Discogs} deps.discogs
 * @param {import('../services/coverService.js').Covers} deps.covers
 * @param {import('../services/replayGainService.js').ReplayGainTool} deps.replayGain
 * @param {import('../services/settingsService.js').SettingsStore} deps.settings
 * @param {import('../services/renameService.js').Renamer} deps.renamer
 * @param {import('../services/songDeleteService.js').SongDeleter} deps.deleter
 * @param {import('../services/backupCleanService.js').BackupCleaner} deps.backups
 * @param {ReturnType<typeof import('../services/instrumentalMergeService.js').createInstrumentalMerger>} deps.instrumentals
 * @param {import('../services/instrumentalCreateService.js').InstrumentalCreator} deps.instrumentalCreator
 * @param {import('../services/audioConvertService.js').AudioConverter} deps.audio
 * @param {import('../services/usdxService.js').Usdx} deps.usdx
 * @param {import('../services/networkService.js').Network} deps.network
 * @returns {import('express').Router}
 */
export function createApiRouter({
  catalog,
  facetImages,
  auth,
  editor,
  videos,
  playlists,
  musicBrainz,
  discogs,
  covers,
  replayGain,
  settings,
  renamer,
  deleter,
  backups,
  instrumentals,
  instrumentalCreator,
  audio,
  usdx,
  network,
}) {
  const router = Router();
  const songs = createSongsController(catalog, editor, videos, {
    facetImages,
    canCreateInstrumental: instrumentalCreator.isAvailable,
  });
  const video = createVideoController(catalog, videos);
  const bulk = createBulkController(catalog, editor, videos, replayGain, playlists, usdx, audio);
  const images = createFacetImagesController(facetImages);
  const playlistsCtl = createPlaylistsController(catalog, playlists);
  const mb = createMusicBrainzController(catalog, musicBrainz);
  const dg = createDiscogsController(catalog, discogs);
  const coverCtl = createCoverController(covers);
  const gain = createReplayGainController(catalog, replayGain);
  const preferences = createSettingsController(catalog, settings);
  const renames = createRenameController(catalog, renamer);
  const deletion = createSongDeleteController(catalog, deleter);
  const backupsCtl = createBackupsController(backups);
  const audioCtl = createAudioController(catalog, audio);
  const usdxCtl = createUsdxController(usdx);
  const instrumentalCtl = createInstrumentalController(catalog, instrumentals, instrumentalCreator);
  const session = createAuthController(auth);
  const networkCtl = createNetworkController(network);
  const read = requireRole('read');

  // Publiques : santé et connexion
  router.get('/health', getHealth);
  router.get('/auth/me', session.me);
  router.post('/auth/login', session.login);
  router.post('/auth/logout', session.logout);

  // Lecture
  router.get('/songs', read, songs.listSongs);
  router.get('/songs/:id', read, songs.getSong);
  router.get('/songs/:id/cover', read, songs.getCover);
  router.get('/songs/:id/background', read, songs.getBackground);
  router.get('/songs/:id/audio', read, songs.getAudio);
  router.get('/songs/:id/instrumental', read, songs.getInstrumental);
  router.get('/songs/:id/video', read, songs.getVideo);
  router.get('/songs/:id/lyrics', read, songs.getLyrics);
  router.get('/facet-images', read, images.listImages);
  router.get('/usdx/stats', read, usdxCtl.getStats);
  router.get('/usdx/log', read, usdxCtl.getLog);
  router.get('/facet-images/:facet/:value', read, images.getImage);
  router.get('/playlists', read, playlistsCtl.listPlaylists);
  router.get('/settings', read, preferences.get);
  // Adresses réseau pour le QR code d'invitation
  router.get('/network/addresses', read, networkCtl.getAddresses);

  // Écriture
  const write = requireRole('write');
  router.post('/catalog/rescan', write, songs.rescan);
  router.patch('/songs/:id/headers', write, songs.editHeaders);
  router.post('/songs/:id/convert-utf8', write, songs.convertToUtf8);
  router.post('/songs/:id/repair-text', write, songs.repairText);
  router.post('/songs/:id/migrate-format', write, songs.migrateFormat);
  router.post('/songs/:id/convert-video', write, video.convert);
  // Playlists : ajout / retrait d'une chanson (sauvegarde datée, écriture atomique)
  router.post('/playlists/:file/songs', write, playlistsCtl.addSong);
  router.delete('/playlists/:file/songs', write, playlistsCtl.removeSong);
  // Playlist de toutes les chansons (all.upl) : création / mise à jour à la demande
  // Nouvelle playlist vide
  router.post('/playlists', write, playlistsCtl.createPlaylist);
  router.post('/playlists/all', write, playlistsCtl.syncAll);
  // Éditeur de playlist : toutes les lignes, puis réécriture complète
  router.get('/playlists/:file/entries', write, playlistsCtl.getEntries);
  router.put('/playlists/:file/entries', write, playlistsCtl.saveEntries);
  router.get('/songs/:id/convert-video', write, video.getJob);
  router.post('/songs/:id/extract-audio', write, video.extractAudio);
  router.post('/songs/:id/convert-audio', write, audioCtl.convert);
  // Piste instrumentale créée par MVSEP (service en ligne) : simulation, lancement, suivi
  router.post('/songs/:id/create-instrumental', write, instrumentalCtl.create);
  router.get('/songs/:id/create-instrumental', write, instrumentalCtl.getJob);
  router.post('/songs/:id/replaygain', write, gain.replayGain);
  router.post('/songs/:id/rename', write, renames.rename);
  router.post('/renames/:journal/undo', write, renames.undo);
  // Renommage en masse selon les normes (simulation, puis application ; annulation par journal)
  router.post('/bulk/rename', write, renames.bulkRename);
  // MusicBrainz (YEAR, GENRE, LANGUAGE) : recherche, puis valeurs proposées ; écriture par PATCH /headers
  router.get('/songs/:id/musicbrainz', write, mb.search);
  router.get('/songs/:id/musicbrainz/:recordingId', write, mb.suggest);
  router.get('/songs/:id/discogs', write, dg.search);
  router.get('/songs/:id/discogs/:resultId', write, dg.suggest);
  // Pochette proposée par Discogs / MusicBrainz : aperçu relayé, puis enregistrement
  router.get('/cover-preview', write, coverCtl.preview);
  router.post('/songs/:id/cover', write, coverCtl.setCover);

  // Corrections en masse (écriture) : simulation puis application
  router.post('/bulk/convert-utf8', write, bulk.convertToUtf8);
  router.post('/bulk/migrate-format', write, bulk.migrateFormat);
  router.post('/bulk/playlists', write, bulk.repairPlaylists);
  router.post('/bulk/convert-video', write, bulk.convertVideos);
  router.get('/bulk/convert-video', write, bulk.getVideoBatch);
  router.post('/bulk/convert-video/stop', write, bulk.stopVideoBatch);
  router.post('/bulk/extract-audio', write, bulk.extractAudio);
  router.get('/bulk/extract-audio', write, bulk.getAudioBatch);
  router.post('/bulk/extract-audio/stop', write, bulk.stopAudioBatch);
  router.post('/bulk/convert-mp3', write, bulk.convertMp3);
  router.get('/bulk/convert-mp3', write, bulk.getMp3Batch);
  router.post('/bulk/convert-mp3/stop', write, bulk.stopMp3Batch);
  router.post('/bulk/replaygain', write, bulk.replayGain);
  router.get('/bulk/replaygain', write, bulk.getReplayGainBatch);
  router.post('/bulk/replaygain/stop', write, bulk.stopReplayGainBatch);

  // Administration : préférences communes à tous (modèles de nommage…)
  router.put('/settings', requireRole('admin'), preferences.update);
  // Suppression d'une chanson ou de son dossier (déplacés dans les sauvegardes)
  router.post('/songs/:id/delete', requireRole('admin'), deletion.remove);
  // Sauvegardes : évaluation, puis nettoyage (simulation, puis effacement définitif)
  router.get('/backups', requireRole('admin'), backupsCtl.getReport);
  router.post('/backups/clean', requireRole('admin'), backupsCtl.clean);
  // Fusion des .txt instrumentaux : un .txt est effacé (après sauvegarde)
  router.post('/bulk/merge-instrumental', requireRole('admin'), instrumentalCtl.merge);

  return router;
}
