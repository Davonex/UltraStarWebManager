// @ts-check
/**
 * Accès à l'API du serveur. Tous les appels fetch passent par ici.
 * Le serveur renvoie des codes d'erreur stables (ex. « ROUTE_NOT_FOUND ») que
 * l'interface traduit via la clé `errors.<CODE>`.
 * @module api
 */

/**
 * @typedef {object} SongWarning
 * @property {string} code
 * @property {string} message  Texte anglais (repli si la traduction manque).
 * @property {Record<string, string | number>} [params]
 */

/**
 * Chanson telle que renvoyée par GET /api/songs (même structure que Song côté serveur).
 * @typedef {object} Song
 * @property {string} id
 * @property {string} folder
 * @property {string} txtFile
 * @property {string | null} title
 * @property {string | null} artist
 * @property {number | null} year
 * @property {number | null} decade
 * @property {string[]} genres
 * @property {string[]} languages
 * @property {string[]} editions
 * @property {string[]} creators
 * @property {string[]} tags
 * @property {boolean} isDuet
 * @property {boolean} hasInstrumental  Piste instrumentale (#INSTRUMENTAL) présente.
 * @property {number | null} previewStart  Début de preview (s), null = automatique.
 * @property {'tag' | 'medley' | null} previewSource
 * @property {{ audio: string | null, cover: string | null, background: string | null,
 *   video: string | null, instrumental?: string | null }} files
 * @property {{ container: string, codec: string | null, width: number | null, height: number | null,
 *   modifiedAt: number | null } | null} video  Format et date de la vidéo (null sans vidéo).
 * @property {number} videoGap   #VIDEOGAP en secondes.
 * @property {SongWarning[]} warnings
 * @property {ReplayGain | null} [replayGain]  Tags ReplayGain du fichier audio (MP3).
 * @property {string[]} [playlists]  Noms des playlists qui la contiennent (ajouté par main.js).
 * @property {number} modifiedAt
 * @property {number} [addedAt]  Date d’ajout (création du dossier de la chanson).
 * @property {number} [timesPlayed]  Passages dans UltraStar Deluxe (ajouté par main.js).
 * @property {number} [bestScore]    Meilleur score dans UltraStar Deluxe (ajouté par main.js).
 * @property {{ speed: number, holds: number, jumps: number, irregular: number, range: number }
 *   | null} [difficulty]  Profil de difficulté (null : trop peu de notes).
 * @property {'easy' | 'medium' | 'hard' | null} [difficultyLevel]  Tiers de la bibliothèque
 *   (ajouté par main.js à partir de difficulty).
 */

/** Erreur d'API portant un code traduisible. */
export class ApiError extends Error {
  /**
   * @param {string} code
   * @param {string} message
   * @param {number} status
   * @param {Record<string, string | number>} [params]  Valeurs du message (traduction).
   */
  constructor(code, message, status, params = {}) {
    super(message);
    this.name = 'ApiError';
    this.code = code;
    this.status = status;
    this.params = params;
  }
}

/**
 * En-tête attendu par le serveur sur les appels de l'interface (voir requestGuard.js) :
 * un autre site ne peut pas l'ajouter à ses requêtes.
 */
const CLIENT_HEADERS = Object.freeze({ 'X-USM-Request': '1' });

/**
 * @param {string} path
 * @param {RequestInit} [init]
 * @returns {Promise<any>}
 */
async function requestJson(path, init = {}) {
  let res;
  try {
    res = await fetch(`/api${path}`, {
      ...init,
      credentials: 'same-origin',
      headers: { ...CLIENT_HEADERS, ...init.headers },
    });
  } catch {
    throw new ApiError('NETWORK_ERROR', 'Network error', 0);
  }
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    const { code = 'INTERNAL_ERROR', message = res.statusText, params } = body.error ?? {};
    throw new ApiError(code, message, res.status, params);
  }
  return body;
}

/** @param {string} path */
const getJson = (path) => requestJson(path);

/**
 * @param {string} path
 * @param {unknown} body
 */
