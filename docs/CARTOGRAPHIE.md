# Cartographie du code

> Fichier **généré** par `npm run map` : ne pas le modifier à la main.

Mode d'emploi : chercher dans ce fichier (nom de fonction, mot-clé français) plutôt que le
lire en entier, puis lire seulement les lignes voulues du module.
`:42` = numéro de ligne ; **gras** = exporté ; retrait = fonction ou méthode interne.
Une route `bulk.x` ou `songs.x` désigne la méthode `x` du contrôleur correspondant.

## Routes de l’API (src/routes/api.js)

| Verbe | URL | Accès | Contrôleur | Ligne |
| --- | --- | --- | --- | --- |
| GET | `/api/health` | public | `getHealth` | 80 |
| GET | `/api/auth/me` | public | `session.me` | 81 |
| POST | `/api/auth/login` | public | `session.login` | 82 |
| POST | `/api/auth/logout` | public | `session.logout` | 83 |
| GET | `/api/songs` | read | `songs.listSongs` | 86 |
| GET | `/api/songs/:id` | read | `songs.getSong` | 87 |
| GET | `/api/songs/:id/cover` | read | `songs.getCover` | 88 |
| GET | `/api/songs/:id/audio` | read | `songs.getAudio` | 89 |
| GET | `/api/songs/:id/video` | read | `songs.getVideo` | 90 |
| GET | `/api/facet-images` | read | `images.listImages` | 91 |
| GET | `/api/usdx/stats` | read | `usdxCtl.getStats` | 92 |
| GET | `/api/usdx/log` | read | `usdxCtl.getLog` | 93 |
| GET | `/api/facet-images/:facet/:value` | read | `images.getImage` | 94 |
| GET | `/api/playlists` | read | `playlistsCtl.listPlaylists` | 95 |
| GET | `/api/settings` | read | `preferences.get` | 96 |
| POST | `/api/catalog/rescan` | write | `songs.rescan` | 100 |
| PATCH | `/api/songs/:id/headers` | write | `songs.editHeaders` | 101 |
| POST | `/api/songs/:id/convert-utf8` | write | `songs.convertToUtf8` | 102 |
| POST | `/api/songs/:id/repair-text` | write | `songs.repairText` | 103 |
| POST | `/api/songs/:id/migrate-format` | write | `songs.migrateFormat` | 104 |
| POST | `/api/songs/:id/convert-video` | write | `video.convert` | 105 |
| POST | `/api/playlists/:file/songs` | write | `playlistsCtl.addSong` | 107 |
| DELETE | `/api/playlists/:file/songs` | write | `playlistsCtl.removeSong` | 108 |
| POST | `/api/playlists/all` | write | `playlistsCtl.syncAll` | 110 |
| GET | `/api/playlists/:file/entries` | write | `playlistsCtl.getEntries` | 112 |
| PUT | `/api/playlists/:file/entries` | write | `playlistsCtl.saveEntries` | 113 |
| GET | `/api/songs/:id/convert-video` | write | `video.getJob` | 114 |
| POST | `/api/songs/:id/extract-audio` | write | `video.extractAudio` | 115 |
| POST | `/api/songs/:id/convert-audio` | write | `audioCtl.convert` | 116 |
| POST | `/api/songs/:id/replaygain` | write | `gain.replayGain` | 117 |
| POST | `/api/songs/:id/rename` | write | `renames.rename` | 118 |
| POST | `/api/renames/:journal/undo` | write | `renames.undo` | 119 |
| POST | `/api/bulk/rename` | write | `renames.bulkRename` | 121 |
| GET | `/api/songs/:id/musicbrainz` | write | `mb.search` | 123 |
| GET | `/api/songs/:id/musicbrainz/:recordingId` | write | `mb.suggest` | 124 |
| GET | `/api/songs/:id/discogs` | write | `dg.search` | 125 |
| GET | `/api/songs/:id/discogs/:resultId` | write | `dg.suggest` | 126 |
| GET | `/api/cover-preview` | write | `coverCtl.preview` | 128 |
| POST | `/api/songs/:id/cover` | write | `coverCtl.setCover` | 129 |
| POST | `/api/bulk/convert-utf8` | write | `bulk.convertToUtf8` | 132 |
| POST | `/api/bulk/migrate-format` | write | `bulk.migrateFormat` | 133 |
| POST | `/api/bulk/playlists` | write | `bulk.repairPlaylists` | 134 |
| POST | `/api/bulk/convert-video` | write | `bulk.convertVideos` | 135 |
| GET | `/api/bulk/convert-video` | write | `bulk.getVideoBatch` | 136 |
| POST | `/api/bulk/convert-video/stop` | write | `bulk.stopVideoBatch` | 137 |
| POST | `/api/bulk/extract-audio` | write | `bulk.extractAudio` | 138 |
| GET | `/api/bulk/extract-audio` | write | `bulk.getAudioBatch` | 139 |
| POST | `/api/bulk/extract-audio/stop` | write | `bulk.stopAudioBatch` | 140 |
| POST | `/api/bulk/convert-mp3` | write | `bulk.convertMp3` | 141 |
| GET | `/api/bulk/convert-mp3` | write | `bulk.getMp3Batch` | 142 |
| POST | `/api/bulk/convert-mp3/stop` | write | `bulk.stopMp3Batch` | 143 |
| POST | `/api/bulk/replaygain` | write | `bulk.replayGain` | 144 |
| GET | `/api/bulk/replaygain` | write | `bulk.getReplayGainBatch` | 145 |
| POST | `/api/bulk/replaygain/stop` | write | `bulk.stopReplayGainBatch` | 146 |
| PUT | `/api/settings` | admin | `preferences.update` | 149 |

## src

### [src/app.js](../src/app.js)

Construction de l'application Express (sans démarrer le serveur, pour pouvoir la tester).

- **createApp()** :56
- errorHandler() :169 — Gestionnaire d'erreurs central : journalise, puis répond sans détail technique.

### [src/config/index.js](../src/config/index.js)

