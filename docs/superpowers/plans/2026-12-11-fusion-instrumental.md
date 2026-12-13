# Fusion des `.txt` instrumentaux — plan de réalisation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal :** onglet « Instrumentaux » des corrections en masse qui ajoute `#INSTRUMENTAL` au `.txt`
normal et efface (après sauvegarde) le `.txt` instru dont les notes sont identiques.

**Architecture :** détection et comparaison en fonctions pures (`src/parsers/instrumentalMerge.js`),
service disque (`src/services/instrumentalMergeService.js`) qui s'appuie sur l'éditeur de
chansons et `fileWriter.js`, route admin `POST /api/bulk/merge-instrumental` (simulation puis
application), onglet frontend sur le modèle de `bulkFormatTool.js`.

**Tech Stack :** Node ≥ 22.9, Express 5, `node:test`, Bootstrap 5, modules ES sans build.

**Spec :** `docs/superpowers/specs/2026-12-11-fusion-instrumental-design.md`

## Global Constraints

- Commentaires, JSDoc et noms de tests en français ; noms de code en anglais ; `// @ts-check` en tête.
- Écriture ET suppression via `src/services/fileWriter.js` : sauvegarde datée dans `BACKUP_DIR`, jamais de `.bak` dans la bibliothèque.
- Le `.txt` normal ne change que par l'ajout de la ligne `#INSTRUMENTAL:<fichier>` ; encodage et fins de ligne d'origine conservés.
- Le MP3 instru et les autres médias ne sont jamais touchés.
- Route en `requireRole('admin')`, simulation (`dryRun: true`) puis application, 409 `SONG_CHANGED` si un des deux `.txt` a changé.
- Aucune dépendance npm. Aucun texte d'interface en dur : clés dans `public/locales/en.json` puis `fr.json`.
- DOM en `createElement` / `textContent` (noms de fichiers venant de la bibliothèque), pas de style en ligne.
- Ne jamais écrire dans `samplesongs/` ni dans la vraie bibliothèque ; tests en `fs.mkdtemp`.
- Fin de tâche : `npm run lint` et `npm test` passent.

## Review Focus

1. **Corps identique mais `E` suivi de texte, lignes vides ou fins de ligne différentes (CRLF d'un côté, LF de l'autre)** → toujours considérés identiques (test en Task 1).
2. **Différence de séparateur décimal du BPM (`314.42` / `314,42`)** → BPM égaux, pas de `TIMING_DIFFER` (test en Task 1).
3. **`.txt` normal en Windows-1252 et nom du MP3 instru avec un caractère non encodable** → erreur `UNENCODABLE_CHARACTER` pour cette paire, rien effacé (test en Task 3).
4. **Effacement impossible (fichier verrouillé) après ajout de l'en-tête** → résultat `error`, `.txt` instru intact, simulation suivante = « effacer seulement » (test en Task 3).
5. **Duo : lignes `P1`/`P2` présentes dans un seul des deux fichiers** → `NOTES_DIFFER` (test en Task 1).

---

### Task 1 : Parser pur `instrumentalMerge.js`

**Files :**

- Create : `src/parsers/instrumentalMerge.js`
- Test : `test/parsers/instrumentalMerge.test.js`

**Interfaces :**

- Consumes : `parseUltrastarTxt(text).headers` (clés en majuscules) et `parseNumber(value)` de `src/parsers/ultrastarTxt.js`.
- Produces :

  ```js
  /** @typedef {{ name: string, text: string }} FolderTxt  // nom du .txt + texte décodé */
  /** @typedef {{ beat: number, normal: string, instru: string }} LyricDiff */
  /** @typedef {{ header: string, normal: string | null, instru: string | null }} HeaderDiff */
  /** @typedef {'NO_TARGET' | 'NOTES_DIFFER' | 'TIMING_DIFFER' | 'RELATIVE_MODE' | 'AMBIGUOUS_TARGET'
   *   | 'AUDIO_MISSING' | 'INSTRUMENTAL_CONFLICT'} MergeBlock */
  /** @typedef {{ instruFile: string, targetFile: string | null, audio: string | null,
   *   addsHeader: boolean, lyricDiffs: LyricDiff[], headerDiffs: HeaderDiff[],
   *   blocked?: MergeBlock }} MergePlan */
  export function isInstrumentalTxt(fileName: string, headers: Record<string, string>): boolean
  export function compareSongTexts(normalText: string, instruText: string):
    { isSameNotes: boolean, lyricDiffs: LyricDiff[], headerDiffs: HeaderDiff[], reason?: 'NOTES_DIFFER' | 'TIMING_DIFFER' | 'RELATIVE_MODE' }
  export function planInstrumentalMerges(txts: FolderTxt[], fileNames: string[]): MergePlan[]
  ```

