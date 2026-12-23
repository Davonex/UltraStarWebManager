# Créer l'instrumental avec MVSEP — plan de réalisation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or
> superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`)
> syntax for tracking.

**Goal:** créer la piste instrumentale d'une chanson depuis sa fiche, grâce à l'API de MVSEP.

**Architecture:** un parser pur lit les réponses de MVSEP, un service HTTP parle à l'API, un
service métier fait les contrôles, suit la tâche de fond et enregistre les fichiers. La fiche
affiche un panneau autonome qui interroge le serveur, comme pour la conversion vidéo.

**Tech Stack:** Node ≥ 22.9 (`fetch`, `FormData`, `openAsBlob`), Express 5, modules ES natifs,
`node:test`.

**Spec:** `docs/superpowers/specs/2026-12-23-instrumental-mvsep-design.md`

## Global Constraints

- Aucune nouvelle dépendance npm ; commentaires et JSDoc en français ; `// @ts-check` partout.
- `MVSEP_TOKEN` lu seulement dans `src/config/` ; jamais journalisé ni envoyé au navigateur.
- Envoi : `sep_type=40`, `output_format=0`, `is_demo=0`, fichier nommé `audio.<extension>`.
- Suivi toutes les 20 s, `Retry-After` respecté sur 429, abandon après 60 min.
- Téléchargement en HTTPS depuis `mvsep.com` ou un sous-domaine, redirections comprises.
- Une seule séparation à la fois. Jamais d'écrasement d'un fichier existant.
- Les tests n'appellent jamais MVSEP et n'utilisent que des dossiers temporaires.
- Ne jamais lire ni modifier `.env` ou `.env.example` : l'utilisateur ajoute sa clé lui-même.
- Chaque tâche se termine par `npm run lint` et `npm test` au vert, puis un commit en français.

## Review Focus

1. Le `.txt` est modifié pendant la séparation → la ligne est ajoutée à la version actuelle, sans
   perdre la modification (tâche 3).
2. Coupure réseau passagère pendant le suivi → on réessaie, la séparation payée n'est pas perdue
   (tâche 2).
3. Un fichier `[INSTR]` apparaît pendant la séparation → il n'est pas écrasé (tâche 3).
4. MVSEP renvoie une page HTML ou un fichier vide au lieu d'un MP3 → rien n'est enregistré, aucun
   fichier temporaire ne reste (tâche 3).
5. La fiche affiche une autre chanson quand la tâche se termine → la grille est mise à jour, la
   fiche affichée ne change pas (tâche 5).

---

### Task 1: Lecture des réponses MVSEP

**Files:**

- Create: `src/parsers/mvsep.js`
- Test: `test/parsers/mvsep.test.js`

**Interfaces — Produces:**

- `parseMvsepCreate(json: unknown): { hash: string } | { error: string }`
- `parseMvsepStatus(json: unknown): { state: 'waiting' | 'processing' | 'done' | 'failed' | 'not_found' | 'unknown', position: number | null, message: string | null, files: MvsepFile[] }`
- `MvsepFile` = `{ name: string, url: string }`
- `pickStems(files: MvsepFile[]): { instrumental: MvsepFile | null, vocals: MvsepFile | null }`
- `isMvsepUrl(url: string): boolean`

- [ ] **Step 1 : tests en échec**, un `it` par ligne :

```js
assert.deepEqual(parseMvsepCreate({ success: true, data: { hash: 'h1' } }), { hash: 'h1' });
assert.deepEqual(parseMvsepCreate({ success: false, data: { message: 'No credits' } }), {
  error: 'No credits',
});
assert.equal('error' in parseMvsepCreate('<html>'), true);
// distributing et merging sont regroupés dans « processing »
assert.equal(parseMvsepStatus({ status: 'merging', data: {} }).state, 'processing');
assert.equal(parseMvsepStatus({ status: 'waiting', data: { current_order: 2 } }).position, 2);
assert.deepEqual(
  parseMvsepStatus({
    status: 'done',
    data: { files: [{ url: 'https://de.mvsep.com/a', download: 'x_instrum.mp3' }] },
  }).files,
  [{ name: 'x_instrum.mp3', url: 'https://de.mvsep.com/a' }],
);
assert.equal(parseMvsepStatus(null).state, 'unknown');
// « vocals » et « instrumental » reconnus ; « no_vocals » est l'instrumental
const file = (name) => ({ name, url: `https://mvsep.com/${name}` });
assert.equal(
  pickStems([file('a_vocals.mp3'), file('a_instrum.mp3')]).instrumental?.name,
  'a_instrum.mp3',
);
assert.equal(pickStems([file('a_no_vocals.mp3')]).instrumental?.name, 'a_no_vocals.mp3');
assert.equal(pickStems([file('a_no_vocals.mp3')]).vocals, null);
assert.equal(pickStems([file('mystere.mp3')]).instrumental, null);
assert.equal(isMvsepUrl('https://de2.mvsep.com/f.mp3'), true);
assert.equal(isMvsepUrl('http://mvsep.com/f.mp3'), false);
assert.equal(isMvsepUrl('https://mvsep.com.evil.test/f.mp3'), false);
```

- [ ] **Step 2 :** `node --test test/parsers/mvsep.test.js` → échec (module absent).
- [ ] **Step 3 :** implémenter les quatre fonctions, sans jamais lever d'exception.
- [ ] **Step 4 :** même commande → succès.
- [ ] **Step 5 :** commit `feat: lecture des réponses de l'API MVSEP`.