const postJson = (path, body) =>
  requestJson(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

/** @typedef {'read' | 'write' | 'admin'} Role */

/**
 * @typedef {object} AuthState
 * @property {Role | null} role
 * @property {boolean} isLocal   Sur le PC du serveur (admin sans clé).
 * @property {boolean} signedIn  Connecté avec une clé.
 * @property {boolean} hasKeys   Des clés sont configurées (connexion possible).
 */

/** @returns {Promise<{ data: AuthState }>} */
export const getMe = () => getJson('/auth/me');

/**
 * @param {string} key
 * @returns {Promise<{ data: { role: Role } }>}
 */
export const login = (key) => postJson('/auth/login', { key });

export const logout = () => postJson('/auth/logout', {});

/** @returns {Promise<{ status: string, version: string | null }>} */
export const getHealth = () => getJson('/health');

/**
 * @typedef {object} NetworkAddresses
 * @property {boolean} isOpen      false : serveur réservé à ce PC.
 * @property {string[]} urls       Adresses à donner aux invités, la plus probable en tête.
 * @property {boolean} publicRead  false : les invités devront saisir la clé de lecture.
 */

/** @returns {Promise<{ data: NetworkAddresses }>} */
export const getNetworkAddresses = () => getJson('/network/addresses');

/**
 * @returns {Promise<{ data: Song[], meta: { count: number, scannedAt: string } }>}
 */
export const getSongs = () => getJson('/songs');

/**
 * Valeurs de facettes illustrées par une image (langues, décennies, éditions).
 * @returns {Promise<{ data: Record<'language' | 'decade' | 'edition' | 'tag', string[]> }>}
 */
export const getFacetImages = () => getJson('/facet-images');

/**
 * @typedef {object} Playlist  Playlist .upl reliée au catalogue.
 * @property {string} name
 * @property {string} file
 * @property {number} modifiedAt  Date du fichier (contrôle avant écriture).
 * @property {string[]} songIds   Chansons trouvées, dans l'ordre de la playlist.
 * @property {{ artist: string, title: string }[]} missing  Lignes sans chanson correspondante.
 * @property {{ artist: string, title: string, songId: string }[]} [misspelled]  Lignes
 *   retrouvées seulement en ignorant accents ou espaces (UltraStar Deluxe ne les trouve pas).
 */

/**
 * @typedef {object} UsdxScore  Score enregistré par UltraStar Deluxe.
 * @property {number} score  Sur 10 000.
 * @property {string} player
 * @property {'easy' | 'medium' | 'hard' | null} difficulty
 * @property {string | null} date  Date ISO.
 */

/**
 * @typedef {object} UsdxSongStats
 * @property {number} timesPlayed
 * @property {UsdxScore[]} scores  Meilleurs scores, du plus haut au plus bas.
 */

/**
 * @typedef {object} UsdxStats  Contenu d'Ultrastar.db relié au catalogue.
 * @property {boolean} available
 * @property {'NOT_CONFIGURED' | 'NOT_FOUND' | 'SQLITE_UNAVAILABLE' | 'UNREADABLE' | null} reason
 * @property {Record<string, UsdxSongStats>} songs  Par id de chanson.
 * @property {{ artist: string, title: string, timesPlayed: number }[]} unmatched
 */

/**
 * @typedef {object} UsdxLogLine  Avertissement ou erreur d'Error.log.
 * @property {string} time
 * @property {'WARN' | 'ERROR' | 'CRITICAL'} level
 * @property {string} message
 * @property {string | null} context
 * @property {string | null} songId  Chanson du catalogue concernée, si retrouvée.
 * @property {{ file: string, artist: string, title: string } | null} [playlistMiss]
 *   Ligne de playlist qu'UltraStar Deluxe n'a pas trouvée.
 */

/**
 * @typedef {object} UsdxLog
 * @property {boolean} available
 * @property {string | null} reason
 * @property {string | null} version
 * @property {string | null} startedAt
 * @property {UsdxLogLine[]} entries
 */

/** Scores et passages d'UltraStar Deluxe (lecture seule). @returns {Promise<{ data: UsdxStats }>} */
export const getUsdxStats = () => getJson('/usdx/stats');

/** Journal de la dernière session d'UltraStar Deluxe. @returns {Promise<{ data: UsdxLog }>} */
export const getUsdxLog = () => getJson('/usdx/log');

/** @returns {Promise<{ data: Playlist[], meta: { configured: boolean } }>} */
export const getPlaylists = () => getJson('/playlists');

/**
 * @typedef {object} PlaylistEditorEntry  Ligne de playlist dans l'éditeur.
 * @property {string} artist
 * @property {string} title
 * @property {'ok' | 'spelling' | 'missing'} status
 * @property {string | null} songId
 * @property {{ artist: string, title: string } | null} expected  Bonne écriture (`spelling`).
 */

/**
 * Éditeur : toutes les lignes d'une playlist avec leur état (niveau écriture).
 * @param {string} file
 * @returns {Promise<{ data: { file: string, name: string, modifiedAt: number,
 *   entries: PlaylistEditorEntry[] } }>}
 */
export const getPlaylistEntries = (file) =>
  getJson(`/playlists/${encodeURIComponent(file)}/entries`);

/**
 * Crée ou met à jour la playlist de toutes les chansons (all.upl). `dryRun` : bilan seulement.
 * @param {{ dryRun?: boolean }} body
 * @returns {Promise<{ data: { file: string, created: boolean, added: number, removed: number,
 *   moved: boolean, renamed: boolean, backup: string | null } }>}
 */
export const syncAllPlaylist = (body) => postJson('/playlists/all', body);

/**
 * Éditeur : réécrit le nom et les lignes (sauvegarde avant). `dryRun` : bilan seulement.
 * @param {string} file
 * @param {{ expectedModifiedAt: number, name: string,
 *   entries: { artist: string, title: string }[], dryRun?: boolean }} body
 * @returns {Promise<{ data: { added: number, removed: number, moved: boolean,
 *   renamed: boolean, backup: string | null } }>}
 */
export const savePlaylistEntries = (file, body) =>
  requestJson(`/playlists/${encodeURIComponent(file)}/entries`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

/**
 * Crée une playlist vide (niveau écriture). 409 PLAYLIST_EXISTS si le fichier existe.
 * @param {string} name  Nom affiché (#Name).
 * @param {string} [file]  Nom du fichier (« .upl » facultatif) ; par défaut le nom affiché.
 * @returns {Promise<{ data: { playlist: Playlist } }>}
 */
export const createPlaylist = (name, file) =>
  postJson('/playlists', file ? { name, file } : { name });

/**
 * Ajoute une chanson à une playlist (niveau écriture).
 * @param {string} file  Nom du fichier .upl.
 * @param {{ songId: string, expectedModifiedAt: number }} body
 * @returns {Promise<{ data: { playlist: Playlist | null, changed: boolean, backup: string | null } }>}
 */
export const addSongToPlaylist = (file, body) =>
  postJson(`/playlists/${encodeURIComponent(file)}/songs`, body);

/**
 * Retire une chanson d'une playlist (niveau écriture).
 * @param {string} file
 * @param {{ songId: string, expectedModifiedAt: number }} body
 * @returns {Promise<{ data: { playlist: Playlist | null, changed: boolean, backup: string | null } }>}
 */
export const removeSongFromPlaylist = (file, body) =>
  requestJson(`/playlists/${encodeURIComponent(file)}/songs`, {
    method: 'DELETE',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

/**
 * URL de l'image d'une valeur de facette.
 * @param {string} facet
 * @param {string} value
 * @returns {string}
 */
export function facetImageUrl(facet, value) {
  return `/api/facet-images/${encodeURIComponent(facet)}/${encodeURIComponent(value)}`;
}

/**
 * Détail complet d'une chanson (relu dans son .txt).
 * @typedef {object} SongDetails
 * @property {Record<string, string>} headers
 * @property {{ notes: number, lineBreaks: number, isDuet: boolean, hasEnd: boolean }} stats
 * @property {string} encoding
 * @property {{ bpm: number | null, gap: number | null, videoGap: number | null,
 *   previewStart: number | null, previewSource: string | null, medleyStart: number | null,
 *   medleyEnd: number | null, start: number | null, end: number | null }} timing
 * @property {{ p1: string | null, p2: string | null }} singers
 * @property {VideoDetails | null} video  null sans vidéo.
 * @property {ReplayGain | null} replayGain  Tags ReplayGain du fichier audio (null si absents).
 * @property {boolean} ffmpeg  ffmpeg disponible (conversions, MP3, ReplayGain).
 * @property {Record<'AUDIO' | 'VIDEO' | 'COVER' | 'BACKGROUND', string[]>} fileChoices
 *   Fichiers du dossier proposés pour chaque en-tête de fichier.
 * @property {boolean} canCreateInstrumental  Clé MVSEP configurée sur le serveur.
 * @property {string | null} [folderPath]  Chemin absolu du dossier sur le PC serveur (niveau
 *   écriture seulement).
 */

/**
 * @typedef {object} ReplayGain
 * @property {number | null} trackGain  dB
 * @property {number | null} trackPeak  1 = 0 dBFS
 * @property {number | null} albumGain
 * @property {number | null} albumPeak
 * @property {'id3' | 'ape'} source
 */

/**
 * @typedef {object} VideoDetails
 * @property {string} container   « mp4 », « avi »…
 * @property {string | null} codec  « h264 », « hevc », « mpeg4 »…
 * @property {number | null} width
 * @property {number | null} height
 * @property {number | null} duration
 * @property {number | null} frameRate
 * @property {boolean} recommended  Format MP4 H.264.
 * @property {boolean} oversized    Plus grande que 1080p.
 * @property {boolean} isAudio  Sert aussi de fichier audio (#MP3) : jamais convertie.
 * @property {boolean} canConvert   ffmpeg disponible et vidéo à convertir.
 * @property {boolean} canExtractAudio  ffmpeg disponible et vidéo qui sert aussi de musique.
 */

/**
 * @typedef {object} VideoJob  Conversion vidéo en cours ou terminée.
 * @property {string} songId
 * @property {'running' | 'done' | 'error'} state
 * @property {number | null} progress  0 à 1, null si inconnu.
 * @property {string} from
 * @property {string} to
 * @property {boolean} replaces
 * @property {string | null} code
 * @property {string | null} backup
 */

/**
 * @param {string} id
 * @returns {Promise<{ data: { song: Song, details: SongDetails } }>}
 */
export const getSongDetails = (id) => getJson(`/songs/${encodeURIComponent(id)}`);

/**
 * Paroles avec le moment de chaque syllabe (secondes depuis le début de l'audio).
 * @typedef {object} Lyrics
 * @property {number | null} bpm
 * @property {number} gap  #GAP (ms)
 * @property {boolean} relative
 * @property {boolean} tempoChanges  Changements de tempo (ligne « B ») : temps approximatifs.
 * @property {{ player: 0 | 1 | 2, start: number, end: number, syllables: { start: number,
 *   end: number, text: string, type: 'normal' | 'golden' | 'freestyle' | 'rap' | 'goldenRap'
 *   }[] }[]} lines  Phrases dans l'ordre du chant (player : 0 solo, 1 / 2 duo).
 */

/**
 * @param {string} id
 * @returns {Promise<{ data: Lyrics }>}
 */
export const getSongLyrics = (id) => getJson(`/songs/${encodeURIComponent(id)}/lyrics`);

/**
 * @typedef {object} HeaderChange
 * @property {string} header
 * @property {string | null} before
 * @property {string | null} after
 */

/**
 * Modifie des en-têtes d'une chanson (niveau écriture). Avec `dryRun`, rien n'est écrit :
 * le serveur renvoie seulement les changements qu'il ferait.
 *
 * @param {string} id
 * Artiste ou titre modifié : `related` (autres .txt du dossier) et `playlists` (.upl mises
 * à jour) indiquent ce qui a suivi.
 *
 * @param {{ values: Record<string, string | null>, expectedModifiedAt: number, dryRun?: boolean }} body
 * @returns {Promise<{ data: { changes: HeaderChange[], song: Song, backup: string | null,
 *   related?: { updated: { txtFile: string, backup: string | null }[], failed: { txtFile: string, code: string }[] },
 *   playlists?: { updated: { file: string, backup: string }[], failed: { file: string, code: string }[] } } }>}
 */
export const updateSongHeaders = (id, body) =>
  requestJson(`/songs/${encodeURIComponent(id)}/headers`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

/**
 * Convertit le fichier d'une chanson en UTF-8 sans BOM (niveau écriture).
 * @param {string} id
 * @param {{ expectedModifiedAt: number }} body
 * @returns {Promise<{ data: { changed: boolean, from: string, song: Song, backup: string | null } }>}
 */
export const convertSongToUtf8 = (id, body) =>
  postJson(`/songs/${encodeURIComponent(id)}/convert-utf8`, body);

/**
 * Répare les caractères mal encodés d'une chanson (« Ã© » → « é »), niveau écriture.
 * `dryRun: true` : liste seulement les lignes qui seraient modifiées.
 * @param {string} id
 * @param {{ expectedModifiedAt: number, dryRun?: boolean }} body
 * @returns {Promise<{ data: { changes: { line: number, before: string, after: string }[],
 *   song: Song, backup: string | null } }>}
 */
export const repairSongText = (id, body) =>
  postJson(`/songs/${encodeURIComponent(id)}/repair-text`, body);

/**
 * Passage d'une chanson au format 1.1.0 (niveau écriture), enregistrée en UTF-8 sans BOM.
 * `dryRun: true` : liste seulement les lignes d'en-tête qui seraient modifiées.
 * @param {string} id
 * @param {{ expectedModifiedAt: number, dryRun?: boolean }} body
 * @returns {Promise<{ data: { changes: { before: string | null, after: string | null }[],
 *   from: string, song: Song, backup: string | null } }>}
 */
export const migrateSongFormat = (id, body) =>
  postJson(`/songs/${encodeURIComponent(id)}/migrate-format`, body);

/**
 * @typedef {object} BulkCandidate  Fichier concerné par une correction en masse (simulation).
 * @property {string} id
 * @property {string} artist
 * @property {string} title
 * @property {string} file        Chemin relatif « dossier/fichier.txt ».
 * @property {string} from        Encodage actuel.
 * @property {number} modifiedAt  Date de modification vue lors de la simulation.
 */

/**
 * @typedef {object} BulkResult
 * @property {string} id
 * @property {'converted' | 'unchanged' | 'error'} status
 * @property {string} [code]             Code d'erreur (ex. SONG_CHANGED).
 * @property {string | null} [backup]
 */

/**
 * Conversion en masse en UTF-8 sans BOM (niveau écriture).
 * - `{ dryRun: true }` : simulation, renvoie les fichiers concernés ;
 * - `{ items }` : convertit ces fichiers (au plus 200 par appel).
 *
 * @param {{ dryRun: true } | { items: { id: string, expectedModifiedAt: number }[] }} body
 * @returns {Promise<{ data: { items?: BulkCandidate[], results?: BulkResult[] } }>}
 */
export const bulkConvertToUtf8 = (body) => postJson('/bulk/convert-utf8', body);

/**
 * @typedef {object} FormatCandidate  Fichier à passer en 1.1.0 (simulation).
 * @property {string} id
 * @property {string | null} artist
 * @property {string | null} title
 * @property {string} file        Chemin relatif « dossier/fichier.txt ».
 * @property {string | null} version  #VERSION actuel (null = ancien format).
 * @property {string} from        Encodage actuel.
 * @property {{ before: string | null, after: string | null }[]} changes  Lignes d'en-tête modifiées.
 * @property {string} [blocked]   Code d'erreur : fichier non convertible (mode relatif…).
 * @property {number} modifiedAt
 */

/**
 * Passage au format 1.1.0 en masse (niveau écriture) : simulation avec `dryRun`, sinon
 * application sur les éléments donnés.
 * @param {{ dryRun: true } | { items: { id: string, expectedModifiedAt: number }[] }} body
 * @returns {Promise<{ data: { items?: FormatCandidate[], results?: BulkResult[] } }>}
 */
export const bulkMigrateFormat = (body) => postJson('/bulk/migrate-format', body);

/**
 * @typedef {object} MergeCandidate  `.txt` instru à fusionner dans sa version normale.
 * @property {string} id                 Chanson du `.txt` instru (effacé).
 * @property {string | null} targetId    Chanson du `.txt` normal (reçoit #INSTRUMENTAL).
 * @property {string} folder
 * @property {string} instruFile
 * @property {string | null} targetFile
 * @property {string | null} audio       Piste instrumentale.
 * @property {boolean} addsHeader        Faux : #INSTRUMENTAL déjà présent, effacement seul.
 * @property {{ beat: number, normal: string, instru: string }[]} lyricDiffs
 * @property {{ header: string, normal: string | null, instru: string | null }[]} headerDiffs
 * @property {string} [blocked]          Code : fusion impossible (notes différentes…).
 * @property {number} modifiedAt
 * @property {number | null} targetModifiedAt
 */

/**
 * @typedef {object} MergeResult
 * @property {string} id
 * @property {'merged' | 'error'} status
 * @property {string} [code]
 * @property {Record<string, unknown>} [params]  Variables du message d'erreur.
 * @property {string[]} [backups]
 */

/**
 * Fusion des `.txt` instrumentaux (niveau admin) : simulation avec `dryRun`, sinon
 * application sur les paires données.
 * @param {{ dryRun: true } | { items: { id: string, expectedModifiedAt: number,
 *   targetId: string, targetExpectedModifiedAt: number }[] }} body
 * @returns {Promise<{ data: { items?: MergeCandidate[], results?: MergeResult[] } }>}
 */
export const bulkMergeInstrumental = (body) => postJson('/bulk/merge-instrumental', body);

/**
 * Chanson à renommer selon les normes (simulation du renommage en masse).
 * @typedef {object} RenameCandidate
 * @property {string} id
 * @property {string | null} artist
 * @property {string | null} title
 * @property {string} songFolder  Dossier actuel, relatif à la bibliothèque.
 * @property {{ from: string, to: string, error: string | null } | null} [folder]
 * @property {{ from: string, to: string, error: string | null }[]} [files]  Fichiers renommés.
 * @property {number} [txtChanges]  Lignes d'en-tête mises à jour (#MP3, #COVER…).
 * @property {{ listing: string, txts: Record<string, number> }} [expected]
 * @property {string} [blocked]  Code d'erreur : renommage impossible en masse.
 */

/**
 * Renommage en masse selon les normes (niveau écriture) : simulation avec `dryRun`, sinon
 * application (au plus 50 chansons par requête). Chaque renommage est annulable
 * (undoRename avec son `journal`).
 * @param {{ dryRun: true } | { items: { id: string, expected: { listing: string,
 *   txts: Record<string, number> } }[] }} body
 * @returns {Promise<{ data: { items?: RenameCandidate[], results?: (BulkResult & {
 *   songId?: string | null, journal?: string | null, renamed?: number })[] } }>}
 */
export const bulkRename = (body) => postJson('/bulk/rename', body);

/**
 * @typedef {object} PlaylistSuggestion  Chanson proposée pour une ligne de playlist cassée.
 * @property {string} id
 * @property {string} artist
 * @property {string} title
 * @property {number} score        0–100.
 * @property {number} modifiedAt   Date du .txt (pour « Corriger la chanson »).
 * @property {boolean} canFixSong  La chanson peut prendre l'écriture de la playlist.
 */

/**
 * @typedef {object} BrokenPlaylist  Playlist avec des lignes sans chanson correspondante.
 * @property {string} file
 * @property {string} name
 * @property {number} modifiedAt
 * @property {{ artist: string, title: string, fromLog?: boolean, spelling?: boolean,
 *   duplicate?: boolean, repeated?: number, separator?: boolean, line?: string,
 *   suggestions: PlaylistSuggestion[] }[]} missing
 *   `fromLog` : signalée aussi par le journal d'UltraStar Deluxe ; `spelling` : chanson
 *   connue, écriture différente (accents, espaces) ; `duplicate` : la bonne écriture est déjà
 *   dans la playlist ; `repeated` (> 0) : ligne présente autant de fois dans la playlist ;
 *   `separator` : ligne « Artiste - Titre » (texte exact dans `line`) à réécrire au format
 *   « Artiste : Titre ».
 */

/**
 * @typedef {object} UsdxPlaylistCopy  Playlist dont la copie lue par UltraStar Deluxe
 *   (ULTRASTAR_DIR/playlists) n'est pas celle du dossier des playlists.
 * @property {string} file
 * @property {string} name
 * @property {'outdated' | 'newerInUsdx' | 'missingInUsdx' | 'onlyInUsdx'} status
 */

/**
 * @typedef {object} UsdxRejectedLine  Ligne qu'UltraStar Deluxe n'a pas chargée (journal) alors
 *   que la chanson existe : c'est la chanson qui pose problème.
 * @property {string} file
 * @property {string} name
 * @property {string} artist
 * @property {string} title
 * @property {string} songId
 */

/**
 * Réparation des playlists (niveau écriture) : simulation avec `dryRun`, sinon application.
 * Chaque changement remplace la ligne par le nom actuel de la chanson `songId`, ou la retire
 * (`songId: null`).
 * @param {{ dryRun: true } | { items: { file: string, expectedModifiedAt: number,
 *   changes: { artist: string, title: string, songId: string | null,
 *     keepFirst?: boolean, line?: string }[] }[] }} body  `keepFirst` : ne retirer que les
 *   répétitions ; `line` : ligne mal formée désignée par son texte exact.
 * @returns {Promise<{ data: { configured?: boolean, items?: BrokenPlaylist[],
 *   usdxRejected?: UsdxRejectedLine[],
 *   usdxStale?: Omit<UsdxRejectedLine, 'songId'>[],
 *   usdxCopies?: { configured: boolean, items: UsdxPlaylistCopy[] },
 *   logStartedAt?: string | null,
 *   results?: { file: string, status: string, code?: string, replaced?: number,
 *   removed?: number, backup?: string | null }[] } }>}
 */
export const bulkRepairPlaylists = (body) => postJson('/bulk/playlists', body);

/**
 * Conversion de la vidéo en MP4 H.264 (niveau écriture). Simulation avec `dryRun` ;
 * sinon la conversion est lancée en tâche de fond (suivre avec getVideoJob).
 * @param {string} id
 * @param {{ expectedModifiedAt: number, dryRun?: boolean }} body
 * @returns {Promise<{ data: { plan: { from: string, to: string, replaces: boolean, keepOriginal: boolean }, job: VideoJob | null } }>}
 */
export const convertSongVideo = (id, body) =>
  postJson(`/songs/${encodeURIComponent(id)}/convert-video`, body);

/**
 * Crée le MP3 d'une chanson dont la vidéo sert aussi de musique, et met à jour #AUDIO / #MP3
 * (niveau écriture). Avec `dryRun`, rien n'est écrit.
 * @param {string} id
 * @param {{ expectedModifiedAt: number, dryRun?: boolean }} body
 * @returns {Promise<{ data: { plan: { from: string, to: string, reuse: boolean }, song: Song, headers: string[], backup: string | null } }>}
 */
export const extractSongAudio = (id, body) =>
  postJson(`/songs/${encodeURIComponent(id)}/extract-audio`, body);

/**
 * @typedef {object} AudioConversionPlan  Conversion de la musique en MP3.
 * @property {string} from
 * @property {string} to
 * @property {boolean} replaces      Même nom (faux MP3 en WAV) : .txt inchangé.
 * @property {boolean} keepOriginal  Original sauvegardé (préférences).
 * @property {string[]} txtFiles     .txt du dossier mis à jour.
 */

/**
 * Convertit la musique d'une chanson en MP3 (niveau écriture) ; `dryRun` : plan seulement.
 * @param {string} id
 * @param {{ expectedModifiedAt: number, dryRun?: boolean }} body
 * @returns {Promise<{ data: { plan: AudioConversionPlan, song: Song, backup: string | null, headers: string[] } }>}
 */
export const convertSongAudio = (id, body) =>
  postJson(`/songs/${encodeURIComponent(id)}/convert-audio`, body);

/**
 * ReplayGain d'une chanson (niveau écriture) : mesure avec ffmpeg (`{ dryRun: true }`, rien
 * n'est écrit), puis écriture des valeurs dans le tag ID3 du MP3.
 * @param {string} id
 * @param {{ dryRun: true } | { trackGain: number, trackPeak: number, expectedAudioModifiedAt: number }} body
 * @returns {Promise<{ data: any }>}
 */
export const songReplayGain = (id, body) =>
  postJson(`/songs/${encodeURIComponent(id)}/replaygain`, body);

/**
 * @typedef {object} InstrumentalPlan  Création de la piste instrumentale avec MVSEP.
 * @property {string} from             Fichier audio envoyé.
 * @property {string} instrumental     Piste instrumentale créée.
 * @property {string | null} vocals    Voix seule créée (si demandée).
 * @property {string[]} txtFiles       .txt du dossier mis à jour.
 * @property {number | null} duration  Durée de l'audio (s).
 *
 * @typedef {object} InstrumentalJob
 * @property {string} songId
 * @property {string} currentId         Identifiant actuel (change si la chanson est renommée).
 * @property {'running' | 'done' | 'error'} state
 * @property {'uploading' | 'waiting' | 'processing' | 'downloading' | 'saving'} step
 * @property {number | null} position   Rang dans la file d'attente de MVSEP.
 * @property {InstrumentalPlan} plan
 * @property {string | null} backup
 * @property {string[]} updatedIds      Chansons modifiées.
 * @property {string[]} notUpdated      .txt qui n'ont pas pu être modifiés.
 * @property {number} startedAt
 * @property {string | null} code       Code d'erreur (état « error »).
 * @property {Record<string, any> | null} params
 */

/**
 * Crée la piste instrumentale avec MVSEP (niveau écriture) ; `dryRun` : plan seulement, rien
 * n'est envoyé.
 * @param {string} id
 * @param {{ expectedModifiedAt: number, withVocals?: boolean, dryRun?: boolean }} body
 * @returns {Promise<{ data: { plan: InstrumentalPlan, job?: InstrumentalJob } }>}
 */
export const createInstrumental = (id, body) =>
  postJson(`/songs/${encodeURIComponent(id)}/create-instrumental`, body);

/**
 * État de la dernière création d'instrumental d'une chanson (niveau écriture).
 * @param {string} id
 * @returns {Promise<{ data: { job: InstrumentalJob | null } }>}
 */
export const getInstrumentalJob = (id) =>
  getJson(`/songs/${encodeURIComponent(id)}/create-instrumental`);

/**
 * État de la dernière conversion vidéo d'une chanson (niveau écriture).
 * @param {string} id
 * @returns {Promise<{ data: { job: VideoJob | null } }>}
 */
export const getVideoJob = (id) => getJson(`/songs/${encodeURIComponent(id)}/convert-video`);

/**
 * @typedef {object} VideoCandidate  Vidéo à convertir (simulation en masse).
 * @property {string} id
 * @property {string | null} artist
 * @property {string | null} title
 * @property {string} file
 * @property {string} container
 * @property {string | null} codec
 * @property {number | null} width
 * @property {number | null} height
 * @property {number | null} size  Octets.
 * @property {boolean} isAudio  Sert aussi de fichier audio (#MP3) : jamais convertie.
 * @property {boolean} oversized  Plus grande que 1080p.
 * @property {number} modifiedAt
 */

/**
 * @typedef {object} VideoBatch  Lot de traitements ffmpeg (vidéos, ou création des MP3).
 * @property {'video' | 'audio'} kind
 * @property {'running' | 'done' | 'stopped'} state
 * @property {boolean} stopRequested
 * @property {{ id: string, artist: string | null, title: string | null,
 *   status: 'pending' | 'running' | 'converted' | 'error' | 'skipped',
 *   progress: number | null, code: string | null }[]} items
 */

/**
 * Conversion vidéo en masse (niveau écriture) : simulation avec `{ dryRun: true }`,
 * sinon lancement d'un lot (au plus 200) traité en tâche de fond.
 * @param {{ dryRun: true } | { items: { id: string, expectedModifiedAt: number }[] }} body
 * @returns {Promise<{ data: { available?: boolean, backup?: boolean, items?: VideoCandidate[], batch?: VideoBatch } }>}
 */
export const bulkConvertVideos = (body) => postJson('/bulk/convert-video', body);

/** @returns {Promise<{ data: { batch: VideoBatch | null } }>} Lot en cours ou dernier lot. */
export const getVideoBatch = () => getJson('/bulk/convert-video');

/** @returns {Promise<{ data: { batch: VideoBatch | null } }>} Arrêt après la vidéo en cours. */
export const stopVideoBatch = () => postJson('/bulk/convert-video/stop', {});

/**
 * @typedef {object} AudioCandidate  Chanson dont la vidéo sert aussi de musique (#MP3 = #VIDEO).
 * @property {string} id
 * @property {string | null} artist
 * @property {string | null} title
 * @property {string} file    « dossier/vidéo ».
 * @property {string} target  MP3 qui sera créé.
 * @property {boolean} reuse  Le MP3 existe déjà : seul le .txt change.
 * @property {number} modifiedAt
 */

/**
 * Création des MP3 en masse (niveau écriture) : simulation avec `{ dryRun: true }`,
 * sinon lancement d'un lot (au plus 200) traité en tâche de fond.
 * @param {{ dryRun: true } | { items: { id: string, expectedModifiedAt: number }[] }} body
 * @returns {Promise<{ data: { available?: boolean, items?: AudioCandidate[], batch?: VideoBatch } }>}
 */
export const bulkExtractAudio = (body) => postJson('/bulk/extract-audio', body);

/** @returns {Promise<{ data: { batch: VideoBatch | null } }>} Lot en cours ou dernier lot. */
export const getAudioBatch = () => getJson('/bulk/extract-audio');

/** @returns {Promise<{ data: { batch: VideoBatch | null } }>} Arrêt après la chanson en cours. */
export const stopAudioBatch = () => postJson('/bulk/extract-audio/stop', {});

/**
 * @typedef {object} Mp3Candidate  Musique à convertir en MP3 (un fichier par ligne).
 * @property {string} id
 * @property {string | null} artist
 * @property {string | null} title
 * @property {string} file        « dossier/fichier audio ».
 * @property {string} format      Format actuel (« M4A », « WAV »…).
 * @property {string} target      MP3 produit.
 * @property {number | null} size
 * @property {number} sharedBy    Nombre de .txt qui l'utilisent (duo…).
 * @property {number} modifiedAt
 */

/**
 * @typedef {object} Mp3Batch  Lot de conversions en MP3.
 * @property {'running' | 'done' | 'stopped'} state
 * @property {boolean} stopRequested
 * @property {{ id: string, artist: string | null, title: string | null,
 *   status: 'pending' | 'running' | 'converted' | 'error' | 'skipped', code: string | null }[]} items
 */

/**
 * Conversion en MP3 en masse (niveau écriture) : simulation avec `dryRun`, sinon lot lancé en
 * tâche de fond.
 * @param {{ dryRun: true } | { items: { id: string, expectedModifiedAt: number }[] }} body
 * @returns {Promise<{ data: { available?: boolean, backup?: boolean, items?: Mp3Candidate[],
 *   batch?: Mp3Batch } }>}
 */
export const bulkConvertMp3 = (body) => postJson('/bulk/convert-mp3', body);

/** @returns {Promise<{ data: { batch: Mp3Batch | null } }>} Lot en cours ou dernier lot. */
export const getMp3Batch = () => getJson('/bulk/convert-mp3');

/** @returns {Promise<{ data: { batch: Mp3Batch | null } }>} Arrêt après la chanson en cours. */
export const stopMp3Batch = () => postJson('/bulk/convert-mp3/stop', {});

/**
 * @typedef {object} ReplayGainCandidate  MP3 sans ReplayGain (un par fichier).
 * @property {string} id
 * @property {string | null} artist
 * @property {string | null} title
 * @property {string} file
 * @property {number | null} size  Octets.
 * @property {number} audioModifiedAt
 * @property {number} sharedBy  Autres .txt qui utilisent ce MP3 (duo…).
 */

/**
 * @typedef {object} ReplayGainBatch
 * @property {'running' | 'done' | 'stopped'} state
 * @property {boolean} stopRequested
 * @property {{ id: string, artist: string | null, title: string | null,
 *   status: 'pending' | 'running' | 'converted' | 'error' | 'skipped',
 *   trackGain: number | null, code: string | null }[]} items
 */

/**
 * ReplayGain en masse (niveau écriture) : simulation avec `{ dryRun: true }`, sinon
 * lancement d'un lot (au plus 200) traité en tâche de fond.
 * @param {{ dryRun: true } | { items: { id: string, expectedAudioModifiedAt: number }[] }} body
 * @returns {Promise<{ data: { available?: boolean, backup?: boolean, items?: ReplayGainCandidate[], batch?: ReplayGainBatch } }>}
 */
export const bulkReplayGain = (body) => postJson('/bulk/replaygain', body);

/** @returns {Promise<{ data: { batch: ReplayGainBatch | null } }>} Lot en cours ou dernier lot. */
export const getReplayGainBatch = () => getJson('/bulk/replaygain');

/** @returns {Promise<{ data: { batch: ReplayGainBatch | null } }>} Arrêt après le fichier en cours. */
export const stopReplayGainBatch = () => postJson('/bulk/replaygain/stop', {});

/**
 * @typedef {object} MbCandidate  Enregistrement trouvé sur MusicBrainz.
 * @property {string} id
 * @property {string} title
 * @property {string} artist
 * @property {number | null} year
 * @property {string | null} album
 * @property {number} [score]  Pertinence (MusicBrainz seulement).
 * @property {string | null} [artistId]
 * @property {string | null} [releaseGroupId]
 */

/**
 * @typedef {object} MbSuggestion  Valeurs proposées par MusicBrainz.
 * @property {string | null} artist  Écriture exacte de MusicBrainz.
 * @property {string | null} title   Avec la marque de duo de la chanson, s'il y en a une.
 * @property {number | null} year
 * @property {{ code: string, name: string }[]} languages
 * @property {string[]} genres
 * @property {{ url: string, width: number | null, height: number | null } | null} [cover]
 *   Pochette proposée (Discogs : image du disque ; MusicBrainz : Cover Art Archive).
 */

/**
 * Recherche MusicBrainz de la chanson (artiste + titre), niveau écriture.
 * @param {string} id
 * @returns {Promise<{ data: { candidates: MbCandidate[] } }>}
 */
export const searchMusicBrainz = (id) => getJson(`/songs/${encodeURIComponent(id)}/musicbrainz`);

/**
 * Valeurs proposées pour l'enregistrement choisi.
 * @param {string} id
 * @param {MbCandidate} candidate
 * @returns {Promise<{ data: { suggestion: MbSuggestion } }>}
 */
export function getMusicBrainzSuggestion(id, candidate) {
  const params = new URLSearchParams();
  if (candidate.artistId) params.set('artistId', candidate.artistId);
  if (candidate.releaseGroupId) params.set('releaseGroupId', candidate.releaseGroupId);
  const query = params.size > 0 ? `?${params}` : '';
  return getJson(
    `/songs/${encodeURIComponent(id)}/musicbrainz/${encodeURIComponent(candidate.id)}${query}`,
  );
}

/**
 * Recherche Discogs de la chanson (disques contenant le titre), niveau écriture.
 * Même forme de résultat que MusicBrainz (sans pertinence). 503 DISCOGS_NOT_CONFIGURED
 * sans DISCOGS_TOKEN dans le .env.
 * @param {string} id
 * @returns {Promise<{ data: { candidates: MbCandidate[] } }>}
 */
export const searchDiscogs = (id) => getJson(`/songs/${encodeURIComponent(id)}/discogs`);

/**
 * Valeurs proposées pour le disque Discogs choisi (« master:123 » ou « release:456 »).
 * @param {string} id
 * @param {MbCandidate} candidate
 * @returns {Promise<{ data: { suggestion: MbSuggestion } }>}
 */
export const getDiscogsSuggestion = (id, candidate) =>
  getJson(`/songs/${encodeURIComponent(id)}/discogs/${encodeURIComponent(candidate.id)}`);

/**
 * @typedef {'folder' | 'txt' | 'duet' | 'audio' | 'video' | 'cover' | 'background' | 'vocals' | 'instrumental'} NamingKind
 * @typedef {'videoConversion' | 'audioConversion' | 'replayGain'} BackupKind
 * @typedef {{ naming: Record<NamingKind, { enabled: boolean, pattern: string }>,
 *   backups: Record<BackupKind, boolean>, warnings: Record<string, boolean> }} Settings
 *   `warnings` : type d'avertissement → détecté (true) ou ignoré.
 *   `backups` : sauvegarde de l'original avant une conversion vidéo / l'écriture du ReplayGain.
 */

/** @returns {Promise<{ data: Settings, meta: { defaults: Settings } }>} Préférences. */
export const getSettings = () => getJson('/settings');

/**
 * Enregistre les préférences (niveau admin) ; la bibliothèque est relue.
 * @param {Settings} settings
 * @returns {Promise<{ data: Settings }>}
 */
export const saveSettings = (settings) =>
  requestJson('/settings', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(settings),
  });

/**
 * @typedef {'EMPTY' | 'FORBIDDEN_CHARACTER' | 'TRAILING_DOT_OR_SPACE' | 'RESERVED_NAME'
 *   | 'TOO_LONG' | 'EXTENSION_CHANGED' | 'DUPLICATE' | 'EXISTS'} RenameError
 *
 * @typedef {object} RenameEntry Dossier ou fichier du plan de renommage.
 * @property {NamingKind | 'folder' | 'other'} kind
 * @property {string} from
 * @property {string} proposed
 * @property {string} to
 * @property {'unchanged' | 'rename'} action
 * @property {RenameError | null} error
 * @property {string[]} usedBy
 *
 * @typedef {object} RenamePlan
 * @property {string} songFolder
 * @property {string | null} artist
 * @property {string | null} title
 * @property {RenameEntry | null} folder
 * @property {RenameEntry[]} files
 * @property {{ txtFile: string, newTxtFile: string,
 *   changes: { header: string, before: string | null, after: string | null }[] }[]} txts
 * @property {{ txtFile: string, character: string, encoding: string }[]} unencodable
 * @property {number} renameCount
 * @property {number} errorCount
 * @property {{ listing: string, txts: Record<string, number> }} expected
 *
 * @typedef {{ folder?: string, files?: Record<string, string> }} RenameOverrides
 */

/**
 * Simulation du renommage du dossier d'une chanson (niveau écriture).
 * @param {string} id
 * @param {RenameOverrides} [overrides]  Noms saisis.
 * @returns {Promise<{ data: RenamePlan }>}
 */
export const previewRename = (id, overrides = {}) =>
  postJson(`/songs/${encodeURIComponent(id)}/rename`, { dryRun: true, overrides });

/**
 * Applique le renommage simulé.
 * @param {string} id
 * @param {RenameOverrides} overrides
 * @param {RenamePlan['expected']} expected  État vu lors de la simulation.
 * @returns {Promise<{ data: { songId: string | null, journal: string | null, renamed: number,
 *   backups: string[] } }>}
 */
export const applyRename = (id, overrides, expected) =>
  postJson(`/songs/${encodeURIComponent(id)}/rename`, { overrides, expected });

/**
 * Annule un renommage.
 * @param {string} journal
 * @returns {Promise<{ data: { songIds: string[] } }>}
 */
export const undoRename = (journal) => postJson(`/renames/${encodeURIComponent(journal)}/undo`, {});

/**
 * @typedef {object} DeletePlan  Simulation d'une suppression.
 * @property {string} folder
 * @property {string} txtFile
 * @property {{ name: string, size: number }[]} files
 * @property {{ txtFile: string, artist: string | null, title: string | null }[]} otherSongs
 * @property {'LIBRARY_ROOT' | 'NESTED_SONGS' | null} folderBlocked
 * @property {string} expected
 */

/**
 * Simulation de la suppression d'une chanson (niveau admin) : rien n'est supprimé.
 * @param {string} id
 * @returns {Promise<{ data: DeletePlan }>}
 */
export const previewSongDelete = (id) =>
  postJson(`/songs/${encodeURIComponent(id)}/delete`, { dryRun: true });

/**
 * Supprime le .txt seul (« song ») ou tout le dossier (« folder »), avec sauvegarde.
 * @param {string} id
 * @param {'song' | 'folder'} scope
 * @param {string} expected  État vu lors de la simulation.
 * @returns {Promise<{ data: { backup: string } }>}
 */
export const deleteSong = (id, scope, expected) =>
  postJson(`/songs/${encodeURIComponent(id)}/delete`, { scope, expected });

/** @typedef {'txt' | 'playlists' | 'audio' | 'video' | 'image' | 'deleted'} BackupKind */
/** @typedef {{ count: number, size: number }} BackupTally */

/**
 * @typedef {object} BackupReport  Évaluation du dossier de sauvegardes.
 * @property {string | null} blocked  Dossier que les sauvegardes recouvrent : nettoyage refusé.
 * @property {boolean} isLibraryMissing
 * @property {number} count
 * @property {number} size
 * @property {number | null} oldest
 * @property {number | null} newest
 * @property {({ kind: BackupKind } & BackupTally)[]} kinds
 * @property {BackupTally} lastCopies
 * @property {BackupTally} unknown  Fichiers étrangers à l'outil (jamais effacés).
 */

/**
 * @typedef {object} BackupItem  Sauvegarde que la règle effacerait.
 * @property {string} path
 * @property {BackupKind} kind
 * @property {string} original  Fichier ou dossier d'origine, relatif à la bibliothèque.
 * @property {number} date
 * @property {number} size
 * @property {number} files     Nombre de fichiers (dossier d'une chanson supprimée).
 * @property {boolean} isLastCopy
 * @property {boolean} isUsedByUndo
 * @property {string} expected
 */

/** @typedef {{ recent: BackupTally, versions: BackupTally, lastCopies: BackupTally }} BackupsKept */

/**
 * @typedef {object} BackupCleanResult
 * @property {string} path
 * @property {'deleted' | 'skipped' | 'error'} status
 * @property {string} [code]
 * @property {number} freed
 */

/**
 * Évaluation des sauvegardes (niveau admin).
 * @returns {Promise<{ data: BackupReport }>}
 */
export const getBackupReport = () => getJson('/backups');

/**
 * Simulation du nettoyage (niveau admin) : rien n'est effacé.
 * @param {{ minAgeDays: number, keepVersions: number, kinds: BackupKind[],
 *   includeLastCopies: boolean }} rules
 * @returns {Promise<{ data: { items: BackupItem[], kept: BackupsKept } }>}
 */
export const previewBackupCleanup = (rules) => postJson('/backups/clean', { dryRun: true, rules });

/**
 * Efface définitivement des sauvegardes vues dans la simulation (niveau admin).
 * @param {BackupItem[]} items
 * @returns {Promise<{ data: { results: BackupCleanResult[] } }>}
 */
export const cleanBackups = (items) =>
  postJson('/backups/clean', {
    items: items.map(({ path, expected, isLastCopy }) => ({ path, expected, isLastCopy })),
  });

/**
 * Relit tous les fichiers .txt de la bibliothèque (niveau écriture).
 * @returns {Promise<{ data: { count: number, durationMs: number, skipped: number, errors: number } }>}
 */
export const rescanCatalog = () => postJson('/catalog/rescan', {});

/**
 * URL du fichier vidéo d'une chanson.
 * @param {Song} song
 * @returns {string}
 */
export function videoUrl(song) {
  // Date de la vidéo elle-même : après une conversion sous le même nom, l'URL change.
  const version = song.video?.modifiedAt ?? song.modifiedAt;
  return `/api/songs/${encodeURIComponent(song.id)}/video?v=${Math.trunc(version)}`;
}

/**
 * URL de l'image de fond (#BACKGROUND) d'une chanson, ou null si elle n'en a pas.
 * @param {Song} song
 * @returns {string | null}
 */
export function backgroundUrl(song) {
  if (!song.files.background) return null;
  return `/api/songs/${encodeURIComponent(song.id)}/background?v=${Math.trunc(song.modifiedAt)}`;
}

/**
 * URL du fichier audio d'une chanson.
 * @param {Song} song
 * @returns {string}
 */
export function audioUrl(song) {
  return `/api/songs/${encodeURIComponent(song.id)}/audio?v=${Math.trunc(song.modifiedAt)}`;
}

/**
 * URL de la piste instrumentale d'une chanson (#INSTRUMENTAL).
 * @param {Song} song
 * @returns {string}
 */
export function instrumentalUrl(song) {
  return `/api/songs/${encodeURIComponent(song.id)}/instrumental?v=${Math.trunc(song.modifiedAt)}`;
}

/**
 * Aperçu d'une pochette proposée, relayé par le serveur (CSP : images du site seulement).
 * @param {string} url  Adresse Discogs ou Cover Art Archive.
 * @returns {string}
 */
export const coverPreviewUrl = (url) => `/api/cover-preview?url=${encodeURIComponent(url)}`;

/**
 * Enregistre la pochette choisie (nom selon la norme, ancienne image du même nom sauvegardée)
 * et met à jour #COVER. Niveau écriture.
 * @param {string} id
 * @param {{ url: string, expectedModifiedAt: number }} body
 * @returns {Promise<{ data: { song: Song, file: string, coverBackup: string | null,
 *   backup: string | null } }>}
 */
export async function setSongCover(id, body) {
  const result = await postJson(`/songs/${encodeURIComponent(id)}/cover`, body);
  // Image remplacée sous le même nom : le .txt n'a pas changé, l'adresse de la pochette non
  // plus. Ce numéro la change pour que le navigateur ne montre pas l'ancienne (cache 7 jours).
  try {
    globalThis.localStorage?.setItem(`${COVER_VERSION_KEY}${id}`, String(Date.now()));
  } catch {
    // stockage indisponible : l'ancienne image peut rester affichée jusqu'à expiration
  }
  return result;
}

/** Préfixe des numéros de version de pochette (remplacée sous le même nom). */
const COVER_VERSION_KEY = 'usm.coverVersion.';

/**
 * URL de la pochette d'une chanson, ou null si elle n'en a pas.
 * La date de modification dans l'URL force le rechargement si le fichier change.
 * @param {Song} song
 * @returns {string | null}
 */
export function coverUrl(song) {
  if (!song.files.cover) return null;
  let replaced = '';
  try {
    replaced = globalThis.localStorage?.getItem(`${COVER_VERSION_KEY}${song.id}`) ?? '';
  } catch {
    // stockage indisponible
  }
  const version = `${Math.trunc(song.modifiedAt)}${replaced ? `-${replaced}` : ''}`;
  return `/api/songs/${encodeURIComponent(song.id)}/cover?v=${version}`;
}