- [ ] **Step 1 : écrire les tests qui échouent**

Construire les textes avec `songTxt()` de `test/helpers/songLibrary.js`. Corps de base
`BODY = 'P1\n: 0 5 9 You\n: 6 5 4  won’t\n- 59\n: 61 3 1  le\nE\n'`.

- `isInstrumentalTxt` : vrai pour `X (instru).txt`, `X (Instrumental).txt`, `X [INSTR].txt` (casse ignorée), pour `#TITLE:Jimmy (Instrumental)` avec un nom neutre, pour `#EDITION:Instrumental` ; faux pour `X (Karaoke).txt` et `X (duet).txt`.
- `compareSongTexts` :
  - corps identiques → `{ isSameNotes: true, lyricDiffs: [] }` ;
  - `' le'` remplacé par `' la'` au beat 61 → `isSameNotes: true`, `lyricDiffs` = `[{ beat: 61, normal: ' le', instru: ' la' }]` (espaces de tête conservés) ;
  - hauteur changée (`: 61 3 2  le`) → `isSameNotes: false, reason: 'NOTES_DIFFER'` ;
  - `P1` absent d'un côté → `reason: 'NOTES_DIFFER'` ;
  - `#BPM:314.42` / `#BPM:314,42` → `isSameNotes: true` ; `#GAP:678` / `#GAP:700` → `reason: 'TIMING_DIFFER'` ;
  - `#RELATIVE:yes` d'un côté → `reason: 'RELATIVE_MODE'` ;
  - CRLF d'un côté, LF de l'autre, lignes vides en plus, texte après `E` → `isSameNotes: true` ;
  - `headerDiffs` : `ARTIST` « Calogero » / « Calogéro » et `END` présent seulement côté normal apparaissent ; `TITLE`, `EDITION`, `MP3`, `AUDIO` n'apparaissent jamais.
- `planInstrumentalMerges` (fileNames = noms présents dans le dossier) :
  - paire simple → `{ instruFile: 'A (instru).txt', targetFile: 'A.txt', audio: 'A (instru).mp3', addsHeader: true }`, sans `blocked` ;
  - audio pris dans `#AUDIO` s'il existe, sinon `#MP3` ; écriture exacte du dossier renvoyée (`#MP3:a (INSTRU).MP3`, fichier `A (instru).mp3` → `audio: 'A (instru).mp3'`) ;
  - audio absent de `fileNames` → `blocked: 'AUDIO_MISSING'` ;
  - `[MULTI]` : `X.txt` (notes différentes), `X [MULTI].txt` et `X [MULTI] (instru).txt` identiques → cible `X [MULTI].txt` ;
  - deux cibles identiques sans nom correspondant → `blocked: 'AMBIGUOUS_TARGET'`, `targetFile: null` ;
  - aucun autre `.txt` → `NO_TARGET` ; voisin aux notes différentes → `NOTES_DIFFER` avec `targetFile` = ce voisin ;
  - cible avec `#INSTRUMENTAL` = même fichier (casse ignorée) → `addsHeader: false`, sans `blocked` ; autre fichier → `INSTRUMENTAL_CONFLICT` ;
  - dossier sans `.txt` instru → `[]`.

- [ ] **Step 2 : lancer les tests, vérifier l'échec**

Run : `node --test test/parsers/instrumentalMerge.test.js`
Expected : FAIL (module introuvable).

- [ ] **Step 3 : implémenter `src/parsers/instrumentalMerge.js`**