### Task 2: Client MVSEP et configuration

**Files:**

- Modify: `src/config/index.js` (`mvsepToken: string | null`, même forme que `discogsToken`)
- Create: `src/services/mvsepService.js`
- Test: `test/config/index.test.js`, `test/services/mvsepService.test.js`

**Interfaces:**

- Consumes : tâche 1.
- Produces :
  - `class MvsepError extends Error { code; status }`, codes `MVSEP_NOT_CONFIGURED` (503),
    `MVSEP_UNAUTHORIZED` (502), `MVSEP_UNAVAILABLE` (502), `MVSEP_BUSY` (503),
    `MVSEP_REJECTED` (502), `MVSEP_FAILED` (502), `MVSEP_TIMEOUT` (504),
    `MVSEP_UNEXPECTED_RESULT` (502)
  - `createMvsep({ token, fetch?, pollMs = 20_000, maxWaitMs = 3_600_000, maxBytes = 200_000_000, logger? })`
    renvoie `{ isConfigured(): boolean, submit(file: string): Promise<string>, waitForResult(hash: string, onStatus?: (s: { state: 'waiting' | 'processing', position: number | null }) => void): Promise<MvsepFile[]>, download(url: string, target: string): Promise<void> }`
  - type `Mvsep = ReturnType<typeof createMvsep>`

- [ ] **Step 1 : tests en échec** (faux `fetch`, `pollMs: 0`) :
  - `loadConfig({ MVSEP_TOKEN: ' abc ' }).mvsepToken === 'abc'`, et `null` si absent ;
  - sans clé : `submit` rejette `MVSEP_NOT_CONFIGURED`, zéro requête ;
  - `submit` : POST sur `https://mvsep.com/api/separation/create`, champs `api_token`,
    `sep_type='40'`, `output_format='0'`, `is_demo='0'`, `audiofile.name === 'audio.mp3'` pour
    `Artiste - Titre.mp3` ;
  - 401 → `MVSEP_UNAUTHORIZED` ; `success: false` → `MVSEP_REJECTED` ;
  - le message journalisé ne contient jamais la clé ;
  - `waitForResult` : `waiting` puis `processing` puis `done` → fichiers, `onStatus` appelé 2 fois ;
  - **coupure passagère** : `fetch` rejette une fois, puis `done` → fichiers renvoyés ;
  - 429 avec `Retry-After: 0`, puis `done` → fichiers renvoyés ;
  - `failed` → `MVSEP_FAILED` ; `not_found` → `MVSEP_FAILED` ; `maxWaitMs: 0` et toujours
    `waiting` → `MVSEP_TIMEOUT` ;
  - `download` : hôte étranger → `MVSEP_UNEXPECTED_RESULT`, zéro requête ; redirection (302) vers
    un hôte étranger → même erreur ; plus de `maxBytes` → même erreur ; cas nominal → contenu écrit.
- [ ] **Step 2 :** `node --test test/config/index.test.js test/services/mvsepService.test.js` → échec.
- [ ] **Step 3 :** implémenter. Fichier lu avec `openAsBlob` (`node:fs`). Redirections suivies à la
      main (`redirect: 'manual'`, 3 au plus, `isMvsepUrl` à chaque saut). Taille contrôlée pendant
      l'écriture en flux. Pendant le suivi, une erreur réseau ou 5xx est réessayée jusqu'à `maxWaitMs`.
      `submit` n'est jamais réessayé : un doublon consommerait des crédits.
- [ ] **Step 4 :** même commande → succès.
- [ ] **Step 5 :** commit `feat: client de l'API MVSEP`.

### Task 3: Création de l'instrumental (service)

**Files:**

- Modify: `src/services/songEditService.js` (`setInstrumentalFile`)
- Create: `src/services/instrumentalCreateService.js`, `test/helpers/fakeMvsep.js`
- Test: `test/services/songEditService.test.js`, `test/services/instrumentalCreateService.test.js`

