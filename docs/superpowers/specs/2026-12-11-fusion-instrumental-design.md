# Fusion des `.txt` instrumentaux — conception

Date : 2026-12-11 · Statut : à valider par Davo

## Intention

Dans la bibliothèque, certaines chansons ont deux `.txt` dans le même dossier : la version
normale et une copie « instru » qui ne diffère que par son `#MP3` (piste instrumentale), son
titre (« … (Instrumental) ») et quelques en-têtes. La norme 1.1.0 prévoit pour cela le tag
`#INSTRUMENTAL` dans le `.txt` unique. Objectif : proposer cette correction en masse :

1. ajouter `#INSTRUMENTAL:<mp3 instru>` dans le `.txt` normal ;
2. effacer le `.txt` instru (après sauvegarde).

Relevé sur la bibliothèque réelle (lecture seule) : 15 `.txt` instru ont un voisin ; ~10 ont
des notes strictement identiques, _Jimmy_ (cas de référence) a les mêmes notes mais 2 syllabes
différentes (« le » / « la ») ; 2 dossiers ont des notes très différentes (Jenifer « Encore et
encore », Les Frangines) ; les dossiers `[MULTI]` ont 3 `.txt` et l'instru correspond au
`[MULTI]`, pas au `.txt` simple.

## Objectifs / non-objectifs / anti-objectifs

- **Objectifs** : détecter les paires, montrer en simulation ce qui change (ligne ajoutée,
  fichier effacé, syllabes différentes), appliquer sur les paires cochées.
- **Non-objectifs** : renommer le MP3 instru en `[INSTR]` (onglet « Renommage » existant) ;
  passer le fichier en 1.1.0 (onglet « Format ») ; réparer les playlists qui citaient la
  chanson instru (onglet « Playlists ») ; ajouter un avertissement dans le catalogue (plus tard,
  éventuellement).
- **Anti-objectifs** (échec même si « ça marche ») : effacer un `.txt` dont les notes ne
  correspondent pas ; effacer sans sauvegarde ; toucher au MP3 instru ou à un autre média ;
  modifier d'autres lignes du `.txt` normal que l'ajout de `#INSTRUMENTAL`.

## Contraintes (CLAUDE.md)

- Écritures et suppression via `src/services/fileWriter.js` : sauvegarde datée dans
  `BACKUP_DIR`, écriture atomique, encodage et fins de ligne d'origine conservés.
- Simulation obligatoire avant application ; 409 si un des deux fichiers a changé depuis.
- Suppression ⇒ niveau **admin** (`requireRole('admin')`), test 401/403.
- Logique de détection = fonctions pures dans `src/parsers/`, testées.
- Aucune dépendance npm ; textes d'interface en `en.json` + `fr.json`.

## Approches envisagées

1. **Onglet « Instrumentaux » dans les corrections en masse** — _retenue par Davo_. Même
   modèle que les onglets Format / ReplayGain ; toutes les paires réglées en une fois.
2. Avertissement catalogue + bouton dans la fenêtre Info — visible au fil de la navigation,
   mais une chanson à la fois et scan du catalogue plus lourd (comparaison des `.txt` voisins).
3. Correction manuelle sans détection — écartée : ne trouve pas les cas.

Définition de « identiques » choisie par Davo : **option B** — mêmes notes (type, beat, durée,
hauteur), les paroles peuvent différer ; les différences sont montrées en simulation.

## Conception

### 1. Parser pur `src/parsers/instrumentalMerge.js`

- `isInstrumentalTxt(fileName, headers)` — _mon choix_ : le nom du `.txt` (sans extension) ou
  `#TITLE` contient une marque `(instru)`, `(instrumental)`, `[instru]`, `[instrumental]`,
  `[INSTR]` (casse ignorée), ou `#EDITION` vaut `Instrumental`. « Karaoke » n'est pas retenu
  (le seul cas trouvé n'a pas de voisin).
- `compareSongTexts(normalText, instruText)` → `{ isSameNotes, lyricDiffs, headerDiffs,
  reason? }` :
  - corps comparé ligne à ligne après `E` ignoré et lignes vides retirées : même suite de
    lignes `P1`/`P2`, `- beat` et notes avec mêmes type, beat, durée, hauteur ;
  - `lyricDiffs` : `[{ beat, normal, instru }]` pour les syllabes différentes (espaces de tête
    conservés, affichées telles quelles) ;
  - `#BPM` et `#GAP` doivent être égaux (valeurs numériques, `,` ou `.`), sinon les notes
    seraient décalées → `reason: 'TIMING_DIFFER'` ;
  - `#RELATIVE:yes` dans l'un des deux → `reason: 'RELATIVE_MODE'` ;
  - `headerDiffs` : en-têtes présents ou différents d'un côté (informatif, ex. `ARTIST`
    « Calogero » / « Calogéro »), hors `TITLE`, `EDITION`, `MP3`, `AUDIO`.