Marques en constante `INSTRUMENTAL_MARK = /[([](?:instru|instrumental|instr)[)\]]/i` ;
`IGNORED_HEADER_DIFFS = ['TITLE', 'EDITION', 'MP3', 'AUDIO']`. Corps : lignes après le dernier
en-tête, coupées à `E`, lignes vides retirées ; une note se découpe avec
`/^([:*FRG])\s+(-?\d+)\s+(-?\d+)\s+(-?\d+)\s?(.*)$/` (la syllabe garde ses espaces de tête,
seul l'espace séparateur est retiré) ; les autres lignes (`P1`, `- 59`) se comparent après
`trim`. Nom de cible préféré = nom de l'instru sans la marque et sans les espaces en trop.

- [ ] **Step 4 : lancer les tests, vérifier qu'ils passent**

Run : `node --test test/parsers/instrumentalMerge.test.js`
Expected : PASS.

- [ ] **Step 5 : commit**

```bash
git add src/parsers/instrumentalMerge.js test/parsers/instrumentalMerge.test.js
git commit -m "feat: détection des .txt instrumentaux identiques à la version normale"
```

---

### Task 2 : Suppression sauvegardée et ajout de `#INSTRUMENTAL`

**Files :**

- Modify : `src/services/fileWriter.js` (après `replaceFile`)
- Modify : `src/services/songEditService.js` (après `setAudioFile`, ~l. 545)
- Test : `test/services/fileWriter.test.js`, `test/services/songEditService.test.js`

**Interfaces :**

- Produces :

  ```js
  // fileWriter.js
  export async function deleteFileWithBackup({ file, relativePath, backupDir, retry }):
    Promise<string>  // chemin de la sauvegarde, relatif à backupDir ; retry = { attempts?, delayMs?, rmFn? }
  // songEditService.js (méthode de l'éditeur)
  async setInstrumentalFile(id, { instrumental: string, expectedModifiedAt: number }):
    Promise<{ song: Song, backup: string | null }>
  ```

- [ ] **Step 1 : écrire les tests qui échouent**

- `deleteFileWithBackup sauvegarde puis efface le fichier` : après l'appel, le fichier n'existe plus, la sauvegarde existe sous `backupDir` avec le contenu d'origine, la valeur renvoyée commence par le dossier relatif.
- `deleteFileWithBackup réessaie si le fichier est verrouillé` : `rmFn` qui lève `EBUSY` une fois puis réussit → résolu ; `rmFn` qui lève `EBUSY` à chaque fois (`attempts: 2, delayMs: 1`) → rejet `EBUSY`, fichier toujours présent.
- `setInstrumentalFile ajoute seulement la ligne #INSTRUMENTAL` : fichier Windows-1252 en CRLF (`Été` dans `#ARTIST`) → nouveau contenu = ancien avec `#INSTRUMENTAL:a (instru).mp3\r\n` inséré avant la première note, octets identiques ailleurs ; `backup` non nul.
- `setInstrumentalFile refuse un fichier modifié` : `expectedModifiedAt` décalé → `SongEditError` `SONG_CHANGED`.
- `setInstrumentalFile signale un nom non encodable` : `.txt` Windows-1252, nom `a 😀.mp3` → `SongEditError` `UNENCODABLE_CHARACTER`, fichier intact.

- [ ] **Step 2 : lancer les tests, vérifier l'échec**

Run : `node --test test/services/fileWriter.test.js test/services/songEditService.test.js`
Expected : FAIL sur les nouveaux tests seulement.

- [ ] **Step 3 : implémenter**

`deleteFileWithBackup` : `backupFile()` puis `rm` avec la même boucle de relance que
`renameWithRetry` (`LOCKED_FILE_CODES`, `RENAME_ATTEMPTS`, `RENAME_DELAY_MS`).
`setInstrumentalFile` : sur le modèle de `setVideoFile`, mais via `writeHeaders(song, file,
buffer, { INSTRUMENTAL: instrumental })` (qui gère `UNENCODABLE_CHARACTER`).

- [ ] **Step 4 : lancer les tests, vérifier qu'ils passent**

Run : `node --test test/services/fileWriter.test.js test/services/songEditService.test.js`
Expected : PASS.

- [ ] **Step 5 : commit**

```bash
git add src/services/fileWriter.js src/services/songEditService.js test/services/fileWriter.test.js test/services/songEditService.test.js
git commit -m "feat: suppression sauvegardée d'un fichier et ajout de #INSTRUMENTAL"
```

---

### Task 3 : Service `instrumentalMergeService.js`

**Files :**

- Create : `src/services/instrumentalMergeService.js`
- Test : `test/services/instrumentalMergeService.test.js`

**Interfaces :**

- Consumes : `planInstrumentalMerges`, `isInstrumentalTxt` (Task 1) ; `deleteFileWithBackup`, `editor.setInstrumentalFile` (Task 2) ; `catalog.getSongs()`, `catalog.getSong(id)`, `catalog.resolveSongFolder(song)`, `catalog.replaceFolder(folder, folder)` ; `decodeSongBuffer`, `SongEditError`.
- Produces :

  ```js
  /** @typedef {import('../parsers/instrumentalMerge.js').MergePlan & { id: string,
   *   targetId: string | null, folder: string, modifiedAt: number,
   *   targetModifiedAt: number | null, blocked?: MergeBlock | 'READ_ERROR' }} MergeCandidate */
  export function createInstrumentalMerger({ catalog, editor, backupDir, logger = console }): {
    listCandidates(): Promise<MergeCandidate[]>,
    merge(request: { id: string, expectedModifiedAt: number, targetId: string,
      targetExpectedModifiedAt: number }): Promise<{ backups: string[] }>,
  }
  ```

  `id` = id catalogue du `.txt` instru, `targetId` = id du `.txt` cible. `merge` lève
  `SongEditError` : `SONG_NOT_FOUND` (404), `SONG_CHANGED` (409), ou le code de blocage du plan
  recalculé (409, ex. `NOTES_DIFFER`), ou `TARGET_MISMATCH` (409) si la cible du plan n'est
  plus `targetId`.

- [ ] **Step 1 : écrire les tests qui échouent**

Bibliothèque `createSongLibrary` + `createCatalog` + `createSongEditor` (cf.
`test/routes/bulkFormat.test.js` pour la mise en place), `backupDir` dans le dossier temporaire.

- `liste les paires d’un dossier avec leurs identifiants et dates` : dossier `A/` avec `A.txt`, `A (instru).txt` (paroles différentes au beat 61), `A (instru).mp3` → un candidat avec `id`/`targetId` du catalogue, `modifiedAt`, `targetModifiedAt`, `lyricDiffs.length === 1`.
- `ignore les dossiers sans .txt instru` : dossier `B/` avec un seul `.txt` → aucun candidat.
- `fusionne : #INSTRUMENTAL ajouté, .txt instru sauvegardé puis effacé, MP3 intact` : après `merge` → `A.txt` contient `#INSTRUMENTAL:A (instru).mp3`, `A (instru).txt` n'existe plus, `A (instru).mp3` intact, 2 sauvegardes renvoyées et présentes, `catalog.getSongs()` ne contient plus la chanson instru.
- `refuse si un des deux fichiers a changé` : `targetExpectedModifiedAt` décalé → `SONG_CHANGED`, aucun fichier modifié.
- `refuse une paire devenue non fusionnable` : instru modifié sur disque (hauteur changée) puis catalogue relu → `NOTES_DIFFER`.
- `nom non encodable : erreur, rien effacé` (Review Focus 3) : `A.txt` Windows-1252, MP3 `A 😀 (instru).mp3` → `UNENCODABLE_CHARACTER`, les deux `.txt` intacts.
- `effacement impossible : rejouable en « effacer seulement »` (Review Focus 4) : injecter un `deleteFile` qui échoue (option `deleteFile` de `createInstrumentalMerger`, défaut `deleteFileWithBackup`) → rejet ; `A.txt` a `#INSTRUMENTAL`, `A (instru).txt` présent ; `listCandidates()` renvoie ce candidat avec `addsHeader: false` ; un second `merge` avec le `deleteFile` normal réussit.
- `fichier illisible : bloqué READ_ERROR, journalisé` : `.txt` instru supprimé du disque après chargement du catalogue → candidat `blocked: 'READ_ERROR'`, `logger.warn` appelé.

- [ ] **Step 2 : lancer les tests, vérifier l'échec**

Run : `node --test test/services/instrumentalMergeService.test.js`
Expected : FAIL (module introuvable).

- [ ] **Step 3 : implémenter `src/services/instrumentalMergeService.js`**

Ajouter l'option `deleteFile = deleteFileWithBackup` à la fabrique (injection pour le test).
`listCandidates` : grouper `catalog.getSongs()` par `folder`, ne garder que les dossiers où
`isInstrumentalTxt(song.txtFile, {})` ou le titre porte la marque, lire les `.txt` du dossier
(`readFile` + `decodeSongBuffer`) et `readdir` pour `fileNames`, appeler
`planInstrumentalMerges`, rattacher ids et dates depuis le catalogue (correspondance des noms
de fichiers insensible à la casse). `merge` : relire le dossier, vérifier les deux `mtime`
(tolérance `MTIME_TOLERANCE_MS` de `songEditService.js` — l'exporter), recalculer le plan,
`editor.setInstrumentalFile` si `addsHeader`, puis `deleteFile`, puis
`catalog.replaceFolder(folder, folder)`, journal `logger.info` en anglais.

- [ ] **Step 4 : lancer les tests, vérifier qu'ils passent**

Run : `node --test test/services/instrumentalMergeService.test.js`
Expected : PASS.

- [ ] **Step 5 : commit**

```bash
git add src/services/instrumentalMergeService.js src/services/songEditService.js test/services/instrumentalMergeService.test.js
git commit -m "feat: service de fusion des .txt instrumentaux"
```

---

### Task 4 : Route admin `POST /api/bulk/merge-instrumental`

**Files :**

- Create : `src/controllers/instrumentalController.js` (contrôleur dédié plutôt que `bulkController.js`, qui a déjà 7 paramètres positionnels)
- Modify : `src/app.js` (créer le service après `editor`), `src/routes/api.js` (dépendance + route, section « Corrections en masse »), `public/locales/en.json`, `public/locales/fr.json` (`errors.*`)
- Test : `test/routes/bulkInstrumental.test.js`

**Interfaces :**

- Consumes : `createInstrumentalMerger` (Task 3), `MAX_BULK_ITEMS` de `bulkController.js`.
- Produces :
  - `export function createInstrumentalController(catalog, merger): { merge(req, res) }`
  - `router.post('/bulk/merge-instrumental', requireRole('admin'), instrumentalCtl.merge)`
  - `{ dryRun: true }` → `200 { data: { items: MergeCandidate[] } }`
  - `{ items: [{ id, expectedModifiedAt, targetId, targetExpectedModifiedAt }] }` (1 à 200) → `200 { data: { results: [{ id, status: 'merged' | 'error', code?, backups? }] } }`
  - Corps invalide → `400 INVALID_REQUEST` ; catalogue en chargement → `503 CATALOG_LOADING`.
  - Nouvelles clés `errors.NO_TARGET`, `NOTES_DIFFER`, `TIMING_DIFFER`, `RELATIVE_MODE`, `AMBIGUOUS_TARGET`, `AUDIO_MISSING`, `INSTRUMENTAL_CONFLICT`, `TARGET_MISMATCH`, `READ_ERROR` (celles qui n'existent pas déjà).

- [ ] **Step 1 : écrire les tests qui échouent** (mise en place copiée de `test/routes/bulkFormat.test.js`)

- `simulation : la paire est listée, rien n’est écrit` : 200, un item avec `instruFile`, `targetFile`, `audio` ; fichiers inchangés.
- `application : fusion de la paire cochée` : `results[0].status === 'merged'`, `.txt` instru absent du disque.
- `application : fichier modifié → status error SONG_CHANGED` (200, pas d’exception).
- `corps invalide → 400` : `{}`, `{ items: [] }`, item sans `targetId`, 201 items.
- `sans connexion → 401` : env `{ ADMIN_KEY: 'admin-1234567890', TRUST_LOCALHOST: 'false' }`, sans cookie.
- `niveau écriture → 403` : env `{ WRITE_KEY: 'ecriture-123456', ADMIN_KEY: 'admin-1234567890', TRUST_LOCALHOST: 'false' }`, connexion avec la clé écriture (cf. `test/routes/settings.test.js:88`) ; aucun fichier modifié.
- `test/public/locales.test.js` reste vert (mêmes clés en/fr).

- [ ] **Step 2 : lancer les tests, vérifier l'échec**

Run : `node --test test/routes/bulkInstrumental.test.js`
Expected : FAIL (404 sur la route).

- [ ] **Step 3 : implémenter** contrôleur (validation stricte des 4 champs : chaînes non vides, nombres finis), câblage `app.js` → `createApiRouter` → route, traductions des codes.

- [ ] **Step 4 : lancer les tests, vérifier qu'ils passent**

Run : `node --test test/routes/bulkInstrumental.test.js test/public/locales.test.js`
Expected : PASS.

- [ ] **Step 5 : commit**

```bash
git add src/controllers/instrumentalController.js src/app.js src/routes/api.js public/locales/en.json public/locales/fr.json test/routes/bulkInstrumental.test.js
git commit -m "feat: route admin de fusion des .txt instrumentaux (simulation puis application)"
```

---

### Task 5 : Onglet « Instrumentaux »

**Files :**

- Create : `public/js/bulkInstrumentalTool.js`
- Modify : `public/js/api.js` (à côté de `bulkMigrateFormat`, l. 475), `public/index.html` (bouton d'onglet après `#bulk-tab-format`, panneau après `#bulk-pane-format`), `public/js/main.js` (création à côté de `bulkFormatTool`, visibilité dans `init()` après le calcul des rôles), `public/locales/en.json`, `public/locales/fr.json` (`bulk.instrumental.*`)

**Interfaces :**

- Consumes : la route de Task 4 ; `chunk`, `summarizeResults`, `BULK_BATCH_SIZE` de `bulkCore.js` ; `t`, `onLanguageChange` de `i18n.js`.
- Produces :
  - `export const bulkMergeInstrumental = (body) => postJson('/bulk/merge-instrumental', body);`
  - `export function createBulkInstrumentalTool({ modal, onDone }): { setVisible(isVisible: boolean) }`
  - HTML : `#bulk-tab-instrumental` (`hidden`, icône `music-note-list`), `#bulk-pane-instrumental` avec `data-bulk-tool="instrumental"` et les `data-part` de l'onglet Format (`simulate`, `status`, `progress`, `errors`, `apply`, `list`, `select-all`, `rows`).

- [ ] **Step 1 : implémenter l'onglet**

Textes fixés par la spec : avertissement « #INSTRUMENTAL is a format 1.1.0 header: UltraStar
World Party refuses these files. » / « #INSTRUMENTAL est une balise du format 1.1.0 :
UltraStar World Party refuse ces fichiers. » Par ligne : dossier, `+ #INSTRUMENTAL:<audio> →
<targetFile>` (ou « déjà présent » si `addsHeader` est faux), `− <instruFile>`, syllabes
différentes `beat 784 « le » / « la »`, en-têtes différents (noms seulement), raison traduite
`errors.<blocked>` pour une ligne bloquée (case désactivée). Case cochée par défaut si
`lyricDiffs.length === 0`, décochée sinon. Application par lots `chunk(items,
BULK_BATCH_SIZE)`, bilan `summarizeResults`, `onDone()` à la fin. `setVisible(role === 'admin')`
depuis `main.js`.

- [ ] **Step 2 : vérifier sans la vraie bibliothèque**

Copier dans le scratchpad uniquement les deux `.txt` et les deux `.mp3` du dossier _Jimmy_
(lecture seule de `samplesongs/` ou de la bibliothèque, aucune écriture dedans), lancer
`npm run dev` avec `SONG_DIR` pointé sur cette copie, ouvrir l'onglet en admin : la paire
apparaît, décochée, avec `beat 784 « le » / « la »` et `beat 2899 « le » / « la »` ; cocher,
fusionner : le `.txt` instru disparaît de la copie, `#INSTRUMENTAL` est dans le `(duet).txt`,
deux sauvegardes dans `BACKUP_DIR`. Changer de langue : textes re-rendus.

- [ ] **Step 3 : commit**

```bash
git add public/js/bulkInstrumentalTool.js public/js/api.js public/index.html public/js/main.js public/locales/en.json public/locales/fr.json
git commit -m "feat: onglet « Instrumentaux » des corrections en masse"
```

---

### Task 6 : Finitions

- [ ] **Step 1 :** `npm run map` (nouvelles fonctions dans `docs/CARTOGRAPHIE.md`).
- [ ] **Step 2 :** `npm run lint` → aucune erreur ; sinon `npm run lint:fix` puis relancer.
- [ ] **Step 3 :** `npm test` → tous les tests passent.
- [ ] **Step 4 :** commit `docs: cartographie à jour (fusion des instrumentaux)`.