**Interfaces:**

- Consumes : `Mvsep`, `pickStems`, `expectedName`, `duetPattern`, `isDuetVersion`,
  `titleWithoutDuetMark`, `readAudioContainer`, `renameWithRetry`, `resolveInside`.
- Produces :
  - `setInstrumentalFile(id, { instrumental, vocals?: string, expectedModifiedAt })` : écrit aussi
    `#VOCALS` si `vocals` est fourni ; comportement actuel inchangé sinon
  - `InstrumentalPlan` = `{ from: string, instrumental: string, vocals: string | null, txtFiles: string[], duration: number | null }`
  - `InstrumentalJob` = `{ songId: string, state: 'running' | 'done' | 'error', step: 'uploading' | 'waiting' | 'processing' | 'downloading' | 'saving', position: number | null, plan: InstrumentalPlan, backup: string | null, code: string | null, startedAt: number, finishedAt: number | null }`
  - `createInstrumentalCreator({ catalog, editor, mvsep, ffmpeg, getNaming, logger? })` renvoie
    `{ isAvailable(): boolean, start(id, { expectedModifiedAt, withVocals?, dryRun? }): Promise<{ plan, job?: InstrumentalJob }>, getJob(id): InstrumentalJob | null }`
  - `createFakeMvsep({ configured?, files?, gate?, body? })` : faux `Mvsep` avec `calls: string[]`

**Règles :**

- `.txt` concernés : même dossier, même audio (casse ignorée), sans `#INSTRUMENTAL`.
- Nom : modèle des préférences + `.mp3`. Modèle `duetPattern` seulement si tous les `.txt`
  concernés sont des duos et que le dossier contient aussi une version non duo.
- Refus dans `start`, avant tout envoi : `SONG_NOT_FOUND` 404, `AUDIO_NOT_FOUND` 404,
  `VIDEO_IS_AUDIO` 409, `INSTRUMENTAL_EXISTS` 409 (déjà déclaré), `INSTRUMENTAL_TARGET_EXISTS` 409
  avec `{ file }`, `SONG_CHANGED` 409, `MVSEP_NOT_CONFIGURED` 503, `SEPARATION_BUSY` 409.
- Enregistrement : téléchargement de toutes les pistes demandées dans des fichiers temporaires
  cachés, contrôle (`size > 0` et `readAudioContainer === 'mpeg'`), nouveau contrôle d'existence,
  `rename`, puis chaque `.txt` avec sa date de modification **actuelle** relue sur le disque.
- Si aucun `.txt` n'a pu être mis à jour : fichiers conservés, code `INSTRUMENTAL_NOT_DECLARED`.
- Le hash MVSEP est journalisé dès l'envoi.

- [ ] **Step 1 : tests en échec**
  - éditeur : `vocals` ajoute `#VOCALS`, absent sinon ;
  - simulation : plan `{ instrumental: 'A - T [INSTR].mp3', vocals: null, … }`, `mvsep.calls` vide,
    aucun fichier créé ;
  - cas nominal : fichier présent, `#INSTRUMENTAL:A - T [INSTR].mp3` dans le `.txt`, `backup` non nul ;
  - `withVocals` : `[VOC]` et `#VOCALS` présents ;
  - solo et duo partageant l'audio : deux `.txt` modifiés, un seul envoi ;
  - chaque refus ci-dessus : bon code, `mvsep.calls` vide ;
  - deuxième `start` pendant `gate` → `SEPARATION_BUSY` ;
  - **`.txt` modifié pendant `gate`** : `#YEAR` ajouté conservé et `#INSTRUMENTAL` présent ;
  - **cible apparue pendant `gate`** : contenu intact, job en erreur `INSTRUMENTAL_TARGET_EXISTS` ;
  - **corps HTML, puis corps vide** : `MVSEP_UNEXPECTED_RESULT`, dossier identique à l'origine ;
  - piste non reconnue : `MVSEP_UNEXPECTED_RESULT` ;
  - après une erreur, un nouveau `start` est accepté.
- [ ] **Step 2 :** `node --test test/services/instrumentalCreateService.test.js test/services/songEditService.test.js` → échec.
- [ ] **Step 3 :** implémenter.
- [ ] **Step 4 :** même commande → succès.
- [ ] **Step 5 :** commit `feat: création de la piste instrumentale en tâche de fond`.

### Task 4: Routes de l'API

**Files:**

- Modify: `src/app.js` (dépendance `mvsep` injectable), `src/routes/api.js`,
  `src/controllers/instrumentalController.js`, `src/controllers/songsController.js`,
  `public/locales/en.json`, `public/locales/fr.json`