Configuration de l'application, lue depuis les variables d'environnement (fichier .env chargé par `node --env…

- PROJECT_ROOT :16 — Racine du projet (pour les chemins par défaut).
- **APP_VERSION** :19 — Version de l'application (package.json), affichée et envoyée à MusicBrainz.
- **MIN_KEY_LENGTH** :24 — Longueur minimale d'une clé d'accès.
- LOOPBACK_HOSTS :26 — Noms d'hôte qui désignent ce PC uniquement.
- **isLoopbackHost()** :54
- usdxSongDir() :64 — Premier dossier de chansons déclaré dans le config.ini d'UltraStar Deluxe (null s'il est absent ou illisible).
- **loadConfig()** :79
  - inUltrastar() :114

### [src/controllers/audioController.js](../src/controllers/audioController.js)

Conversion de la musique d'une chanson en MP3 (niveau écriture).

- **createAudioController()** :12
    - convert() :23 — POST /api/songs/:id/convert-audio — convertit la musique en MP3.

### [src/controllers/authController.js](../src/controllers/authController.js)

Connexion / déconnexion par clé d'accès.

- MAX_KEY_LENGTH :9 — Longueur maximale acceptée pour une clé (évite de hacher des corps énormes).
- **createAuthController()** :14
  - signIn() :22 — Vérifie une clé et pose le cookie de session.
    - me() :56 — GET /api/auth/me — rôle courant.
    - login() :72 — POST /api/auth/login — `{ key }` → cookie de session.
    - logout() :86 — POST /api/auth/logout — supprime le cookie de session.
    - loginLink() :97 — GET /login?key=… — lien de connexion à ouvrir une fois (ex.

### [src/controllers/bulkController.js](../src/controllers/bulkController.js)

Corrections en masse.

- **MAX_BULK_ITEMS** :14 — Nombre maximal d'éléments traités par requête (l'interface envoie des lots).
- isValidItems() :20
- **createBulkController()** :46
  - ensureReady() :51 — Répond 503 si le catalogue n'est pas prêt.
    - convertVideos() :71 — POST /api/bulk/convert-video — conversion des vidéos en MP4 H.264, par lot.
    - getVideoBatch() :103 — GET /api/bulk/convert-video — état du lot en cours ou du dernier lot : `{ data: { batch } }`.
    - stopVideoBatch() :112 — POST /api/bulk/convert-video/stop — arrête le lot après la vidéo en cours.
    - extractAudio() :127 — POST /api/bulk/extract-audio — création du MP3 des vidéos qui servent aussi de musique (#MP3 = #VIDEO), par l…
    - getAudioBatch() :160 — GET /api/bulk/extract-audio — état du lot de création des MP3 : `{ data: { batch } }`.
    - stopAudioBatch() :169 — POST /api/bulk/extract-audio/stop — arrête le lot après la chanson en cours.
    - replayGain() :183 — POST /api/bulk/replaygain — calcul et écriture du ReplayGain des MP3 qui n'en ont pas.
    - getReplayGainBatch() :226 — GET /api/bulk/replaygain — lot en cours ou dernier lot : `{ data: { batch } }`.
    - stopReplayGainBatch() :235 — POST /api/bulk/replaygain/stop — arrête le lot après le fichier en cours.
    - convertToUtf8() :249 — POST /api/bulk/convert-utf8 — convertit des fichiers en UTF-8 sans BOM.
    - convertMp3() :314 — POST /api/bulk/convert-mp3 — conversion en MP3 des musiques signalées « pas en MP3 ».
    - getMp3Batch() :347 — GET /api/bulk/convert-mp3 — état du lot : `{ data: { batch } }`.
    - stopMp3Batch() :356 — POST /api/bulk/convert-mp3/stop — arrête le lot après la chanson en cours.
    - repairPlaylists() :381 — POST /api/bulk/playlists — lignes de playlist sans chanson correspondante.
      - validChange() :412
    - migrateFormat() :475 — POST /api/bulk/migrate-format — passage au format 1.1.0 des chansons signalées « format antérieur à 1.1 » (av…

### [src/controllers/coverController.js](../src/controllers/coverController.js)

Pochettes proposées par Discogs ou MusicBrainz : aperçu et enregistrement (niveau écriture).

- MIME :8
- **createCoverController()** :13
  - sendError() :18
    - preview() :31 — GET /api/cover-preview?url=… — image relayée par le serveur (Discogs ou Cover Art Archive seulement), pour l'…
    - setCover() :54 — POST /api/songs/:id/cover — enregistre la pochette choisie et met à jour #COVER.

### [src/controllers/discogsController.js](../src/controllers/discogsController.js)

Recherche d'informations sur Discogs pour une chanson (niveau écriture : sert à corriger #ARTIST, #TITLE, #YE…

- SONG_NOT_FOUND :12
- **createDiscogsController()** :18
  - sendError() :23
    - search() :37 — GET /api/songs/:id/discogs — disques contenant la chanson.
    - suggest() :63 — GET /api/songs/:id/discogs/:resultId — valeurs proposées pour le disque choisi (« master:123 » ou « release:4…

### [src/controllers/facetImagesController.js](../src/controllers/facetImagesController.js)

Images des catégories (tuiles des filtres).

- IMAGE_MAX_AGE :8
- NOT_FOUND :9
- **createFacetImagesController()** :17
    - listImages() :27 — GET /api/facet-images — valeurs illustrées par facette.
    - getImage() :38 — GET /api/facet-images/:facet/:value — image d'une valeur (ex.

### [src/controllers/healthController.js](../src/controllers/healthController.js)

- **getHealth()** :10 — GET /api/health — vérifie que le serveur répond.

### [src/controllers/musicBrainzController.js](../src/controllers/musicBrainzController.js)

Recherche d'informations sur MusicBrainz pour une chanson (niveau écriture : sert à corriger #ARTIST, #TITLE,…

- SONG_NOT_FOUND :12
- **createMusicBrainzController()** :18
  - sendError() :23
    - search() :36 — GET /api/songs/:id/musicbrainz — enregistrements correspondant à l'artiste et au titre.
    - suggest() :63 — GET /api/songs/:id/musicbrainz/:recordingId?artistId=…&releaseGroupId=… — valeurs proposées (année, langues, …
      - optionalId() :71

### [src/controllers/playlistsController.js](../src/controllers/playlistsController.js)

Contrôleur des playlists (.upl).

- CATALOG_LOADING :7
- CATALOG_UNAVAILABLE :11
- MAX_ENTRIES :20 — Nombre maximal de lignes d'une playlist enregistrée par l'éditeur.
- **createPlaylistsController()** :26
  - changeSong() :32
    - listPlaylists() :71 — GET /api/playlists — playlists reliées aux chansons du catalogue.
    - syncAll() :107 — POST /api/playlists/all — crée ou met à jour la playlist de toutes les chansons (all.upl).
    - getEntries() :134 — GET /api/playlists/:file/entries — éditeur : toutes les lignes avec leur état (`ok`, `spelling`, `missing`).
    - saveEntries() :155 — PUT /api/playlists/:file/entries — éditeur : réécrit le nom et les lignes.

### [src/controllers/renameController.js](../src/controllers/renameController.js)

Renommage d'un dossier de chanson selon les normes de nommage (simulation, application, annulation).

- INVALID_REQUEST :9
- NOT_READY :10
- MAX_FILES :12 — Bornes des données reçues.
- MAX_NAME_LENGTH :13
- MAX_BULK_RENAMES :15 — Renommage en masse : chansons par requête d'application.
- NAMING_WARNING :17 — Avertissements de nommage : les chansons qui les portent sont proposées en masse.
- isObject() :24 — Valeur de type objet simple (pas un tableau).
- parseOverrides() :31 — Noms saisis : `{ folder?: string, files?: { [nom actuel]: nouveau nom } }`.
- parseExpected() :53 — État vu lors de la simulation : `{ listing: string, txts: { [nom]: date } }`.
- sendError() :66
- **createRenameController()** :81
  - planBulk() :86 — Simulation du renommage en masse : un plan par dossier dont une chanson porte un avertissement de nommage.
    - rename() :141 — POST /api/songs/:id/rename - `{ dryRun: true, overrides? }` → `{ data: plan }` (rien n'est écrit) ; - `{ over…
    - bulkRename() :185 — POST /api/bulk/rename — renommage en masse selon les normes (mêmes étapes et mêmes protections que le renomma…
    - undo() :240 — POST /api/renames/:journal/undo — annule un renommage : `{ data: { songIds } }`.

### [src/controllers/replayGainController.js](../src/controllers/replayGainController.js)

Calcul du ReplayGain d'une chanson (niveau écriture).

- **createReplayGainController()** :12
    - replayGain() :24 — POST /api/songs/:id/replaygain - `{ dryRun: true }` : mesure avec ffmpeg, rien n'est écrit → `{ data: { track…

### [src/controllers/settingsController.js](../src/controllers/settingsController.js)

Préférences de l'application (modèles de nommage…).

- **createSettingsController()** :13
    - get() :21 — GET /api/settings — préférences en cours, et valeurs par défaut : `{ data: Settings, meta: { defaults: Settin…
    - update() :31 — PUT /api/settings — enregistre les préférences (niveau admin), puis relit la bibliothèque pour mettre les ave…

### [src/controllers/songsController.js](../src/controllers/songsController.js)

Contrôleur des chansons.

- COVER_MAX_AGE :8 — Durée de cache navigateur (l'URL contient la date de modification du .txt).
- AUDIO_MAX_AGE :9
- VIDEO_MAX_AGE :10
- UNAVAILABLE_ERRORS :13 — Codes d'erreur renvoyés selon l'état du catalogue.
- SONG_NOT_FOUND :20
- COVER_NOT_FOUND :21
- AUDIO_NOT_FOUND :22
- VIDEO_NOT_FOUND :23
- **SLOW_DETAILS_MS** :28 — Au-delà (ms), l'ouverture d'une fiche est signalée dans le journal avec ses étapes.
- **createSongsController()** :38
  - ensureReady() :49 — Répond 503 si le catalogue n'est pas prêt.
  - sendSongFile() :67 — Envoie un fichier de la chanson (pochette, audio…) depuis son dossier.
    - listSongs() :103 — GET /api/songs — liste complète des chansons (le filtrage se fait côté navigateur).
    - getSong() :125 — GET /api/songs/:id — détail complet d'une chanson (relit son .txt).
    - editHeaders() :174 — PATCH /api/songs/:id/headers — modifie des en-têtes (EDITION, TAGS, CREATOR).
    - convertToUtf8() :217 — POST /api/songs/:id/convert-utf8 — convertit le fichier en UTF-8 sans BOM.
    - repairText() :253 — POST /api/songs/:id/repair-text — répare les caractères mal encodés (« Ã© » → « é »).
    - migrateFormat() :290 — POST /api/songs/:id/migrate-format — passage au format 1.1.0 (UTF-8 sans BOM).
    - rescan() :319 — POST /api/catalog/rescan — relit tous les fichiers .txt de SONG_DIR.
    - getCover() :343 — GET /api/songs/:id/cover — image de pochette d'une chanson.
    - getAudio() :359 — GET /api/songs/:id/audio — fichier audio complet.
    - getVideo() :375 — GET /api/songs/:id/video — fichier vidéo (lu sans le son par l'interface), requêtes partielles (Range) gérées…

### [src/controllers/usdxController.js](../src/controllers/usdxController.js)

Données d'UltraStar Deluxe : scores (Ultrastar.db) et journal (Error.log), en lecture seule.

- **createUsdxController()** :10
    - getStats() :19 — GET /api/usdx/stats — passages et meilleurs scores par chanson.
    - getLog() :30 — GET /api/usdx/log — avertissements et erreurs de la dernière session d'UltraStar Deluxe.

### [src/controllers/videoController.js](../src/controllers/videoController.js)

Conversion vidéo à la demande (niveau écriture).

- **createVideoController()** :12
    - convert() :23 — POST /api/songs/:id/convert-video — lance la conversion en MP4 H.264.
    - extractAudio() :66 — POST /api/songs/:id/extract-audio — crée le MP3 d'une chanson dont la vidéo sert aussi de musique, et met à j…
    - getJob() :109 — GET /api/songs/:id/convert-video — état de la dernière conversion : `{ data: { job } }` (job null si aucune).

### [src/middlewares/auth.js](../src/middlewares/auth.js)

Identification de l'utilisateur et contrôle des droits par route.

- **SESSION_COOKIE** :16 — Nom du cookie de session.
- LOOPBACK_ADDRESSES :17
- **readCookie()** :27 — Lit un cookie de l'en-tête Cookie (sans dépendance).
- **isLocalRequest()** :45
- **createIdentify()** :56
- **requireRole()** :76 — Exige au moins le rôle indiqué : 401 sans connexion, 403 si le niveau est insuffisant.

### [src/middlewares/requestGuard.js](../src/middlewares/requestGuard.js)

Contrôles des requêtes entrantes : - en-tête Host autorisé (empêche le « DNS rebinding » : un site malveillan…

- **CLIENT_HEADER** :15 — En-tête obligatoire sur les requêtes d'écriture (un formulaire ou un autre site ne peut pas l'envoyer).
- SAFE_METHODS :16
- ALLOWED_FETCH_SITES :18 — Valeurs de Sec-Fetch-Site acceptées sur l'API : notre page, ou une URL tapée à la main.
- reject() :26
- **hostnameOf()** :35 — Nom d'hôte d'un en-tête Host (« [::1]:3000 » → « ::1 », « PC.local:3000 » → « pc.local »).
- **allowedHostnames()** :50 — Noms d'hôte acceptés : ce PC, ceux de ALLOWED_HOSTS et, si le serveur est ouvert au réseau, le nom et les adr…
- **createHostGuard()** :69 — Refuse les requêtes dont l'en-tête Host n'est pas reconnu.
- **apiGuard()** :88 — Réserve l'API à l'interface de l'application : - refuse les requêtes envoyées depuis un autre site (Sec-Fetch…

### [src/middlewares/securityHeaders.js](../src/middlewares/securityHeaders.js)

En-têtes de sécurité ajoutés à toutes les réponses.

- **CONTENT_SECURITY_POLICY** :12 — Politique de contenu : seuls les fichiers de ce serveur peuvent être chargés et exécutés (pas de script en li…
- HEADERS :26
- **securityHeaders()** :41

### [src/parsers/coverImage.js](../src/parsers/coverImage.js)

Pochettes téléchargées sur Discogs ou le Cover Art Archive (MusicBrainz) — FONCTIONS PURES.

- **MAX_COVER_BYTES** :14 — Taille maximale d'une pochette téléchargée.
- ALLOWED_HOSTS :17 — Sites autorisés : nom exact, ou sous-domaine de archive.org (stockage du Cover Art Archive).
- **isAllowedCoverUrl()** :29 — L'adresse est-elle une image de Discogs ou du Cover Art Archive ?
- **imageTypeOf()** :47 — Format d'une image d'après ses premiers octets.
- **discogsCover()** :67 — Pochette d'un disque Discogs (champ `images`) : l'image principale, sinon la première.
- **coverArtArchiveCover()** :81 — Pochette d'un album dans le Cover Art Archive (/release-group/:id) : l'image de face, en 1200 px si elle exis…

### [src/parsers/discogs.js](../src/parsers/discogs.js)

Réponses de l'API Discogs (https://www.discogs.com/developers), format JSON.

- **DISCOGS_ID_PATTERN** :23 — Identifiant d'un résultat : « master:123 » ou « release:456 ».
- MAX_GENRES :25 — Nombre maximal de genres + styles proposés.
- **buildDiscogsSearches()** :43 — Recherches à essayer, de la plus précise à la plus large (paramètres de /database/search).
- **cleanArtistName()** :68 — Nom d'artiste sans le numéro d'homonyme de Discogs : « Sloane (2) » → « Sloane ».
- **artistCredit()** :78 — Artistes crédités d'un disque, avec leurs liaisons : « Peter & Sloane ».
- yearOf() :93
- readSearchResult() :102 — Disque d'un résultat de recherche, avant tri : « Artiste - Disque » coupé au premier « - ».
- discIsTheSong() :124 — La chanson est-elle LE titre du disque (single « Cocaine », face A / face B « Wonderful Tonight / Cocaine ») …
- **parseDiscogsSearch()** :143 — Résultats de /database/search, triés du plus utile au moins utile.
  - rank() :151 — Clé de tri : plus petit = mieux classé.
- **buildDiscogsSuggestion()** :193 — Valeurs proposées à partir d'un master ou d'une édition (/masters/:id, /releases/:id).

### [src/parsers/formatMigration.js](../src/parsers/formatMigration.js)

Passage d'un fichier chanson au format UltraStar 1.1.0 — FONCTIONS PURES.

- **TARGET_VERSION** :22 — Version cible.
- RENAMED :25 — En-têtes dépréciés renommés : ancien → nouveau.
- **isOutdatedVersion()** :37 — La version déclarée est-elle antérieure à 1.1 ? (absente = ancien format)
- headerOf() :62
- **planFormatMigration()** :76 — Prépare le passage en 1.1.0 (rien n'est écrit).
    - replace() :121

### [src/parsers/mediaFiles.js](../src/parsers/mediaFiles.js)

Fichiers qu'un en-tête peut désigner (#AUDIO / #MP3, #VIDEO, #COVER, #BACKGROUND), d'après leur extension.

- **MEDIA_EXTENSIONS** :10 — Extensions acceptées par type de fichier (en minuscules, avec le point).
- **FILE_HEADER_KINDS** :29 — Type de fichier attendu par chaque en-tête modifiable.
- **fitsFileHeader()** :41 — Le fichier convient-il à cet en-tête (d'après son extension) ?
- **filesForHeader()** :52 — Fichiers d'un dossier qui conviennent à un en-tête, triés (fichiers cachés exclus).

### [src/parsers/mojibake.js](../src/parsers/mojibake.js)

Texte « mal encodé » (mojibake) : du UTF-8 relu comme du Windows-1252, puis réenregistré.

- CONTINUATION :21 — Caractères qui proviennent d'un octet 0x80–0xBF lu en Windows-1252 : les caractères propres à Windows-1252 (€…
- SEQUENCE :28 — Séquence suspecte : octet de tête 2, 3 ou 4 octets (Â–ß, à–ï, ð–ô en Windows-1252) suivi du bon nombre d'octe…
- MAX_PASSES :34 — Nombre maximal de passes (texte encodé deux ou trois fois de suite).
- isPlausible() :41 — Caractère plausible dans une chanson : Latin-1 et Latin étendu (é, œ, ß…), ponctuation générale (’ “ ” … – —)…
- decodeSequence() :51 — Réinterprète une séquence suspecte ; null si ce n'est pas du mojibake.
- repairOnce() :65 — Une passe de réparation.
- END_LINE :77 — Ligne de fin « E » : UltraStar ignore tout ce qui suit (parfois des données binaires).
- splitAtEnd() :83 — Sépare la partie utile du fichier (jusqu'à la ligne « E » exclue) de la suite.
- **repairMojibake()** :95 — Répare un texte mal encodé, jusqu'à la ligne de fin « E ».
- **countMojibake()** :112 — Nombre de caractères mal encodés (0 si le texte est correct).
- **planMojibakeRepair()** :128 — Répare le texte et liste les lignes modifiées (pour l'aperçu avant application).

### [src/parsers/mp4Video.js](../src/parsers/mp4Video.js)

Lecture minimale de l'en-tête d'un fichier MP4 (ISO BMFF) : codec et résolution de la piste vidéo.

- CODEC_NAMES :13 — Codecs (type de l'entrée stsd) → nom court affiché.
- **MP4_EXTENSIONS** :24 — Extensions de fichier du format MP4.
- **readBoxHeader()** :48 — Lit l'en-tête de boîte qui commence à `offset` (null si les octets manquent).
- children() :70 — Boîtes enfants contenues entre `from` et `to`.
- find() :90
- **parseMoov()** :112 — Codec et résolution de la première piste vidéo, à partir du contenu complet de la boîte `moov` (en-tête compr…
- **MAX_VIDEO_WIDTH** :141 — Taille maximale utile d'une vidéo de karaoké (fond derrière les paroles) : 1080p.
- **MAX_VIDEO_HEIGHT** :142
- **isOversizedVideo()** :150 — Vidéo plus grande que 1080p (ex.
- **needsConversion()** :161 — Vidéo à convertir : pas en MP4 H.264, ou plus grande que 1080p.
- **isRecommendedVideo()** :170 — Vidéo recommandée : MP4 en H.264 (lue partout, décodage léger).
- **containerOf()** :179 — Format du fichier d'après son extension (« .M4V » → « mp4 », « .avi » → « avi »).

### [src/parsers/musicBrainz.js](../src/parsers/musicBrainz.js)

Réponses de l'API MusicBrainz (https://musicbrainz.org/doc/MusicBrainz_API), format JSON.

- IGNORED_LANGUAGES :15 — Codes de langue sans intérêt pour #LANGUAGE (sans paroles, plusieurs, indéterminée).
- **MBID_PATTERN** :17 — Identifiant MusicBrainz (UUID).
- MAX_GENRES :19 — Nombre maximal de genres proposés.
- quoted() :48 — Échappe un texte pour une requête Lucene entre guillemets.
- **buildRecordingQuery()** :58 — Requête de recherche d'un enregistrement (titre et artiste), au mot près.
- ARTIST_JOIN_WORDS :66 — Mots de liaison entre artistes, absents des noms sur MusicBrainz ou écrits autrement (« Stone et Charden » y …
- **artistWords()** :86 — Mots significatifs d'un nom d'artiste : lettres et chiffres, sans les mots de liaison.
- **buildRecordingQueries()** :104 — Requêtes de recherche, de la plus stricte à la plus large, sans doublon.
- **yearOf()** :120 — Année d'une date MusicBrainz (« 1995 », « 1995-03 », « 1995-03-20 »).
- **languageName()** :130 — Nom anglais d'une langue (format de #LANGUAGE) depuis son code ISO 639-3 (« fra » → « French »).
- **genreLabel()** :145 — Genre MusicBrainz (en minuscules) → première lettre en majuscule (« pop rock » → « Pop rock »).
- creditText() :154
- **parseRecordingSearch()** :167 — Lit la réponse d'une recherche d'enregistrements.
- **genresOf()** :195 — Genres d'une entité (inc=genres), du plus voté au moins voté.
- **buildSuggestion()** :212 — Valeurs proposées à partir du détail d'un enregistrement (inc=releases+genres) et des genres de son album et …

### [src/parsers/naming.js](../src/parsers/naming.js)

Nommage des dossiers et fichiers d'une chanson.

- IMAGE_EXTENSIONS :35 — Extensions d'images (pochette, fond).
- **isImageFile()** :38
- **isRedundantBackground()** :50 — Le fond est-il la même image que la pochette, sans autre image dans le dossier ? Dans ce cas l'entrée #BACKGR…
- FORBIDDEN :59 — Caractères interdits dans un nom de fichier Windows.
- FORBIDDEN_CHARS :60
- PLACEHOLDERS :62 — Variables utilisables dans un modèle.
- MAX_PATTERN_LENGTH :63
- **NAMING_KINDS** :69 — Éléments vérifiés, dans l'ordre d'affichage des préférences.
- **DEFAULT_NAMING** :88
- WARNING_KINDS :101 — Code d'avertissement de chaque élément (le .txt d'un duo est un « TXT »).
- **patternError()** :126 — Erreur dans un modèle saisi (message en anglais, `code` traduisible côté interface).
- **namingKey()** :141 — Clé de comparaison souple d'un nom.
- DUET_MARK :152 — Marque de duo en fin de titre (« Tonight [DUET] », « … (Duet) », « … - DUO »).
- **titleWithoutDuetMark()** :159 — Titre sans marque de duo : le dossier et les médias sont partagés avec la version solo, seul le .txt du duo p…
- **duetMarkOf()** :167 — Marque de duo en fin de titre, espaces compris (« Tonight [DUET] » → « [DUET] » ; '' sans).
- DUET_FILE_MARK :172 — Marque de duo dans un nom de fichier : entre crochets ou parenthèses seulement.
- **isDuetVersion()** :178 — Version duo ? Lignes P1/P2, ou marque de duo dans le titre ou le nom du .txt.
- **duetPattern()** :186 — Modèle d'un média propre à un duo (« {artist} - {title} [DUET] [CO] »).
- fill() :197 — Remplit un modèle (sans adapter les caractères interdits).
- **expectedName()** :210 — Nom attendu, prêt à servir de nom de fichier : « / » et « \ » remplacés par un tiret, les autres caractères i…
- **matchesPattern()** :225 — Le nom (sans extension) suit-il le modèle ? Chaque caractère interdit du nom attendu peut avoir été retiré, o…
- splitName() :239
- **checkNaming()** :259 — Noms qui ne suivent pas les modèles.
  - check() :274

### [src/parsers/playlistRepair.js](../src/parsers/playlistRepair.js)

Réparation des playlists : chansons suggérées pour une ligne qui ne correspond plus à rien (artiste ou titre …

- IGNORED_WORDS :19 — Mots ignorés dans la clé floue.
- **MIN_SCORE** :31 — Score minimal d'une suggestion (0–100).
- MAX_SUGGESTIONS :33 — Nombre maximal de suggestions par ligne.
- **fuzzyKey()** :41 — Clé floue d'un texte : « Jean-Jacques Goldman & Michael Jones- » → « jean jacques goldman michael jones ».
- **similarity()** :57 — Ressemblance de deux textes, de 0 à 1 (coefficient de Dice sur les paires de caractères).
- **suggestSongs()** :95 — Chansons les plus proches d'une ligne de playlist, de la plus proche à la moins proche.
- **mergeUsdxMisses()** :154 — Croise la réparation des playlists avec le journal d'UltraStar Deluxe (« Could not find Song in Playlist ») :…
  - fileKey() :155
  - lineKey() :156

### [src/parsers/playlistSync.js](../src/parsers/playlistSync.js)

Comparaison des playlists de PLAYLIST_DIR avec celles qu'UltraStar Deluxe lit réellement (ULTRASTAR_DIR/playl…

- **comparePlaylistCopies()** :39
  - key() :40

### [src/parsers/renamePlan.js](../src/parsers/renamePlan.js)

Plan de renommage d'un dossier de chanson selon les normes de nommage.

- FILE_HEADERS :33 — En-têtes qui citent un fichier, avec le modèle de nommage à appliquer.
- KIND_ORDER :44 — Ordre d'affichage des éléments.
- FORBIDDEN_IN_NAME :58 — biome-ignore lint/suspicious/noControlCharactersInRegex: caractères de contrôle interdits par Windows
- RESERVED_NAMES :60 — Noms réservés par Windows (avec ou sans extension).
- MAX_NAME_LENGTH :61
- splitExtension() :102
- **nameError()** :112 — Erreur d'un nom de fichier ou de dossier saisi (null s'il est valide).
- isDuetTxt() :122
- songIdentity() :130 — Artiste et titre de référence du dossier : ceux de la version classique en priorité (le titre d'un duo peut p…
- **buildRenamePlan()** :152 — Construit le plan de renommage d'un dossier.
  - actualFile() :168 — Fichier du dossier cité par un en-tête (casse réelle), s'il existe.
  - citedFiles() :178 — Fichiers cités pour un élément par les .txt standard ou duo (clés de comparaison).
  - propose() :194 — Nom proposé pour un élément : inchangé s'il suit déjà le modèle (ou sans règle active).
  - proposeMedia() :210 — Nom proposé pour un média.
  - addEntry() :229

### [src/parsers/replayGain.js](../src/parsers/replayGain.js)

Tags ReplayGain d'un fichier audio : gain (dB) et crête (amplitude, 1 = 0 dBFS) de la piste et de l'album.

- **ID3_HEADER_SIZE** :23 — Taille de l'en-tête ID3v2 et du pied APEv2.
- **APE_FOOTER_SIZE** :24
- ID3V1_SIZE :25
- KEYS :27
- synchsafe() :39 — Taille « synchsafe » (7 bits utiles par octet), utilisée par ID3v2.4.
- **parseGainValue()** :53 — « -10.27 dB », « +3,5 dB », « 0.988 » → nombre (null si illisible).
- **id3TagSize()** :64 — Taille totale du tag ID3v2 (en-tête compris) annoncée par les 10 premiers octets, ou 0 s'il n'y en a pas.
- decodeText() :78 — Texte d'un cadre ID3 selon son octet d'encodage.
- readTxxx() :97 — Description et valeur d'un cadre TXXX (séparées par un zéro, sur 1 ou 2 octets).
      - clean() :105
- toReplayGain() :120
- **parseId3ReplayGain()** :140 — ReplayGain des cadres TXXX d'un tag ID3v2 complet (en-tête compris).
- **locateApeTag()** :191 — Position et taille du tag APEv2 d'après la fin du fichier (pied « APETAGEX »).
- **parseApeReplayGain()** :209 — ReplayGain des items d'un tag APEv2 (corps, sans pied).
- **class UnsupportedTagError** :230 — Tag ID3 que l'écrivain ne sait pas modifier sans risque.
  - constructor() :235
- **audioContainer()** :249 — Conteneur réel d'un fichier « .mp3 », d'après ses premiers octets après le tag ID3v2.
- **formatGain()** :260 — « -2.54 dB », « +1.20 dB » (format des tags REPLAYGAIN_*_GAIN).
- sizeBytes() :269 — Taille sur 4 octets, normale (v2.3) ou « synchsafe » (v2.4).
- txxxFrame() :281 — Cadre TXXX « description = valeur » (texte latin1 : les valeurs sont en ASCII).
- **buildId3WithReplayGain()** :302 — Nouveau tag ID3v2 avec les valeurs ReplayGain données : les autres cadres (titre, pochette…) sont recopiés oc…

### [src/parsers/ultrastarEdit.js](../src/parsers/ultrastarEdit.js)

Modification des en-têtes d'un fichier chanson UltraStar — fonctions pures.

- headerOf() :24 — Nom (en majuscules) et valeur d'une ligne d'en-tête, ou null si ce n'en est pas une.
- **updateHeaders()** :45 — Modifie des en-têtes dans le texte d'un fichier chanson.
- **encodeSongText()** :108 — Ré-encode le texte d'un fichier dans son encodage d'origine.

### [src/parsers/ultrastarPlaylist.js](../src/parsers/ultrastarPlaylist.js)

Lecture des playlists UltraStar Deluxe (.upl) : fonctions pures, sans accès disque.

- ENTRY_SEPARATOR :19 — Séparateur entre l'artiste et le titre (le titre peut lui-même contenir « : »).
- NAME_HEADER :21 — En-tête du nom affiché de la playlist.
- **parseUltrastarPlaylist()** :42 — Analyse le texte d'une playlist .upl.
- parseEntry() :67 — « Artiste : Titre » → { artist, title }, ou null si la ligne n'est pas une chanson.
- **formatPlaylistEntry()** :81 — Ligne d'une chanson dans une playlist (« Artiste : Titre »).
- **addPlaylistEntry()** :94 — Ajoute une chanson à la fin d'une playlist, sauf si elle y est déjà.
- **removePlaylistEntry()** :113 — Retire d'une playlist toutes les lignes d'une chanson (les autres lignes restent intactes).
- **renamePlaylistEntry()** :138 — Remplace dans une playlist les lignes d'une chanson par son nouveau nom (artiste ou titre modifié).
- **exactEntryKey()** :159 — Clé de comparaison « comme UltraStar Deluxe » : la casse est ignorée, mais pas les accents ni la ponctuation …
- COUNT_COMMENT :164 — Commentaire d'UltraStar Deluxe : « #Playlist "Nom" with 42 Songs.
- **writePlaylistEntries()** :176 — Réécrit les chansons d'une playlist (éditeur de playlist).
- **isValidPlaylistEntry()** :205 — Ligne de playlist valide pour l'éditeur : artiste et titre non vides, sur une ligne, et l'artiste sans « : » …
- **repairPlaylistLines()** :235 — Corrige des lignes précises d'une playlist : chaque ligne écrite EXACTEMENT comme `from` (mêmes caractères, e…
- **findRepeatedEntries()** :275 — Lignes répétées dans une playlist : même texte « Artiste : Titre » (espaces autour ignorés) présent plusieurs…

### [src/parsers/ultrastarTxt.js](../src/parsers/ultrastarTxt.js)

Parseur des fichiers chanson UltraStar (.txt).

- **songWarning()** :68 — Construit un avertissement.
- NOTE_TYPES :72
- MIN_YEAR :73
- MAX_YEAR :74
- **decodeSongBuffer()** :83 — Décode le contenu brut d'un fichier chanson.
- **parseNumber()** :101 — Convertit une valeur numérique UltraStar (virgule ou point décimal).
- **parseYear()** :112 — Extrait une année plausible (4 chiffres) d'une valeur #YEAR.
- **getDecade()** :123
- textOrNull() :131
- **beatToSeconds()** :145 — Convertit un numéro de beat UltraStar en secondes depuis le début de l'audio.
- buildMeta() :155 — Construit les métadonnées normalisées à partir des en-têtes bruts.
- **parseUltrastarTxt()** :186 — Analyse un fichier chanson UltraStar.
  - missing() :247

### [src/parsers/usdxConfig.js](../src/parsers/usdxConfig.js)

Lecture du `config.ini` d'UltraStar Deluxe (dossiers des chansons).

- **parseUsdxSongDirs()** :17 — Dossiers des chansons déclarés (SongDir1, SongDir2…), dans l'ordre du fichier.

### [src/parsers/usdxLog.js](../src/parsers/usdxLog.js)

Lecture du journal `Error.log` d'UltraStar Deluxe.

- PROBLEM_LEVELS :14 — Niveaux retenus : les autres (STATUS, INFO, DEBUG) ne signalent pas de problème.
- LINE :16
- CONTEXT :17
- VERSION :18
- SONG_PATH :20 — Chemin Windows (C:\… ou \\serveur\…) d'un fichier chanson cité dans le message.
- PLAYLIST_MISS :21
- **parseUsdxLog()** :45
- **songPathKey()** :81 — Clé de comparaison d'un chemin de chanson : séparateurs « / », casse et forme des accents ignorées (comme Win…
- **findSongByPath()** :94 — Retrouve la chanson d'un chemin cité dans le journal, par suffixe : le journal donne un chemin absolu (C:\…\s…

### [src/parsers/warningSettings.js](../src/parsers/warningSettings.js)

Types d'avertissement réglables dans les préférences (« Avertissements ») : chacun peut être détecté (affiché…

- **WARNING_SETTING_KEYS** :14 — Types, dans l'ordre d'affichage des préférences.
- OFF_BY_DEFAULT :44 — Types non détectés par défaut : « format antérieur à 1.1 » concerne presque toute une bibliothèque ancienne ;…
- **defaultWarningSettings()** :47
- **warningSettingKey()** :56 — Type réglable d'un avertissement.
- **filterWarnings()** :70 — Retire les avertissements des types désactivés.

### [src/routes/api.js](../src/routes/api.js)

Routes de l'API.

- **createApiRouter()** :46

### [src/server.js](../src/server.js)

Point d'entrée : charge la configuration, le catalogue, puis démarre le serveur HTTP.

- shutdown() :53 — Arrêt propre (Ctrl+C).

### [src/services/audioConvertService.js](../src/services/audioConvertService.js)

Conversion de la musique d'une chanson en MP3 (M4A, OGG, FLAC, WAV…, ou faux MP3 : WAV renommé).

- MTIME_TOLERANCE_MS :29 — Écart toléré sur la date de modification du .txt, en ms.
- exists() :32
- **createAudioConverter()** :87
  - copyBatch() :105 — Copie publique du lot (sans les dates attendues).
  - runBatch() :116 — Traite le lot chanson après chanson ; s'arrête proprement si l'arrêt est demandé.
  - prepare() :148 — Vérifications et plan (aucune écriture).
  - convert() :200 — Conversion (ffmpeg réservé par l'appelant).
    - convertToMp3() :273 — Convertit la musique d'une chanson en MP3 (ou simule avec `dryRun`).
    - listCandidates() :294 — Musiques à convertir (simulation en masse) : chansons signalées « musique pas en MP3 » (avertissement détecté…
    - startBatch() :343 — Lance un lot de conversions en tâche de fond (un seul lot ou conversion à la fois).
    - getBatch() :374 — Lot en cours ou dernier lot terminé (null s'il n'y en a pas eu).
    - stopBatch() :379 — Demande l'arrêt du lot après la chanson en cours.

### [src/services/authService.js](../src/services/authService.js)

Authentification par clé d'accès et sessions signées.

- **ROLES** :20
- **MAX_FAILED_ATTEMPTS** :23 — Échecs de connexion autorisés par adresse et par fenêtre de temps.
- **ATTEMPT_WINDOW_MS** :24
- DAY_MS :25
- **hasRole()** :33 — Indique si un rôle donne au moins le niveau demandé.
- sha256() :38
- **safeEqual()** :46 — Comparaison à temps constant (ne révèle pas, par sa durée, combien de caractères sont bons).
- **createAuth()** :56
  - sign() :64
    - hasKeys() :68 — Indique si au moins une clé est configurée.
    - roleForKey() :77 — Rôle correspondant à une clé (le plus élevé), ou null.
    - createSession() :92 — Crée un jeton de session.
    - verifySession() :103 — Rôle d'un jeton valide (signature correcte, non expiré, clé toujours configurée).
    - isBlocked() :118 — Indique si une adresse est bloquée après trop d'échecs.
    - recordFailure() :129
    - clearFailures() :139

### [src/services/catalogService.js](../src/services/catalogService.js)

Catalogue des chansons : parcourt SONG_DIR, lit chaque fichier .txt UltraStar et garde en mémoire la liste de…

- READ_CONCURRENCY :31 — Nombre de fichiers lus en parallèle.
- MAX_DEPTH :33 — Profondeur maximale de sous-dossiers explorés.
- ID_LENGTH :35 — Longueur de l'identifiant (hexadécimal) d'une chanson.
- COVER_MARKER :36
- IMAGE_EXTENSIONS :37
- findSongDirectories() :118 — Parcourt récursivement `root` et renvoie les dossiers contenant des .txt.
  - walk() :126
- findFile() :152 — Retrouve le nom réel d'un fichier référencé, sans tenir compte de la casse ni des accents composés/décomposés.
- guessCover() :162 — Cherche une pochette nommée avec le marqueur [CO] quand #COVER est absent ou introuvable.
- **songId()** :177 — Identifiant stable d'une chanson à partir de son chemin relatif.
- **buildSong()** :197 — Construit l'objet Song à partir d'un fichier analysé.
- **withVideoInfo()** :317 — Ajoute à une chanson la description de sa vidéo, avec un avertissement si ce n'est pas le format recommandé (…
- **REPLAYGAIN_EXTENSIONS** :340 — Formats audio dont les tags ReplayGain sont lus (et donc signalés quand ils manquent).
- **withAudioFormat()** :351 — Musique pas en MP3 (M4A, OGG, FLAC, WAV…, ou faux MP3 : WAV renommé) : avertissement AUDIO_NOT_MP3 (conversio…
- **withReplayGain()** :380 — Ajoute à une chanson ses tags ReplayGain, avec un avertissement s'ils manquent (seulement pour les formats lu…
- **previewOf()** :395 — Début de la preview : #PREVIEWSTART, sinon début du medley (#MEDLEYSTARTBEAT).
- compareSongs() :416 — Tri par artiste puis titre, insensible à la casse et aux accents.
- **createCatalog()** :435 — Crée le catalogue.
  - readSong() :464
  - scan() :506
    - load() :566 — Lance (ou relance) le scan.
    - getSongs() :574
    - getSong() :582
    - getStatus() :587
    - readDetails() :596 — Détail complet d'une chanson : relit son .txt (tous les en-têtes, statistiques).
        - seconds() :615
    - resolveSongFile() :648 — Fichier .txt absolu d'une chanson, garanti à l'intérieur de SONG_DIR (sinon null).
    - refreshSong() :658 — Relit une seule chanson (après une modification) et met le catalogue à jour.
    - replaceFolder() :681 — Relit toutes les chansons d'un dossier, après un renommage : les chansons de l'ancien dossier disparaissent, …
    - resolveSongFolder() :708 — Dossier absolu d'une chanson, garanti à l'intérieur de SONG_DIR (sinon null).

### [src/services/coverService.js](../src/services/coverService.js)

Pochettes trouvées sur Discogs ou le Cover Art Archive (MusicBrainz) : - `preview(url)` : l'image, relayée pa…

- TIMEOUT_MS :25
- MAX_REDIRECTS :26
- CACHE_SIZE :28 — Images gardées en mémoire (l'aperçu puis l'enregistrement ne téléchargent qu'une fois).
- **createCovers()** :39
  - download() :56 — Télécharge une pochette (adresse vérifiée, redirections suivies à la main).
    - setCover() :119 — Enregistre la pochette d'une chanson.

### [src/services/discogsService.js](../src/services/discogsService.js)

Client de l'API Discogs (https://api.discogs.com), avec `fetch` intégré à Node (aucune dépendance).

- API_ROOT :22
- **MIN_INTERVAL_MS** :24 — Intervalle minimal entre deux requêtes (ms) : 60 par minute au plus.
- TIMEOUT_MS :25
- CACHE_SIZE :26
- SEARCH_PAGE_SIZE :28 — Résultats demandés à Discogs (une seule requête), triés ici puis réduits à MAX_CANDIDATES.
- MAX_CANDIDATES :30 — Propositions affichées.
- **class DiscogsError** :33 — Erreur d'accès à Discogs (jeton absent ou refusé, réseau, limite de débit…).
  - constructor() :40
- **createDiscogs()** :56
  - get() :74 — GET JSON sur l'API (file d'attente, cache).
    - search() :138 — Disques contenant la chanson, triés (voir parseDiscogsSearch) : singles de la chanson d'abord, pirates en der…
    - suggest() :155 — Valeurs proposées (artiste, titre, année, genres) pour un disque choisi.

### [src/services/facetImageService.js](../src/services/facetImageService.js)

Images des catégories (langues, décennies, éditions, tags) fournies par l'installation d'UltraStar Deluxe, do…

- IMAGE_EXTENSIONS :20
- **FACET_FOLDERS** :28 — Sous-dossiers explorés pour chaque facette, par ordre de priorité ('' = racine de covers).
- DECADE_NAME :35
- NAME_FILTERS :43 — Filtre des noms de fichiers acceptés par facette : la racine de `covers` mélange décennies (« 1990 ») et édit…
- imageKey() :57 — Clé de recherche d'une image.
- LANGUAGE_ALIASES :65 — Orthographes des fichiers d'UltraStar Deluxe différentes du nom anglais habituel.
- listImages() :83 — Liste les images d'un sous-dossier (absent = liste vide).
- **createFacetImages()** :103
  - keyOf() :112
    - load() :119 — Lit les noms des images disponibles.
    - list() :150 — Noms des valeurs illustrées, par facette (pour l'interface).
      - names() :152
    - resolve() :174 — Chemin absolu de l'image d'une valeur, ou null.

### [src/services/ffmpegService.js](../src/services/ffmpegService.js)

Appel de ffmpeg / ffprobe, programmes externes (pas une dépendance npm).

- **QUICK_CALL_TIMEOUT_MS** :23 — Délai maximal d'une analyse (ffprobe) ou d'un test de présence (-version).
- QUICK_CALL :25 — Options des appels courts : délai maximal, sans fenêtre console sous Windows.
- **KEYFRAME_INTERVAL_S** :28 — Intervalle entre deux images clés (s) : démarrage et sauts rapides dans UltraStar.
- **H264_CRF** :30 — Qualité constante x264 (plus petit = meilleur et plus lourd).
- **ffprobePathFor()** :37 — Chemin de ffprobe à côté de ffmpeg (« C:\ffmpeg\bin\ffmpeg.exe » → « …\ffprobe.exe »).
- **SCALE_FILTER** :48 — Mise à l'échelle : résolution d'origine conservée, sauf au-delà de 1920 × 1080 (4K…) où la vidéo est réduite …
- **buildConvertArgs()** :60 — Arguments de conversion en MP4 H.264 (voir SCALE_FILTER pour la résolution).
- **MP3_QUALITY** :96 — Qualité MP3 (VBR LAME : 2 ≈ 190 kb/s, transparent pour du karaoké).
- **buildExtractAudioArgs()** :104 — Arguments d'extraction de la piste audio en MP3 (la vidéo n'est pas lue).
- **buildReplayGainArgs()** :132 — Arguments de la mesure ReplayGain : décodage de la piste audio, aucun fichier écrit.
- **parseReplayGainOutput()** :153 — Lit « track_gain = -2.54 dB » et « track_peak = 0.853360 » dans la sortie de ffmpeg.
- **parseProgress()** :165 — Dernière position (s) annoncée dans la sortie « -progress » de ffmpeg (null si aucune).
- **parseProbeOutput()** :185 — Lit la sortie JSON de ffprobe.
  - number() :191
- **class FfmpegError** :203 — Erreur de ffmpeg (programme absent, conversion échouée…).
  - constructor() :208
- **createFfmpeg()** :220
  - run() :235 — Lance ffmpeg en priorité basse et attend la fin.
    - isAvailable() :273 — ffmpeg et ffprobe répondent-ils ? (testé une fois, résultat gardé)
    - probe() :292 — Codec, résolution, durée de la première piste vidéo.
    - analyzeReplayGain() :347 — Mesure le ReplayGain d'un fichier audio (filtre « replaygain », référence 89 dB comme MP3Gain).

### [src/services/fileWriter.js](../src/services/fileWriter.js)

Écriture sûre des fichiers de la bibliothèque : - sauvegarde datée de l'original dans le dossier de sauvegard…

- **fileTimestamp()** :20 — Horodatage utilisable dans un nom de fichier Windows (« 2026-11-21T10-30-00-123Z »).
- **backupFile()** :35 — Copie un fichier dans le dossier de sauvegardes, en reproduisant son chemin relatif : `backups/<dossier>/<nom…
- **LOCKED_FILE_CODES** :46 — Erreurs d'un fichier verrouillé par un autre programme (Windows surtout).
- RENAME_ATTEMPTS :48 — Nouvelles tentatives quand le fichier est verrouillé (antivirus, synchronisation…).
- RENAME_DELAY_MS :49
- **writeFileAtomic()** :62 — Remplace le contenu d'un fichier de façon atomique.
- **renameWithRetry()** :85 — Renomme un fichier ou un dossier, en réessayant quelques fois s'il est verrouillé (antivirus, synchronisation…
- **replaceFile()** :121 — Remplace `target` par `source` (même dossier).

### [src/services/musicBrainzService.js](../src/services/musicBrainzService.js)

Client de l'API MusicBrainz (https://musicbrainz.org/ws/2/), avec `fetch` intégré à Node (aucune dépendance).

- API_ROOT :22
- **MIN_INTERVAL_MS** :24 — Intervalle minimal entre deux requêtes (ms) : la limite est d'une par seconde.
- TIMEOUT_MS :25
- CACHE_SIZE :26
- SEARCH_LIMIT :27
- **class MusicBrainzError** :30 — Erreur d'accès à MusicBrainz (réseau, limite de débit…).
  - constructor() :36
- **createMusicBrainz()** :51
  - get() :71 — GET JSON sur l'API (file d'attente, cache).
    - search() :128 — Enregistrements correspondant à un artiste et un titre.
    - suggest() :150 — Valeurs proposées (année, langues, genres) pour un enregistrement choisi.
      - optional() :154 — Compléments facultatifs : une erreur ici ne bloque pas la proposition.

### [src/services/playlistService.js](../src/services/playlistService.js)

Playlists UltraStar (.upl) du dossier PLAYLIST_DIR, reliées aux chansons du catalogue.

- PLAYLIST_EXTENSION :39
- **ALL_PLAYLIST_FILE** :41 — Playlist « toutes les chansons » (créée / mise à jour à la demande).
- ALL_PLAYLIST_NAME :42
- **songMatchKey()** :63 — Clé de rapprochement d'une chanson : artiste + titre, comparaison souple.
- **indexSongs()** :72 — Index « artiste + titre » → identifiants (plusieurs versions possibles d'une chanson).
- **exactSongKeys()** :87 — Écritures exactes des chansons (clé « comme UltraStar Deluxe » : casse ignorée seulement).
- **matchEntries()** :103 — Relie les lignes d'une playlist aux chansons (fonction pure).
- **createPlaylists()** :134
  - listFiles() :154 — Noms des fichiers .upl du dossier (vide si absent ou illisible).
  - resolvePlaylist() :176 — Chemin absolu d'une playlist désignée par le navigateur : un simple nom de fichier .upl, à l'intérieur de PLA…
  - changeSong() :191 — Ajoute ou retire une chanson dans une playlist.
    - same() :219
  - readPlaylist() :256 — Lit une playlist ; null si le fichier est illisible (journalisé, ignoré).
  - fingerprints() :272 — Empreinte et date des playlists d'un dossier (fichiers illisibles ignorés).
    - compareWithUsdx() :295 — Copies des playlists dans le dossier d'UltraStar Deluxe : écarts avec PLAYLIST_DIR (contenu différent, absent…
    - planRepairs() :321 — Lignes à réparer de chaque playlist (rien n'est écrit) : introuvables (chansons suggérées) ou d'écriture diff…
    - repair() :397 — Corrige des lignes introuvables d'une playlist, en une seule écriture : chaque ligne prend le nom actuel de l…
    - getEntries() :471 — Éditeur : toutes les lignes d'une playlist, dans l'ordre, avec leur état : `ok` (UltraStar Deluxe la trouve),…
    - saveEntries() :508 — Éditeur : réécrit le nom et toutes les lignes d'une playlist (ordre compris).
      - counts() :534
    - syncAllPlaylist() :591 — Crée ou met à jour la playlist de toutes les chansons (all.upl) : une ligne par chanson (artiste et titre exa…
    - isConfigured() :644
    - list() :653 — Toutes les playlists, relues à chaque appel (le dossier change hors de l'application), triées par nom.
    - renameSongEntries() :705 — Met à jour le nom des chansons dans toutes les playlists, après la modification de l'artiste ou du titre (« A…
      - same() :712
    - get() :751 — Une playlist relue après modification (null si introuvable).

### [src/services/renameService.js](../src/services/renameService.js)

Renommage d'un dossier de chanson selon les normes de nommage (préférences).

- MTIME_TOLERANCE_MS :31 — Écart toléré sur la date de modification (arrondis du système de fichiers), en ms.
- JOURNAL_DIR :33 — Sous-dossier des journaux de renommage, dans le dossier de sauvegardes.
- JOURNAL_ID :34
- listingKey() :62 — Empreinte de la liste des fichiers d'un dossier (détecte un ajout, une suppression ou un renommage fait aille…
- fail() :73
- exists() :79 — Le chemin existe-t-il ?
- execute() :99 — Exécute un renommage (ou son annulation) dans un dossier, avec retour arrière en cas d'échec.
- **createRenamer()** :161
  - load() :167 — Lit le dossier d'une chanson et calcule le plan.
  - publicPlan() :235 — Plan tel que l'envoie l'API (sans le contenu des fichiers).
  - journalFile() :255
    - preview() :266 — Simulation : plan de renommage du dossier de la chanson, avec les noms saisis.
    - apply() :277 — Applique le renommage.
    - undo() :376 — Annule un renommage (journal), si rien n'a changé depuis.

### [src/services/replayGainService.js](../src/services/replayGainService.js)

ReplayGain des fichiers audio : - lecture des tags (en-tête ID3v2 puis, à défaut, tag APEv2 en fin de fichier…

- MAX_TAG_BYTES :64 — Taille maximale lue pour un tag (les pochettes intégrées peuvent être grosses).
- **readReplayGain()** :71
- **readAudioContainer()** :107 — Conteneur réel d'un fichier audio « .mp3 » : 'wav' pour un WAV renommé (voir audioContainer).
- **createReplayGainTool()** :139 — Calcul et écriture du ReplayGain d'un MP3 (niveau écriture).
  - audioKey() :153 — Clé d'un fichier audio partagé (même dossier, même nom, casse ignorée).
  - refreshSharing() :160 — Après écriture : toutes les chansons qui utilisent ce MP3 (solo, duo…) sont relues, pour que leur avertisseme…
  - processItem() :171 — Mesure puis écrit, pour un élément du lot (ffmpeg déjà réservé).
  - runBatch() :191
  - copyBatch() :215
  - checkContainer() :225 — Refuse un faux MP3 (WAV renommé) : un tag ID3 écrit en tête l'abîmerait.
  - audioOf() :235 — Fichier MP3 de la chanson (dans SONG_DIR), ou erreur.
  - writeTag() :255 — Écrit les valeurs mesurées dans le tag ID3 du MP3.
    - measure() :299 — Mesure le ReplayGain (rien n'est écrit).
    - listCandidates() :334 — MP3 sans ReplayGain (simulation des corrections en masse), un par fichier : un MP3 partagé par le solo et le …
    - startBatch() :372 — Lance un lot : chaque MP3 est mesuré puis son tag écrit, l'un après l'autre, en tâche de fond.
    - getBatch() :405
    - stopBatch() :413 — Arrêt du lot après le fichier en cours.

### [src/services/settingsService.js](../src/services/settingsService.js)

Préférences de l'application (fichier JSON, SETTINGS_FILE, par défaut ./settings.json), modifiables depuis la…

- **BACKUP_KINDS** :33 — Sauvegardes facultatives, dans l'ordre d'affichage.
- **defaultSettings()** :38
- **validateSettings()** :54 — Vérifie des préférences reçues du navigateur.
- **createSettings()** :111
    - get() :117
    - load() :125 — Lit le fichier (absent : valeurs par défaut ; invalide : idem, avec un message).
    - save() :148 — Vérifie puis enregistre (écriture atomique).

### [src/services/songEditService.js](../src/services/songEditService.js)

Modification des en-têtes d'une chanson (ARTIST, TITLE, EDITION, TAGS, CREATOR, YEAR, GENRE, LANGUAGE, P1, P2…

- **EDITABLE_HEADERS** :33 — En-têtes modifiables depuis l'interface (fenêtre info, MusicBrainz).
- TIMING_HEADERS :65 — Synchronisation : valeurs numériques.
- SINGLE_VALUE_HEADERS :76 — En-têtes à une seule valeur (pas de liste séparée par des virgules).
- REQUIRED_HEADERS :78 — En-têtes obligatoires : jamais supprimés.
- LEGACY_SINGER_HEADERS :80 — Ancien nom des chanteurs d'un duo (avant le format 1.0.0), mis à jour s'il est utilisé.
- **MAX_VALUE_LENGTH** :82 — Longueur maximale d'une valeur d'en-tête.
- MTIME_TOLERANCE_MS :84 — Écart toléré sur la date de modification (arrondis du système de fichiers), en ms.
- CONTROL_CHARACTERS :86 — biome-ignore lint/suspicious/noControlCharactersInRegex: on cherche justement les caractères de contrôle
- **class SongEditError** :89 — Erreur métier, avec un code traduisible et un statut HTTP.
  - constructor() :96
- **normalizeHeaderValue()** :115 — Nettoie une valeur à plusieurs éléments séparés par des virgules : espaces retirés, éléments vides et doublon…
- headerValue() :182 — Valeur brute d'un en-tête dans le texte du .txt (undefined s'il est absent).
- applyDecimalSeparator() :192 — Séparateur décimal du fichier conservé : virgule si l'en-tête modifié l'utilisait déjà, ou, s'il était absent…
- checkMedley() :213 — Le medley doit finir après son début (valeurs modifiées, sinon celles du fichier).
  - beat() :216
- **createSongEditor()** :235
  - loadForWrite() :241 — Chanson, fichier et contenu actuels, après vérification de la date de modification.
  - commit() :263 — Sauvegarde, écrit, journalise et met le catalogue à jour.
  - checkFileHeaders() :279 — En-têtes de fichiers : le fichier doit exister dans le dossier de la chanson et être du bon type (image pour …
  - writeHeaders() :314 — Écrit des valeurs d'en-têtes dans un .txt (encodage d'origine conservé).
  - propagateIdentity() :341 — Après un changement d'artiste ou de titre : mêmes valeurs dans les autres .txt du dossier qui désignent la mê…
    - baseKey() :346
    - convertToUtf8() :403 — Convertit le fichier d'une chanson en UTF-8 sans BOM (encodage exigé par le format 1.1.0).
    - repairText() :434 — Répare les caractères mal encodés (texte UTF-8 relu en Windows-1252 puis réenregistré : « Ã© » au lieu de « é…
    - migrateFormat() :467 — Passe le fichier au format 1.1.0 (voir parsers/formatMigration.js) et l'enregistre en UTF-8 sans BOM, encodag…
    - setVideoFile() :502 — Remplace le fichier vidéo référencé (#VIDEO), après une conversion vidéo.
    - setAudioFile() :522 — Remplace le fichier audio référencé, après l'extraction du MP3 d'une vidéo.
    - editHeaders() :557 — Modifie des en-têtes d'une chanson.

### [src/services/usdxService.js](../src/services/usdxService.js)

Données d'UltraStar Deluxe (ULTRASTAR_DIR), en LECTURE SEULE : - Ultrastar.db : nombre de fois où chaque chan…

- DIFFICULTIES :22 — Niveaux de difficulté d'UltraStar Deluxe (colonne Difficulty).
- MAX_SCORES :24 — Scores détaillés par chanson (les meilleurs).
- loadNodeSqlite() :77 — Charge `node:sqlite` à la demande (null si ce Node ne l'a pas).
- **createUsdx()** :92
  - readDatabase() :100
  - indexByIdentity() :131 — Index clé artiste/titre → ids du catalogue (une chanson solo et son duo peuvent partager).
    - getStats() :146 — Nombre de passages et meilleurs scores, par chanson du catalogue.
    - getLog() :206 — Problèmes de la dernière session d'UltraStar Deluxe, reliés aux chansons du catalogue.

### [src/services/videoConvertService.js](../src/services/videoConvertService.js)

Conversion d'une vidéo en MP4 H.264, à la demande, en tâche de fond (quelques minutes).

- MTIME_TOLERANCE_MS :34 — Écart toléré sur la date de modification du .txt, en ms.
- **PROBE_WAIT_MS** :40 — Attente maximale de ffprobe par la fenêtre info (ms).
- **videoIsAudio()** :128 — La vidéo sert aussi de fichier audio (#MP3 et #VIDEO désignent le même fichier) ? Ces vidéos ne sont jamais c…
- exists() :134
- **createVideoConverter()** :151
  - planFor() :171 — Ce que ferait la conversion (aucun accès disque en écriture).
  - checkUnchanged() :205
  - updateSiblings() :225 — Autres .txt du même dossier (duo, instrumental…) qui utilisent la vidéo convertie : leur #VIDEO pointe aussi …
  - run() :255 — Déroulé de la conversion (tâche de fond : les erreurs sont reportées dans le job).
  - prepare() :327 — Vérifications communes avant une conversion (simulée ou réelle).
  - ensureCanStart() :346
  - newJob() :358
  - syncCurrentProgress() :375
  - copyBatch() :384
  - planExtraction() :396 — Vérifie qu'une chanson utilise sa vidéo comme musique et calcule le MP3 à créer.
  - extract() :429 — Création du MP3 (l'appelant réserve ffmpeg : `busy`).
  - runBatch() :473 — Traite le lot vidéo après vidéo ; s'arrête proprement si l'arrêt est demandé.
  - probeCached() :533
    - describe() :563 — Description complète de la vidéo d'une chanson (fenêtre « info ») : l'analyse native (MP4), complétée par ffp…
    - getJob() :593 — Dernière conversion de cette chanson (en cours ou terminée), ou null.
    - extractAudio() :608 — Crée le fichier MP3 d'une chanson dont la vidéo sert aussi de musique (#MP3 = #VIDEO), puis fait pointer #AUD…
    - listAudioCandidates() :626 — Chansons dont la vidéo sert aussi de musique (simulation de la création des MP3 en masse).
    - start() :657 — Lance la conversion (ou la simule avec `dryRun`).
    - listCandidates() :676 — Vidéos à convertir (simulation des corrections en masse) : tout ce qui n'est pas en MP4 H.264, avec la taille…
    - startBatch() :719 — Lance un lot, traité chanson après chanson en tâche de fond : conversion des vidéos (`video`) ou création des…
    - getBatch() :755 — Lot en cours ou dernier lot terminé de ce type (null si le dernier lot est d'un autre type).
    - stopBatch() :766 — Demande l'arrêt du lot après la chanson en cours (jamais au milieu d'un traitement).

### [src/services/videoProbe.js](../src/services/videoProbe.js)

Lit codec et résolution d'une vidéo sans programme externe : seuls les MP4 sont analysés (quelques Ko lus : e…

- MAX_MOOV_BYTES :13 — Taille maximale lue pour la boîte moov (index du fichier, normalement < 1 Mo).
- **probeVideoFile()** :25
- probeHeader() :41

### [src/utils/concurrency.js](../src/utils/concurrency.js)

Exécution parallèle limitée.

- **mapWithConcurrency()** :17 — Applique `fn` à chaque élément avec au plus `limit` traitements simultanés.
  - worker() :22

### [src/utils/safePath.js](../src/utils/safePath.js)

Protection contre la sortie d'un dossier racine (path traversal).

- **resolveInside()** :17 — Résout `relativePath` à l'intérieur de `root`.

### [src/utils/text.js](../src/utils/text.js)

Petits utilitaires de texte.

- **splitList()** :12 — Découpe une valeur multiple UltraStar (« Pop, Rock ») en liste propre.
- **looseKey()** :26 — Clé de comparaison « souple » : insensible à la casse, aux accents et aux espaces superflus.
- **fileNameKey()** :41 — Clé de comparaison de noms de fichiers : insensible à la casse (comme Windows) et à la forme Unicode des acce…

### [src/utils/windows1252.js](../src/utils/windows1252.js)

Encodage Windows-1252 (CP1252), utilisé par beaucoup d'anciens fichiers UltraStar.

- SPECIAL :13 — Caractères de la plage 0x80–0x9F propres à Windows-1252.
- UNDEFINED_BYTES :44 — Octets non définis en Windows-1252 : le décodeur les rend tels quels (U+0081…).
- **class UnencodableCharacterError** :47 — Erreur : un caractère n'existe pas en Windows-1252.
  - constructor() :49
- **encodeWindows1252()** :62 — Encode un texte en Windows-1252.

## public/js

### [public/js/api.js](../public/js/api.js)

Accès à l'API du serveur.

- **class ApiError** :48 — Erreur d'API portant un code traduisible.
  - constructor() :55
- CLIENT_HEADERS :68 — En-tête attendu par le serveur sur les appels de l'interface (voir requestGuard.js) : un autre site ne peut p…
- requestJson() :75
- getJson() :95
- postJson() :101
- **getMe()** :119
- **login()** :125
- **logout()** :127
- **getHealth()** :130
- **getSongs()** :135
- **getFacetImages()** :141 — Valeurs de facettes illustrées par une image (langues, décennies, éditions).
- **getUsdxStats()** :197 — Scores et passages d'UltraStar Deluxe (lecture seule).
- **getUsdxLog()** :200 — Journal de la dernière session d'UltraStar Deluxe.
- **getPlaylists()** :203
- **getPlaylistEntries()** :220 — Éditeur : toutes les lignes d'une playlist avec leur état (niveau écriture).
- **syncAllPlaylist()** :229 — Crée ou met à jour la playlist de toutes les chansons (all.upl).
- **savePlaylistEntries()** :239 — Éditeur : réécrit le nom et les lignes (sauvegarde avant).
- **addSongToPlaylist()** :252 — Ajoute une chanson à une playlist (niveau écriture).
- **removeSongFromPlaylist()** :261 — Retire une chanson d'une playlist (niveau écriture).
- **facetImageUrl()** :274 — URL de l'image d'une valeur de facette.
- **getSongDetails()** :337
- **updateSongHeaders()** :359 — Modifie des en-têtes d'une chanson (niveau écriture).
- **convertSongToUtf8()** :372 — Convertit le fichier d'une chanson en UTF-8 sans BOM (niveau écriture).
- **repairSongText()** :383 — Répare les caractères mal encodés d'une chanson (« Ã© » → « é »), niveau écriture.
- **migrateSongFormat()** :394 — Passage d'une chanson au format 1.1.0 (niveau écriture), enregistrée en UTF-8 sans BOM.
- **bulkConvertToUtf8()** :423 — Conversion en masse en UTF-8 sans BOM (niveau écriture).
- **bulkMigrateFormat()** :444 — Passage au format 1.1.0 en masse (niveau écriture) : simulation avec `dryRun`, sinon application sur les élém…
- **bulkRename()** :469 — Renommage en masse selon les normes (niveau écriture) : simulation avec `dryRun`, sinon application (au plus …
- **bulkRepairPlaylists()** :526 — Réparation des playlists (niveau écriture) : simulation avec `dryRun`, sinon application.
- **convertSongVideo()** :535 — Conversion de la vidéo en MP4 H.264 (niveau écriture).
- **extractSongAudio()** :545 — Crée le MP3 d'une chanson dont la vidéo sert aussi de musique, et met à jour #AUDIO / #MP3 (niveau écriture).
- **convertSongAudio()** :563 — Convertit la musique d'une chanson en MP3 (niveau écriture) ; `dryRun` : plan seulement.
- **songReplayGain()** :573 — ReplayGain d'une chanson (niveau écriture) : mesure avec ffmpeg (`{ dryRun: true }`, rien n'est écrit), puis …
- **getVideoJob()** :581 — État de la dernière conversion vidéo d'une chanson (niveau écriture).
- **bulkConvertVideos()** :615 — Conversion vidéo en masse (niveau écriture) : simulation avec `{ dryRun: true }`, sinon lancement d'un lot (a…
- **getVideoBatch()** :618
- **stopVideoBatch()** :621
- **bulkExtractAudio()** :640 — Création des MP3 en masse (niveau écriture) : simulation avec `{ dryRun: true }`, sinon lancement d'un lot (a…
- **getAudioBatch()** :643
- **stopAudioBatch()** :646
- **bulkConvertMp3()** :676 — Conversion en MP3 en masse (niveau écriture) : simulation avec `dryRun`, sinon lot lancé en tâche de fond.
- **getMp3Batch()** :679
- **stopMp3Batch()** :682
- **bulkReplayGain()** :710 — ReplayGain en masse (niveau écriture) : simulation avec `{ dryRun: true }`, sinon lancement d'un lot (au plus…
- **getReplayGainBatch()** :713
- **stopReplayGainBatch()** :716
- **searchMusicBrainz()** :746 — Recherche MusicBrainz de la chanson (artiste + titre), niveau écriture.
- **getMusicBrainzSuggestion()** :754 — Valeurs proposées pour l'enregistrement choisi.
- **searchDiscogs()** :771 — Recherche Discogs de la chanson (disques contenant le titre), niveau écriture.
- **getDiscogsSuggestion()** :779 — Valeurs proposées pour le disque Discogs choisi (« master:123 » ou « release:456 »).
- **getSettings()** :792
- **saveSettings()** :799 — Enregistre les préférences (niveau admin) ; la bibliothèque est relue.
- **previewRename()** :841 — Simulation du renommage du dossier d'une chanson (niveau écriture).
- **applyRename()** :852 — Applique le renommage simulé.
- **undoRename()** :860 — Annule un renommage.
- **rescanCatalog()** :866 — Relit tous les fichiers .txt de la bibliothèque (niveau écriture).
- **videoUrl()** :873 — URL du fichier vidéo d'une chanson.
- **audioUrl()** :884 — URL du fichier audio d'une chanson.
- **coverPreviewUrl()** :893 — Aperçu d'une pochette proposée, relayé par le serveur (CSP : images du site seulement).
- **setSongCover()** :903 — Enregistre la pochette choisie (nom selon la norme, ancienne image du même nom sauvegardée) et met à jour #CO…
- COVER_VERSION_KEY :916 — Préfixe des numéros de version de pochette (remplacée sous le même nom).
- **coverUrl()** :924 — URL de la pochette d'une chanson, ou null si elle n'en a pas.

### [public/js/authView.js](../public/js/authView.js)

Connexion par clé d'accès : badge du rôle dans la barre, bouton de déconnexion, fenêtre de connexion.

- ROLE_BADGES :13 — Couleur du badge de chaque rôle.
- **createAuthView()** :26
  - render() :47
    - setState() :103
    - showLogin() :112 — Affiche la fenêtre de connexion (avec éventuellement un message d'erreur).

### [public/js/bulkAudioTool.js](../public/js/bulkAudioTool.js)

Corrections en masse, onglet « Musique » : création du MP3 des chansons dont la vidéo sert aussi de musique (…

- MAX_BATCH :21 — Le serveur accepte au plus 200 chansons par lot.
- POLL_MS :23 — Intervalle de suivi d'un lot (ms).
- codeOf() :26
- songLabel() :29
- **createBulkAudioTool()** :36
  - part() :39
  - nextBatch() :76 — Chansons cochées qui partiront dans le prochain lot.
  - renderRows() :79
  - statusText() :117
  - renderRunning() :134 — Avancement du lot en cours.
  - renderSummary() :153 — Bilan et erreurs du dernier lot terminé.
    - count() :158
  - render() :181
  - simulate() :206 — 1.
  - apply() :223 — 3.
  - poll() :241 — Suivi du lot (continue fenêtre fermée : la grille est rechargée à la fin).

### [public/js/bulkCore.js](../public/js/bulkCore.js)

Logique pure des corrections en masse (sans DOM, testée dans test/public/).

- **BULK_BATCH_SIZE** :8 — Taille des lots envoyés au serveur (le serveur en accepte au plus 200).
- **chunk()** :17 — Découpe une liste en lots.
- **summarizeResults()** :29 — Compte les résultats par statut.

### [public/js/bulkDuplicatesTool.js](../public/js/bulkDuplicatesTool.js)

Onglet « Doublons » des corrections en masse : chansons présentes plusieurs fois dans la bibliothèque (même a…

- COMPARE_ROWS :30 — Lignes du tableau de comparaison : libellé, critère mis en avant (ou null) et texte.
- el() :134
- extension() :142
- songFacts() :149 — Détails d'une chanson qui aident à choisir laquelle garder.
- **createBulkDuplicatesTool()** :177
  - part() :181
  - groupKey() :195
  - compare() :201 — Relit le détail de chaque exemplaire puis calcule le classement.
  - comparisonView() :225 — Tableau côte à côte et recommandation.
  - render() :283
  - refreshGroups() :363 — Recalcule les groupes (chansons déjà chargées : immédiat).

### [public/js/bulkFormatTool.js](../public/js/bulkFormatTool.js)

Onglet « Format 1.1.0 » des corrections en masse (niveau écriture).

- codeOf() :21
- resultMessage() :24
- **createBulkFormatTool()** :35
  - part() :39
  - convertible() :72 — Fichiers convertibles (hors mode relatif, fichier modifié…).
  - label() :75
  - el() :82
  - diffCell() :94 — Diff d'un fichier : lignes retirées (rouge), ajoutées (vert), et encodage.
  - renderRows() :116
  - renderErrors() :149
  - statusText() :162
  - render() :189
  - simulate() :214
  - apply() :231
    - setVisible() :275 — Affiche ou masque l'onglet.

### [public/js/bulkMp3Tool.js](../public/js/bulkMp3Tool.js)

Corrections en masse, onglet « Pas en MP3 » : conversion en MP3 des musiques M4A, OGG, FLAC, WAV… (ou faux MP…

- MAX_BATCH :22 — Le serveur accepte au plus 200 chansons par lot.
- POLL_MS :24 — Intervalle de suivi d'un lot (ms).
- codeOf() :27
- songLabel() :30
- **createBulkMp3Tool()** :37
  - part() :40
  - nextBatch() :80 — Chansons cochées qui partiront dans le prochain lot.
  - renderRows() :83
  - statusText() :126
  - renderRunning() :143 — Avancement du lot en cours.
  - renderSummary() :162 — Bilan et erreurs du dernier lot terminé.
    - count() :167
  - render() :191
  - simulate() :217 — 1.
  - apply() :235 — 3.
  - poll() :253 — Suivi du lot (continue fenêtre fermée : la grille est rechargée à la fin).

### [public/js/bulkPlaylistTool.js](../public/js/bulkPlaylistTool.js)

Onglet « Playlists » des corrections en masse (niveau écriture) : lignes de playlist qui ne correspondent à a…

- AUTO_SCORE :41 — Score à partir duquel la meilleure suggestion est choisie d'office.
- KEEP :43 — Valeurs spéciales du choix.
- REMOVE :44
- OTHER :45
- REPEATS :47 — Ligne répétée : retirer les répétitions, garder la première.
- codeOf() :50
- el() :57
- formatLogDate() :68 — « 2026-11-28 10:00:05 » (heure du PC) → date lisible dans la langue de l'interface.
- songLabel() :75
- **createBulkPlaylistTool()** :87
  - part() :98
  - renderAllSync() :117 — Lien discret « Créer / mettre à jour la playlist de toutes les chansons ».
    - link() :120
  - syncAll() :159
  - keyOf() :214
  - songsByLabel() :217 — Chansons par libellé « Artiste : Titre » (recherche « Autre chanson… »).
  - fillDatalist() :224
  - resolvedChoice() :240 — Chanson choisie pour une ligne : id, null pour retirer, undefined pour ne rien changer.
  - plannedChanges() :249 — Changements à envoyer, par playlist.
  - fixSong() :273 — « Corriger la chanson » : la chanson prend l'écriture de la playlist (artiste et/ou titre), ce qui répare la …
  - entryRow() :303 — Une ligne cassée : texte de la playlist, choix, recherche éventuelle, correction de la chanson.
    - option() :331
  - repeatedRow() :406 — Ligne présente plusieurs fois : retirer les répétitions (la première reste) ou rien.
  - usdxCopiesBlock() :445 — Playlists dont la copie lue par UltraStar Deluxe diffère : à recopier dans son dossier.
  - rejectedBlock() :481 — Lignes refusées par UltraStar Deluxe alors que la chanson existe : lien vers sa fiche.
  - editChooser() :518 — Choix d'une playlist à éditer (toutes, même sans problème).
  - renderList() :539
  - statusText() :569
  - renderErrors() :602
  - render() :621
  - simulate() :640 — Simulation : lignes cassées et suggestions ; choix par défaut = meilleure suggestion sûre.
  - apply() :681
    - open() :718 — Ouvre la fenêtre des corrections en masse sur cet onglet.

### [public/js/bulkRenameTool.js](../public/js/bulkRenameTool.js)

Onglet « Renommage » des corrections en masse (niveau écriture) : dossiers et fichiers des chansons signalées…

- BATCH_SIZE :22 — Renommages par requête (chacun renomme un dossier entier).
- codeOf() :25
- resultMessage() :28
- el() :39
- **createBulkRenameTool()** :51
  - part() :55
  - renamable() :92
  - label() :95
  - changesCell() :101 — Changements d'une chanson : dossier (visible), fichiers et en-têtes (dépliables).
  - renderRows() :139
  - renderErrors() :164
  - statusText() :177
  - render() :209
  - simulate() :239
  - apply() :256
  - undoAll() :296 — Défait le dernier lot, du dernier renommage au premier.

### [public/js/bulkReplayGainTool.js](../public/js/bulkReplayGainTool.js)

Corrections en masse, onglet « ReplayGain » : calcul et écriture du ReplayGain des MP3 qui n'en ont pas (même…

- MAX_BATCH :22 — Le serveur accepte au plus 200 fichiers par lot.
- POLL_MS :24 — Intervalle de suivi d'un lot (ms).
- codeOf() :27
- songLabel() :30
- megabytes() :33 — « 412 Mo ».
- **createBulkReplayGainTool()** :45
  - part() :48
  - nextBatch() :89 — Fichiers cochés qui partiront dans le prochain lot.
  - renderRows() :96
  - statusText() :132
  - renderRunning() :148
  - renderSummary() :168
    - count() :173
  - render() :196
  - simulate() :224
  - apply() :241
  - poll() :262 — Suivi du lot (continue fenêtre fermée : la grille est rechargée à la fin).

### [public/js/bulkTools.js](../public/js/bulkTools.js)

Fenêtre « Corrections en masse » (niveau écriture).

- codeOf() :19
- resultMessage() :25 — Message d'erreur d'un fichier dans le bilan.
- **createBulkTools()** :37
  - part() :40
  - label() :74
  - renderRows() :76
  - renderErrors() :111
  - statusText() :126
  - render() :148
  - simulate() :175 — 1.
  - apply() :192 — 3.

### [public/js/bulkVideoTool.js](../public/js/bulkVideoTool.js)

Corrections en masse, onglet « Vidéos » : conversion en MP4 H.264 par lots.

- MAX_BATCH :20 — Le serveur accepte au plus 200 vidéos par lot.
- POLL_MS :22 — Intervalle de suivi d'un lot (ms).
- codeOf() :25
- megabytes() :31 — « 412 Mo » (taille en mégaoctets, arrondie).
- songLabel() :39
- **createBulkVideoTool()** :46
  - part() :49
  - nextBatch() :90 — Vidéos cochées qui partiront dans le prochain lot.
  - format() :98
  - renderRows() :102
  - statusText() :153
  - renderRunning() :172 — Avancement du lot en cours.
  - renderSummary() :197 — Bilan et erreurs du dernier lot terminé.
    - count() :202
  - render() :229
  - simulate() :264 — 1.
  - apply() :282 — 3.
  - poll() :300 — Suivi du lot (continue fenêtre fermée : la grille est rechargée à la fin).

### [public/js/chipsInput.js](../public/js/chipsInput.js)

Champ à pastilles : une liste de valeurs (éditions, tags…) affichées en pastilles, avec une saisie qui propos…

- **createChipsInput()** :25
  - keyOf() :43
  - render() :45
  - commit() :81 — Ajoute la saisie en cours (plusieurs valeurs possibles, séparées par des virgules).
    - getValues() :124
    - focus() :128

### [public/js/duplicateCompare.js](../public/js/duplicateCompare.js)

Comparaison des exemplaires d'une chanson en double : laquelle garder ? Fonctions pures.

- **MIN_LEAD** :40 — Écart minimal de points pour recommander un exemplaire.
- SIDE_FOLDER :43 — Dossiers de travail ou de rebut : un exemplaire rangé là est moins à garder.
- **isSideFolder()** :50 — L'exemplaire est-il rangé hors de la bibliothèque « normale » ?
- accentCount() :56
- **CRITERIA** :61
- **rankDuplicates()** :114

### [public/js/filtersView.js](../public/js/filtersView.js)

Barre de filtres compacte (adaptée au mobile) : - une recherche, puis une « pastille » par facette (Langue, D…

- ICONS :16
- SEARCH_DEBOUNCE_MS :19 — Délai avant de filtrer pendant la frappe (ms).
- SEARCH_THRESHOLD :21 — Au-delà de ce nombre de valeurs, une recherche est proposée dans la fenêtre.
- FACET_LABEL_KEYS :28 — Clé de traduction du titre de chaque facette.
- IMAGE_FACETS :39 — Facettes dont les tuiles ont une vignette (image ou initiales).
- SHORT_WORD_LENGTH :41 — Un mot court s'affiche en entier dans la vignette (« OTHER »), sinon ses initiales.
- **placeholderText()** :49 — Texte de remplacement d'une vignette sans image : « Breton » → « BR », « Other » → « OTHER », « Alain Souchon…
- valueLabel() :68 — Libellé affiché pour une valeur de facette.
- warningLabel() :78 — Libellé d'un type d'avertissement (« MISSING_HEADER:YEAR » → « En-tête #YEAR manquant »).
- **createFiltersView()** :99
  - emit() :131
  - renderChips() :163
  - createOption() :206
  - warningIconElement() :234
  - createThumbnail() :251 — Vignette d'une tuile : image d'UltraStar, ou initiales si elle n'existe pas.
  - renderModal() :286
    - update() :351 — Met à jour l'affichage (pastilles, fenêtre ouverte) après un changement de critères.
    - isOpen() :359 — Indique si la fenêtre de choix est ouverte.

### [public/js/i18n.js](../public/js/i18n.js)

Internationalisation côté navigateur : chargement des fichiers de langue, traduction du HTML (attributs data-…

- STORAGE_KEY :23
- CHANGE_EVENT :24
- ATTRIBUTE_BINDINGS :25
- loadMessages() :43
- readStoredLanguage() :50
- storeLanguage() :59
- **t()** :73 — Traduit une clé dans la langue courante.
- **getLanguage()** :78
- **applyTranslations()** :86 — Applique les traductions à tous les éléments marqués sous `root`.
- **setLanguage()** :101 — Change la langue, la mémorise et retraduit la page.
- **onLanguageChange()** :117 — Exécute `callback` à chaque changement de langue (pour retraduire le contenu dynamique).
- **initI18n()** :124 — Initialise l'i18n : anglais en repli, puis langue enregistrée ou du navigateur.

### [public/js/i18nCore.js](../public/js/i18nCore.js)

Cœur de l'internationalisation : fonctions pures, sans DOM ni réseau.

- **SUPPORTED_LANGUAGES** :9 — Langues disponibles.
- **DEFAULT_LANGUAGE** :12 — Langue native de l'application, utilisée en dernier recours.
- **LANGUAGE_NAMES** :15 — Nom de chaque langue dans sa propre langue (affiché dans le sélecteur, jamais traduit).
- **matchLanguage()** :27 — Ramène une étiquette de langue (« fr-FR », « EN_us ») à une langue supportée, ou null.
- **resolveLanguage()** :43 — Choisit la langue à utiliser.
- **lookup()** :64 — Cherche une clé pointée (« status.ok ») dans un arbre de traductions.
- **interpolate()** :80 — Remplace les variables `{nom}` d'un texte.
- **translate()** :99 — Traduit une clé.
- **flattenKeys()** :120 — Liste toutes les clés finales d'un arbre (« status.ok », « songs.count.one »…).

### [public/js/languageSelector.js](../public/js/languageSelector.js)

Sélecteur de langue de la barre de navigation.

- **initLanguageSelector()** :12 — Remplit le <select> avec les langues disponibles et branche le changement.

### [public/js/main.js](../public/js/main.js)

Point d'entrée du navigateur : assemble i18n, état du serveur, filtres et grille.

- byId() :56
- ROLE_ORDER :73 — Niveaux d'accès, du plus faible au plus fort (comme côté serveur).
- renderPlayerBar() :79 — Met à jour la barre de lecture (avec l'état du bouton vidéo).
  - onChange() :87
  - onToggle() :95
  - onToggleVideo() :102
  - onPreview() :113
  - onInfo() :117
    - onChange() :126
- errorCodeOf() :160 — Code d'erreur traduisible d'une exception.
- renderStatus() :165 — Affiche l'état du serveur dans la langue courante.
- syncUrl() :183 — Garde les critères dans l'URL : un rechargement ou un favori conserve les filtres.
- applyFilters() :189 — Filtre, trie et affiche les chansons.
- checkServer() :216
- loadCatalog() :227
- loadUltrastar() :252 — Lit Ultrastar.db et Error.log (ULTRASTAR_DIR) : chaque chanson reçoit son nombre de passages et son meilleur …
  - lineKey() :269
- logAndNull() :293
- loadPlaylists() :302 — Charge les playlists et indique à chaque chanson celles qui la contiennent (facette « Playlists »).
- linkSongsToPlaylists() :316 — Indique à chaque chanson les playlists qui la contiennent (facette « Playlists »).
- renderPlaylistAlert() :331 — Pastille « ⚠ n » à côté du filtre Playlists : lignes de playlist sans chanson (niveau écriture) ; un clic ouv…
    - onChanged() :353
- playlistCovers() :366 — Pochettes de la mosaïque d'une playlist (ses premières chansons avec pochette).
- imageUrlFor() :381 — URL de l'image d'une valeur de facette, si UltraStar en fournit une.
- imageKey() :391 — Clé de comparaison des images : sans casse ni accents, « _ » = espace (« Love Song », « LOVE_SONG » et « love…
    - onSongUpdated() :406
    - onRenamed() :420
- suggestionsFor() :432 — Valeurs existantes dans la bibliothèque, proposées lors d'une modification.
    - getSongLabel() :475
    - onOpenSong() :479
  - onOpenSong() :497
  - onEdit() :502
  - onClosed() :521
  - onOpenSong() :533
- loadFacetImages() :582 — Charge la liste des images de catégories (facultatif : sans elle, tuiles avec initiales).
- init() :593

### [public/js/musicBrainzPanel.js](../public/js/musicBrainzPanel.js)

Fenêtre « MusicBrainz · Discogs », ouverte par le bouton à côté du titre « Informations » de la fenêtre info …

- ICONS :41
- SOURCES :46 — Sources : nom affiché, appels d'API et lien vers la fiche.
- SOURCE_KEY :67 — Clé du dernier choix de source (préférence de ce navigateur).
- savedSource() :70
- saveSource() :79
- el() :92
- icon() :100
- button() :116
- errorText() :126
- **createMusicBrainzDialog()** :145
  - close() :187
  - search() :189
  - choose() :206
  - pickedValues() :235 — Valeurs cochées, au format des en-têtes.
  - pickedCover() :256 — Pochette cochée (adresse), ou null.
  - apply() :258
  - checkbox() :305 — Case à cocher avec son libellé.
  - row() :325 — Ligne « champ : valeur actuelle → propositions ».
  - thumbnail() :346 — Miniature d'une pochette.
  - coverProposal() :359 — Pochette actuelle et proposée (case à cocher, dimensions si connues).
  - renderSuggestion() :375
    - identity() :404 — Artiste ou titre : case à cocher seulement si l'écriture diffère.
  - renderCandidates() :485
  - sourceSwitch() :524 — Boutons « MusicBrainz | Discogs » : changer de source relance la recherche.
  - render() :553
    - open() :594 — Ouvre la fenêtre et lance la recherche.
    - refresh() :610 — Retraduit (changement de langue).

### [public/js/namingPreview.js](../public/js/namingPreview.js)

Aperçu d'un modèle de nommage dans les préférences (sans DOM, testé dans test/public/).

- **PREVIEW_SONG** :10 — Chanson d'exemple des aperçus.
- **PREVIEW_EXTENSIONS** :13 — Extension montrée dans l'aperçu de chaque élément.
- **previewName()** :32 — Nom produit par un modèle pour une chanson.
- **hasPlaceholder()** :45 — Le modèle contient-il au moins {artist} ou {title} ? (contrôle rapide ; le serveur valide)

### [public/js/playerBar.js](../public/js/playerBar.js)

Barre de lecture en bas de l'écran (affichée seulement pendant une preview).

- PLACEHOLDER_COVER :10
- **createPlayerBar()** :23
  - canSeek() :48
  - pointerPosition() :54
  - renderPosition() :58 — Affiche la position (réelle, ou celle du glisser en cours).
    - render() :129

### [public/js/playlistCovers.js](../public/js/playlistCovers.js)

Vignette « mosaïque » d'une playlist : pochettes de ses premières chansons, choisies sans DOM (fonction pure,…

- **MOSAIC_SIZE** :9 — Nombre de pochettes d'une mosaïque (2 × 2).
- **pickMosaicSongs()** :22 — Chansons dont la pochette illustre la playlist : les premières de la playlist qui ont une pochette, une seule…

### [public/js/playlistEditor.js](../public/js/playlistEditor.js)

Éditeur de playlist (niveau écriture) : toutes les lignes d'un .upl, dans l'ordre, avec leur état comme Ultra…

- ICONS :24
- PAGE :26 — Lignes affichées à la fois (une playlist peut contenir toute la bibliothèque).
- SEPARATOR :27
- codeOf() :30
- el() :37
- icon() :45
- looseKey() :56 — Clé souple (outil) : casse, accents et espaces ignorés.
- exactKey() :64 — Clé exacte (UltraStar Deluxe) : casse ignorée seulement.
- label() :67
- parseLine() :74 — « Artiste : Titre » → ligne, ou null si le texte n'est pas une ligne valide.
- **createPlaylistEditor()** :89
  - part() :91
  - indexSongs() :134
  - statusOf() :156 — État d'une ligne (même règle que le serveur).
  - makeEntry() :168
  - fixLine() :175 — Corrige l'écriture d'une ligne : elle prend celle de la chanson, ou est retirée si une autre ligne a déjà cet…
    - keyOf() :179
  - changed() :189 — Une modification annule le bilan affiché (il faut le refaire).
  - visible() :196 — Lignes visibles selon le filtre et la recherche, avec leur position réelle.
  - row() :212
    - tool() :258
    - move() :271
  - render() :292
  - body() :343
  - check() :350 — 1.
  - save() :371 — 2.
  - load() :393
    - open() :455 — Ouvre l'éditeur sur une playlist.
    - refresh() :476 — Retraduit la fenêtre ouverte.

### [public/js/playlistMenu.js](../public/js/playlistMenu.js)

Menu « Playlists » de la barre de lecture : les playlists de la bibliothèque, cochées pour celles qui contien…

- errorText() :16
- el() :28
- **createPlaylistMenu()** :43
  - change() :55
  - render() :73
    - setVisible() :136 — Affiche le bouton seulement si des playlists sont configurées.
    - refresh() :141 — Retraduit / met à jour le menu s'il est ouvert.

### [public/js/preferencesView.js](../public/js/preferencesView.js)

Préférences (niveau admin) : le menu ⚙ propose deux entrées, chacune ouvre la fenêtre sur sa partie (l'autre …

- SECTIONS :28 — Parties de la fenêtre : titre et icône.
- warningLabel() :38 — Libellé d'un type d'avertissement réglable (« MISSING_HEADER:YEAR » → « En-tête #YEAR… »).
- ALWAYS_BACKED_UP :46 — Sauvegardes : toujours faites (non modifiables), puis réglables.
- BACKUP_KINDS :47
- KINDS :54 — Éléments, dans l'ordre d'affichage.
- el() :71
- **createPreferencesView()** :83
  - renderStatus() :111
  - render() :119
      - update() :186
  - renderBackups() :214 — Tableau « action → sauvegarde » : interrupteur par action réglable.
    - row() :230
  - renderWarnings() :280 — Tableau « avertissement → détecter » (ordre et liste donnés par le serveur).
  - load() :330
  - save() :348
    - open() :392 — Ouvre la fenêtre sur une partie (entrées du menu ⚙).

### [public/js/previewCore.js](../public/js/previewCore.js)

Calculs de la preview audio : fonctions pures, testables sans navigateur.

- **PREVIEW_LENGTH_S** :8 — Durée d'une preview, en secondes.
- **FADE_OUT_S** :10 — Durée du fondu de fin, en secondes.
- **FALLBACK_START_RATIO** :12 — Sans début connu, la preview démarre à cette fraction de la chanson.
- END_MARGIN_S :14 — Marge minimale avant la fin du fichier pour démarrer une preview.
- **previewWindow()** :23 — Fenêtre de lecture de la preview.
- **fadeFactor()** :38 — Coefficient de volume (0 à 1) pour le fondu de fin.
- **songFraction()** :50 — Fraction (0 à 1) d'une position dans la chanson entière ; 0 si la durée est inconnue.
- **formatTime()** :60 — Formate une durée en « m:ss » (ou « h:mm:ss » au-delà d'une heure).
- **seekWindow()** :75 — Nouvel extrait après un déplacement dans la chanson : 30 s à partir de la position choisie.
- **positionFromPointer()** :87 — Position (s) correspondant à un point de la barre.
- **VIDEO_SYNC_TOLERANCE_S** :93 — Écart toléré entre la vidéo et la musique avant de recaler la vidéo (s).
- VIDEO_MIME_TYPES :96 — Formats vidéo lisibles par les navigateurs (les .avi, .mkv, .mpg, .flv ne le sont pas).
- **videoMimeType()** :108 — Type MIME d'un fichier vidéo lisible par un navigateur, ou null.
- **videoTimeFor()** :120 — Position dans la vidéo pour une position dans la musique, comme UltraStar Deluxe : vidéo = musique + #VIDEOGA…
- **needsVideoResync()** :130 — Indique s'il faut recaler la vidéo sur la musique.

### [public/js/previewPlayer.js](../public/js/previewPlayer.js)

Lecteur de preview : un seul élément <audio> pour toute la page.

- VOLUME_KEY :10
- DEFAULT_VOLUME :11
- readVolume() :28
- **createPreviewPlayer()** :44
  - update() :60
  - stop() :65
  - play() :82
    - toggle() :140 — Lance la preview, ou met en pause / reprend si c'est déjà cette chanson.
    - seek() :157 — Se déplace dans la chanson : un nouvel extrait de 30 s démarre à cette position.
    - setVolume() :170
    - getState() :182

### [public/js/renameDialog.js](../public/js/renameDialog.js)

Fenêtre « Renommer selon la norme », ouverte depuis l'avertissement de nommage de la fenêtre info (niveau écr…

- ICONS :21
- VALIDATE_DELAY_MS :23 — Délai avant de revalider une saisie (ms).
- KIND_ICONS :25 — Icône de chaque élément.
- el() :43
- icon() :54
- button() :70
- errorText() :80
- kindLabel() :88
- statusOf() :99 — Statut affiché d'une ligne : libellé et classe de la pastille.
- **createRenameDialog()** :115
  - simulate() :163 — Relance la simulation avec les noms saisis.
  - typed() :192 — Nouvelle saisie d'un nom : simulation relancée après une courte pause.
  - row() :206 — Ligne du tableau pour un élément.
  - update() :248 — Statuts, conflits et effet sur les .txt, d'après la dernière simulation.
  - txtChanges() :270 — Effet sur chaque .txt : nouveau nom et en-têtes modifiés.
  - footerButtons() :310 — Boutons du bas selon l'état.
  - render() :354
  - stopPlayback() :429 — Arrête la lecture avant d'écrire (un échec ici n'empêche pas le renommage).
  - applyPlan() :437
  - undo() :467
    - open() :488 — Ouvre la fenêtre pour une chanson : simulation immédiate.
    - refresh() :504 — Retraduit la fenêtre ouverte après un changement de langue.

### [public/js/songDetails.js](../public/js/songDetails.js)

Fenêtre « info » d'une chanson : pochette, informations, synchronisation, fichiers, avertissements et autres …

- ICONS :34
- PLACEHOLDER_COVER :35
- SHOWN_HEADERS :38 — En-têtes déjà présentés ailleurs dans la fenêtre (le reste va dans « Autres en-têtes »).
- ENCODING_WARNINGS :75 — Avertissements corrigeables par une conversion en UTF-8.
- VIDEO_WARNINGS :77 — Avertissements corrigés par la conversion vidéo.
- VIDEO_POLL_MS :79 — Intervalle de suivi d'une conversion vidéo (ms).
- CODEC_LABELS :81 — Noms lisibles des codecs vidéo.
- videoFormat() :93 — « MP4 · H.264 », « AVI · MPEG-4 Part 2 »…
- EDIT_LABELS :100
- FILE_FIELDS :125 — Fichiers : choix dans une liste des fichiers du dossier (bon type).
- TIMING_FIELDS :127 — Synchronisation : saisie d'un nombre, valeur brute de l'en-tête (unité dans le libellé).
- SINGLE_VALUE_FIELDS :138 — Champs à une seule valeur : saisie simple au lieu des pastilles.
- IDENTITY_FIELDS :140 — Artiste et titre : aussi appliqués aux autres .txt du dossier et aux playlists.
- **propagationText()** :147 — Phrase « aussi mis à jour : … » après un changement d'artiste ou de titre ('' sinon).
- el() :169
- icon() :182 — Icône du sprite Bootstrap Icons.
- copyText() :199 — Copie un texte dans le presse-papiers.
- number() :230
- time() :239
- **createSongDetailsView()** :262
  - openRename() :374 — Ferme la fenêtre info puis ouvre la fenêtre de renommage.
  - openMusicBrainz() :382 — Ferme la fenêtre info puis ouvre la fenêtre MusicBrainz.
  - section() :410 — Section avec titre et liste de lignes « libellé : valeur ».
  - chips() :435 — Pastilles de valeurs (avec l'image de la catégorie quand elle existe).
  - fileState() :462 — État d'un fichier référencé : présent, manquant, ou non renseigné.
  - renderHeader() :481
  - messageBlock() :505 — Bandeau de message (succès, erreur, information) en haut de la fenêtre.
  - headerLabel() :516 — Libellé d'un en-tête modifiable.
  - namingItem() :523 — Avertissement de nommage regroupé : détail de chaque nom, puis bouton de renommage.
  - convertButton() :549
  - convertEncoding() :563 — Convertit le fichier en UTF-8 sans BOM (sauvegarde datée côté serveur).
  - repairBlock() :591 — Bloc sous l'avertissement ENCODING_MOJIBAKE.
    - action() :594
  - previewTextRepair() :633 — 1.
  - applyTextRepair() :653 — 2.
  - formatBlock() :683 — Bloc sous l'avertissement FORMAT_OUTDATED : « Voir la conversion », puis aperçu des lignes d'en-tête modifiée…
    - action() :686
  - previewFormatMigration() :731 — 1.
  - applyFormatMigration() :751 — 2.
  - renameButton() :780 — Bouton « Renommer » à droite du titre « Fichiers » (niveau écriture) : toujours présent, pour renommer à la m…
  - musicBrainzButton() :794 — Bouton « MusicBrainz » à droite du titre « Informations » (niveau écriture).
  - replayGainBlock() :813 — Bloc sous l'avertissement REPLAYGAIN_MISSING.
    - action() :820
  - measureReplayGain() :861 — 1.
  - writeReplayGain() :877 — 2.
  - audioBlock() :909 — Bloc sous l'avertissement VIDEO_IS_AUDIO : bouton, puis confirmation.
  - audioConversionBlock() :961 — Bloc sous l'avertissement AUDIO_NOT_MP3 : bouton, puis confirmation.
  - proposeAudioConversion() :1016 — 1.
  - convertAudio() :1036 — 2.
  - proposeAudioExtraction() :1064 — 1.
  - extractAudio() :1084 — 2.
  - videoRunning() :1116 — Conversion de la chanson affichée, en cours ?
  - videoProgressText() :1119 — Texte de progression (« Conversion… 42 % »).
  - videoBlock() :1127 — Bloc sous l'avertissement vidéo : bouton, confirmation ou progression.
  - proposeVideoConversion() :1194 — 1.
  - startVideoConversion() :1214 — 2.
  - pollVideoJob() :1235 — Relit l'état de la conversion ; continue même fenêtre fermée pour mettre la grille à jour.
  - updateVideoProgress() :1256 — Met à jour seulement la barre (pas de re-rendu : une saisie en cours est préservée).
  - videoJobFinished() :1267
  - errorText() :1306 — Traduit une erreur d'API en message.
  - valuesOf() :1319 — Valeurs actuelles d'un en-tête modifiable.
    - one() :1321
  - startEdit() :1356 — Passe un champ en modification (double-clic ou crayon).
  - cancelEdit() :1364
  - editableValue() :1376 — Valeur d'une ligne modifiable : double-clic ou crayon pour la modifier sur place.
  - renderInlineEditor() :1406 — Champ à pastilles en place, avec ✓ (enregistrer) et ✕ (annuler).
  - createFileSelect() :1458 — Choix d'un fichier du dossier (musique, vidéo, pochette, fond) ; « aucun » retire l'en-tête (sauf pour la mus…
    - option() :1467
    - getValues() :1486
  - createSingleInput() :1510 — Saisie simple (année, nom d'un chanteur) : Entrée = enregistrer, Échap = annuler.
    - getValues() :1526
  - saveEdit() :1552 — Enregistre un champ : sauvegarde datée + écriture côté serveur, puis réaffichage.
  - replayGainText() :1605 — « Piste −10,27 dB · crête 1,208 · Album … » (tags ReplayGain du fichier audio).
    - db() :1608
    - part() :1610
  - videoRows() :1637 — Lignes « Format vidéo » et « Résolution » de la section Fichiers.
  - renderBody() :1661
    - medleyBeat() :1707 — Beat du medley : « 0:42 (beat 395) ».
  - folderValue() :1894 — Dossier de la chanson, avec un bouton qui copie son chemin absolu (niveau écriture).
  - ultrastarSection() :1925 — Partie « UltraStar Deluxe » : nombre de passages et meilleurs scores (Ultrastar.db).
  - openDetails() :1949 — Ouvre la fenêtre pour une chanson (le détail arrive ensuite du serveur).
    - refresh() :2001 — Retraduit la fenêtre ouverte après un changement de langue.

### [public/js/songDuplicates.js](../public/js/songDuplicates.js)

Chansons en double dans la bibliothèque : même artiste et même titre, en comparaison souple (casse, accents, …

- **duplicateKey()** :20 — Clé de doublon d'une chanson, ou null sans artiste ni titre.
  - clean() :22
- **findDuplicateSongs()** :40 — Groupes de chansons en double, triés par artiste puis titre ; dans un groupe, les chansons sont triées par do…

### [public/js/songFilters.js](../public/js/songFilters.js)

Filtrage, facettes et tri des chansons côté navigateur : fonctions pures, sans DOM.

- **FACET_KEYS** :42
- **SORT_KEYS** :53
- **defaultCriteria()** :64
- NUMERIC_FACETS :80 — Facettes numériques : triées par valeur décroissante plutôt que par nombre de chansons.
- ALPHABETICAL_FACETS :82 — Facettes triées par ordre alphabétique (trop de valeurs pour un tri par popularité).
- **normalizeText()** :89 — Texte de comparaison : minuscules, sans accents, espaces réduits.
- **ANY_WARNING** :99 — Valeur de la facette « warning » qui retient toute chanson ayant un avertissement.
- WARNING_TYPE_PARAMS :101 — Avertissements dont le type précise un paramètre (« MISSING_HEADER:YEAR »…).
- **NAMING_WARNING** :108 — Type unique regroupant tous les avertissements de nommage (NAMING_FOLDER, NAMING_TXT…).
- **warningType()** :117 — Type d'un avertissement, pour le filtre : son code, précisé pour certains (« MISSING_HEADER:YEAR », « MISSING…
- **warningMessageKey()** :130 — Clé de traduction du message d'un avertissement.
- warningTypes() :142 — Types d'avertissement d'une chanson, plus « * » si elle en a au moins un.
- **facetValues()** :153 — Valeurs d'une chanson pour une facette.
- matchesFacet() :180
- **matchesCriteria()** :193 — Indique si une chanson correspond aux critères.
- **filterSongs()** :208
- **facetOptions()** :223 — Valeurs d'une facette avec leur nombre de chansons.
- **toggleFacetValue()** :262 — Ajoute ou retire une valeur d'une facette (renvoie de nouveaux critères).
- **sortSongs()** :278 — Trie une copie de la liste.
  - byArtist() :281
  - byTitle() :283
- **criteriaFromParams()** :315 — Lit les critères depuis l'URL.
  - list() :319
- **criteriaToParams()** :353 — Écrit les critères dans des paramètres d'URL (seulement ceux qui diffèrent du défaut).
- **hasActiveFilter()** :369 — Indique si au moins un filtre est actif (le tri n'est pas un filtre).

### [public/js/songGrid.js](../public/js/songGrid.js)

Grille des chansons (cartes avec pochette), affichée par pages au fil du défilement pour rester fluide avec d…

- PAGE_SIZE :12 — Nombre de cartes ajoutées à chaque page.
- PRELOAD_MARGIN :14 — Distance avant le bas de page à partir de laquelle on charge la suite.
- PLACEHOLDER_COVER :15
- VIDEO_ICON :17 — Icône « vidéo » d'UltraStar-Manager (voir public/img/vendor/ultrastar-manager/README.md).
- warningText() :27 — Texte traduit d'un avertissement, avec repli sur le message anglais du serveur.
- badge() :38
- **createSongGrid()** :56
  - applyPlayback() :68 — Met à jour le bouton et le style d'une carte selon l'état de lecture.
  - createCard() :98
  - renderNextPage() :159
  - showMessage() :180
    - render() :192 — Affiche une nouvelle liste (repart du haut).
    - setPlayback() :208 — Reflète l'état du lecteur sur les cartes affichées.
    - showError() :219

### [public/js/sourceLogos.js](../public/js/sourceLogos.js)

Logo d'une source d'informations en ligne (MusicBrainz, Discogs).

- ICONS :12
- FALLBACK_ICONS :17 — Icône de remplacement par source.
- fallbackIcon() :26
- **sourceLogo()** :41 — Logo de la source (image décorative : le nom est donné par le texte ou l'aria-label).

### [public/js/usdxLogView.js](../public/js/usdxLogView.js)

Fenêtre « Journal d'UltraStar Deluxe » : - avertissements et erreurs de la dernière session (Error.log), avec…

- LEVEL_CLASSES :18 — Couleur du badge par niveau.
- el() :30
- formatLogTime() :42 — « 2026-11-27 19:01:57 » (heure locale du PC d'UltraStar) → date lisible.
- **createUsdxLogView()** :55
  - renderButton() :65
  - logPart() :77
  - statsPart() :134
  - render() :161
    - update() :174 — Met à jour les données (après chargement du catalogue).
    - refresh() :182 — Retraduit la fenêtre ouverte après un changement de langue.

### [public/js/videoPanel.js](../public/js/videoPanel.js)

Fenêtre vidéo au-dessus de la barre de lecture : la vidéo de la chanson est jouée **sans le son** et suit la …

- ENABLED_KEY :15
- readEnabled() :21
- **createVideoPanel()** :32
  - hasPlayableVideo() :55 — La chanson a-t-elle une vidéo que ce navigateur peut lire ?
  - hide() :61
  - unload() :66
  - align() :75 — Cale la vidéo sur la position de la musique.
    - sync() :102 — Suit l'état du lecteur (appelé à chaque changement).
    - toggle() :132 — Affiche / masque la vidéo (choix mémorisé).
    - setEnabled() :140 — Active ou désactive les vidéos (choix mémorisé).

### [public/js/warningIcons.js](../public/js/warningIcons.js)

Icône (Bootstrap Icons, sprite icons.svg) de chaque type d'avertissement, pour la liste du filtre « Avertisse…

- **DEFAULT_WARNING_ICON** :10 — Icône par défaut, et celle de « Tous les avertissements ».
- ICON_BY_CODE :13 — Icône par code d'avertissement.
- ICON_BY_HEADER :34 — En-têtes manquants avec leur propre icône (les mêmes que les filtres Année et Langue).
- **warningIcon()** :46 — Icône d'un type d'avertissement : code seul (« MISSING_END »), code précisé (« MISSING_HEADER:YEAR ») ou caté…

## scripts

### [scripts/codeMap.js](../scripts/codeMap.js)

Génère docs/CARTOGRAPHIE.md : l'index des modules, classes, fonctions et routes, avec leurs numéros de ligne.

- ROOT :13
- SOURCE_DIRS :14
- OUTPUT :15
- MAX_SUMMARY :16
- DECLARATIONS :19 — Déclarations reconnues : indentation, mot-clé `export`, nature, nom.
- **summarize()** :51 — Première phrase d'un bloc de commentaire (sans les étiquettes JSDoc).
- commentAbove() :70 — Commentaire collé au-dessus de la ligne `index` (chaîne vide s'il n'y en a pas).
- **extractSymbols()** :86 — Symboles déclarés dans un module.
- **moduleSummary()** :106 — Description du module : le commentaire qui porte l'étiquette `@module`.
- **extractRoutes()** :116 — Routes déclarées par `router.<verbe>('/chemin', …, contrôleur)`.
- **renderModule()** :142 — Section Markdown d'un module.
- listSources() :159 — Fichiers .js d'un dossier (récursif), triés.
- readSource() :168
- main() :171 — Construit la cartographie complète et l'écrit dans docs/.

## test/helpers

### [test/helpers/fakeFfmpeg.js](../test/helpers/fakeFfmpeg.js)

Faux ffmpeg pour les tests : écrit un petit MP4 H.264 synthétique au lieu de convertir.

- **FAKE_MP3** :11 — Faux MP3 produit par l'extraction (en-tête ID3 + données).
- **createFakeFfmpeg()** :20
    - convertToH264() :27
    - analyzeReplayGain() :37
    - extractAudioToMp3() :43
- **waitFor()** :55 — Attend qu'une condition soit vraie (tâche de fond).

### [test/helpers/httpClient.js](../test/helpers/httpClient.js)

- **request()** :14
- **sessionCookie()** :57 — Valeur « nom=valeur » du cookie de session posé par une réponse.
  - cookie() :58

### [test/helpers/mp4.js](../test/helpers/mp4.js)

Fabrique de petits fichiers MP4 synthétiques (seulement les boîtes utiles aux tests).

- **box()** :12
- **track()** :24 — Piste d'un type donné (« vide », « soun ») avec une entrée stsd.
- **mp4File()** :44 — Fichier MP4 complet : ftyp, puis mdat (données) et moov dans l'ordre demandé.
- **H264_720P()** :52 — MP4 H.264 1280×720 avec une piste audio avant la vidéo.

### [test/helpers/musicBrainzSamples.js](../test/helpers/musicBrainzSamples.js)

Réponses MusicBrainz d'exemple (structure de l'API JSON /ws/2, contenu inventé et réduit).

- **RECORDING_ID** :7
- **LIVE_ID** :8
- **ARTIST_ID** :9
- **RELEASE_GROUP_ID** :10
- **SEARCH** :13 — GET /ws/2/recording?query=…
- **RECORDING** :54 — GET /ws/2/recording/{id}?inc=releases+genres+artist-credits
- **RELEASE_GROUP** :70 — GET /ws/2/release-group/{id}?inc=genres
- **ARTIST** :79 — GET /ws/2/artist/{id}?inc=genres
- **fakeMusicBrainzFetch()** :91 — Faux `fetch` qui répond selon l'URL et garde la trace des appels.

### [test/helpers/songLibrary.js](../test/helpers/songLibrary.js)

- **createSongLibrary()** :14
- **songTxt()** :29 — Contenu minimal d'un fichier chanson.
- **SAMPLE_LIBRARY** :35 — Bibliothèque de référence utilisée par les tests du catalogue et de l'API.