- `planInstrumentalMerges(folderTxts)` — pour un dossier : `[{ name, text, headers }]` →
  liste de plans `{ instruFile, targetFile?, audio?, lyricDiffs, headerDiffs, blocked? }` :
  - cible = un `.txt` non instru du dossier dont les notes correspondent ;
  - plusieurs correspondent → préférer celui dont le nom = nom de l'instru sans la marque
    (`X [MULTI] (instru)` → `X [MULTI]`), sinon `blocked: 'AMBIGUOUS_TARGET'` ;
  - aucun voisin → `NO_TARGET` ; voisins aux notes différentes → `NOTES_DIFFER` (avec le nom
    du plus proche, pour l'affichage) ;
  - audio instru = `#AUDIO` sinon `#MP3` de l'instru ; absent du dossier → `AUDIO_MISSING` ;
  - cible ayant déjà `#INSTRUMENTAL` : même fichier (casse ignorée) → plan « effacer
    seulement » (`addsHeader: false`) ; autre fichier → `INSTRUMENTAL_CONFLICT`.

### 2. Écriture et suppression

- `fileWriter.js` : nouvelle `deleteFileWithBackup({ file, relativePath, backupDir })` —
  `backupFile()` puis `rm`, avec la même relance que `renameWithRetry` sur fichier verrouillé.
  Renvoie le chemin de la sauvegarde.
- `songEditService.js` : nouvelle méthode `setInstrumentalFile(id, file, { expectedModifiedAt })`
  sur le modèle de `setVideoFile` (passe par `writeHeaders`, donc `updateHeaders` +
  encodage d'origine). _Mon choix_ : la ligne est ajoutée là où `updateHeaders` place un
  nouvel en-tête ; `#VERSION` n'est pas ajouté.

### 3. Service `src/services/instrumentalMergeService.js`

- `listCandidates()` (simulation) : regroupe les chansons du catalogue par dossier, ne relit
  que les dossiers contenant un `.txt` instru, lit les `.txt` en Buffer (`decodeSongBuffer`),
  appelle `planInstrumentalMerges`. Fichier illisible → journalisé, plan bloqué `READ_ERROR`.
- `merge({ id, expectedModifiedAt, targetId, targetExpectedModifiedAt })` pour une paire :
  1. vérifie les deux dates (409 `SONG_CHANGED`), recalcule le plan (doit toujours être
     fusionnable, sinon erreur avec le code de blocage) ;
  2. `setInstrumentalFile` sur la cible (sauf « effacer seulement ») ;
  3. `deleteFileWithBackup` du `.txt` instru ;
  4. `catalog.replaceFolder(folder, folder)` pour relire le dossier (l'instru disparaît).
     Ordre volontaire : si l'effacement échoue, la cible a déjà `#INSTRUMENTAL` et une nouvelle
     simulation propose « effacer seulement » — l'opération est rejouable. Le MP3 instru n'est
     jamais touché.

### 4. API

`POST /api/bulk/merge-instrumental` — `requireRole('admin')`, contrôleur `bulkController`.

- `{ dryRun: true }` → `{ data: { items: [{ id, targetId?, folder, instruFile, targetFile?,
  audio?, addsHeader, lyricDiffs, headerDiffs, blocked?, modifiedAt, targetModifiedAt? }] } }`
- `{ items: [{ id, expectedModifiedAt, targetId, targetExpectedModifiedAt }] }` (≤ 200,
  validés strictement) → `{ data: { results: [{ id, status: 'merged' | 'error', code?,
  backups? }] } }`
- Nouveaux codes d'erreur / blocage dans `errors.*` des deux langues.

### 5. Interface `public/js/bulkInstrumentalTool.js`

Nouvel onglet « Instrumentaux » de la fenêtre des corrections en masse, visible au niveau
admin (`data-requires="admin"`), sur le modèle de `bulkFormatTool.js` :

```
Instrumentaux — 12 paires trouvées, 10 fusionnables
⚠ #INSTRUMENTAL est une balise 1.1.0 : UltraStar World Party refuse ces fichiers.
[x] French/Cats on trees feat Calogéro - Jimmy
    + #INSTRUMENTAL:Cats on trees … - Jimmy (instru).mp3   → … Jimmy (duet).txt
    − … Jimmy (instru).txt (sauvegardé puis effacé)
    Paroles différentes : beat 784 « le » / « la » · beat 2899 « le » / « la »
    En-têtes différents : ARTIST, END, TAGS
[ ] French/Jenifer - Encore et encore — notes différentes (non fusionnable)
                                              [Fusionner les paires cochées]
```

Cases cochées par défaut pour les paires sans différence de paroles, décochées sinon _(mon
choix : une différence de paroles demande un regard)_. Application par lots (`chunk`), bilan
`summarizeResults`, catalogue rechargé à la fin. DOM construit en `createElement` /
`textContent` (noms de fichiers issus de la bibliothèque).

### 6. Tests

- `test/parsers/instrumentalMerge.test.js` : identiques ; paroles différentes ; notes
  différentes ; BPM/GAP différents ; relatif ; `[MULTI]` (choix par le nom) ; ambigu ; sans
  voisin ; audio absent ; `#INSTRUMENTAL` déjà présent (même / autre) ; CRLF ; BOM.
- `test/services/fileWriter.test.js` : `deleteFileWithBackup` (sauvegarde puis effacement).
- `test/services/instrumentalMergeService.test.js` (dossier `fs.mkdtemp`) : fusion complète,
  encodage Windows-1252 et CRLF conservés, une seule ligne ajoutée, 409, rejouable après
  échec d'effacement, MP3 intact.
- Route : 401 sans connexion, 403 au niveau écriture, 400 corps invalide.
- `test/public/locales.test.js` couvre les nouvelles clés.

## Laissé au constructeur

Noms exacts des clés i18n et des icônes ; découpage interne des fonctions ; emplacement du
bouton dans l'onglet ; texte exact des messages.