- Test: `test/routes/createInstrumental.test.js`

**Interfaces — Produces:**

- `POST /api/songs/:id/create-instrumental` (`write`), corps
  `{ expectedModifiedAt: number, withVocals?: boolean, dryRun?: boolean }` → `200 { data: { plan } }`
  en simulation, sinon `202 { data: { plan, job } }`
- `GET /api/songs/:id/create-instrumental` (`write`) → `{ data: { job: InstrumentalJob | null } }`
- `details.canCreateInstrumental: boolean` dans `GET /api/songs/:id` (clé configurée)

- [ ] **Step 1 : tests en échec :** simulation 200 ; lancement 202 puis `GET` jusqu'à `done` ;
      corps invalide 400 ; sans clé 503 `MVSEP_NOT_CONFIGURED` ; 401 sans connexion (avec `READ_KEY`)
      et 403 en lecture, sur les **deux** routes ; `canCreateInstrumental` vrai puis faux ; aucune
      réponse ne contient la clé.
- [ ] **Step 2 :** `node --test test/routes/createInstrumental.test.js` → échec.
- [ ] **Step 3 :** implémenter, et ajouter `errors.<CODE>` en anglais puis en français pour les huit
      codes `MVSEP_*`, `INSTRUMENTAL_EXISTS`, `INSTRUMENTAL_TARGET_EXISTS` (`{file}`),
      `INSTRUMENTAL_NOT_DECLARED` et `SEPARATION_BUSY`.
- [ ] **Step 4 :** `npm test` → succès, `locales.test.js` compris.
- [ ] **Step 5 :** commit `feat: route de création de l'instrumental`.

### Task 5: Panneau dans la fiche chanson

**Files:**

- Create: `public/js/instrumentalPanel.js`
- Modify: `public/js/api.js`, `public/js/songDetails.js`, `public/locales/en.json`,
  `public/locales/fr.json`
- Test: `test/public/instrumentalPanel.test.js`

**Interfaces:**

- Consumes : routes de la tâche 4.
- Produces :
  - `api.js` : `createInstrumental(id, body)`, `getInstrumentalJob(id)`
  - `isInstrumentalOffered({ canEdit, available, audio, instrumental }): boolean`
  - `stepText(job, t): string` (clés `instrumental.step.<step>`, position si elle est connue)
  - `createInstrumentalPanel({ onChange, onFinished, errorText })` renvoie
    `{ open(song), render(song): HTMLElement | null, close() }` ;
    `onFinished(job: InstrumentalJob)` est appelé une fois, réussite ou erreur

- [ ] **Step 1 : tests en échec :** `isInstrumentalOffered` faux si un seul des critères manque ou si
      l'instrumental existe ; `stepText` pour chaque étape, avec et sans position.
- [ ] **Step 2 :** `node --test test/public/instrumentalPanel.test.js` → échec.
- [ ] **Step 3 :** implémenter sur le modèle de `songDeletePanel.js`. Bouton près des pistes
      séparées ; confirmation avec fichier envoyé à MVSEP, durée, fichiers créés, `.txt` modifiés,
      rappel des crédits et case « voix seule » (elle relance la simulation) ; puis étape en cours,
      relue toutes les 3 s. `open` reprend une tâche déjà en cours.
- [ ] **Step 4 :** dans `songDetails.js`, `onFinished` relit la chanson et appelle `onSongUpdated` ;
      `current`, `details` et `message` ne changent que si `current?.id === job.songId`.
- [ ] **Step 5 :** `npm run lint` et `npm test` → succès.
- [ ] **Step 6 :** contrôle dans le navigateur, sur une bibliothèque temporaire et un faux MVSEP :
      confirmation, progression, fin, fiche fermée puis rouverte, **autre chanson affichée à la fin de
  la tâche**, console sans erreur CSP.
- [ ] **Step 7 :** commit `feat: bouton « Créer l'instrumental » dans la fiche`.

### Task 6: Documentation et essai réel

**Files:**

- Modify: `README.md` (fonction, `MVSEP_TOKEN`, deux routes, envoi à un tiers), `docs/CARTOGRAPHIE.md`

- [ ] **Step 1 :** compléter le README en anglais, puis `npm run map`.
- [ ] **Step 2 :** `npm run lint` et `npm test` → succès.
- [ ] **Step 3 :** commit `docs: création de l'instrumental avec MVSEP`.
- [ ] **Step 4 :** essai réel **par l'utilisateur**, avec sa clé, sur une **copie** d'une chanson.
      Vérifier les noms de pistes renvoyés ; s'ils diffèrent, ajouter le cas réel aux tests de la
      tâche 1 puis corriger `pickStems`. La fonction n'est pas terminée avant cet essai.
