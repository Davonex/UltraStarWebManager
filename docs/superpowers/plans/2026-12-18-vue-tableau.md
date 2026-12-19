# Vue tableau du catalogue — plan d'implémentation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal :** ajouter une vue tableau (lignes à fond alterné, tri par en-têtes) à côté de la grille de
vignettes, avec les mêmes informations.

**Architecture :** `songGrid.js` garde la pagination, l'état de lecture et la délégation des clics,
et sait fabriquer deux sortes d'éléments (carte ou ligne de tableau) selon un mode `grid | table`.
La logique pure (lecture du mode mémorisé, correspondance en-tête ↔ clé de tri) va dans un nouveau
module `songViewCore.js`, testé sans DOM. `main.js` branche le bouton de bascule et le tri par
en-têtes sur le critère `sort` existant.

**Tech Stack :** HTML + Bootstrap 5.3.8 (`table-striped`, `table-hover`), modules ES natifs,
`node:test`.

**Spec :** `docs/superpowers/specs/2026-12-18-vue-tableau-design.md`

## Global Constraints

- CSP stricte : aucun script ni style en ligne, pas d'attribut `style=` ni `onclick=` ; modèles
  `<template>` dans `public/index.html`.
- DOM construit par `textContent` / `<template>`, jamais `innerHTML` avec des données de chanson.
- Aucun texte d'interface en dur : clés ajoutées dans `public/locales/en.json` puis `fr.json`,
  même commit (`test/public/locales.test.js` vérifie la parité).
- `// @ts-check`, JSDoc en français sur toute fonction exportée, noms en anglais.
- Pas de nouvelle dépendance npm.
- Mode d'affichage mémorisé dans `localStorage`, clé `usm.view`, valeurs `grid` | `table`,
  défaut `grid` ; pas dans l'URL.
- Tri par en-têtes : Artiste → `artist`, Titre → `title`, Année → bascule `year-desc` /
  `year-asc` (depuis tout autre tri : `year-desc`).
- Rendu par pages au défilement conservé (`PAGE_SIZE` = 96 éléments).
- Téléphone : colonne Année masquée (`d-none d-sm-table-cell`), tableau dans `table-responsive`.
- Une tâche n'est terminée que si `npm run lint` et `npm test` passent.

## Review Focus

1. **Chanson sans année, titre ou artiste** : la ligne garde toutes ses cellules (cellule Année
   vide, « Unknown title / artist ») ; les colonnes restent alignées. → vérification manuelle, tâche 2.
2. **Valeur mémorisée inconnue, ou `localStorage` bloqué** : affichage en vignettes, sans erreur.
   → test `parseViewMode`, tâche 1.
3. **Tri non lié à une colonne** (`played`, `added`, `recent`, venu de l'URL) : aucun en-tête
   marqué ; un clic sur Année donne `year-desc`. → tests `columnSortState` / `sortForColumn`, tâche 1.
4. **Changement de vue pendant une lecture** : la ligne (ou la carte) de la chanson jouée apparaît
   déjà dans l'état « en lecture ». → vérification manuelle, tâche 3.
5. **Aucun résultat en mode tableau** : le message « No song matches these filters. » s'affiche,
   le tableau vide (en-têtes seuls) est masqué ; il revient dès qu'il y a des résultats.
   → vérification manuelle, tâche 2.

---

### Task 1: logique pure `songViewCore.js`

**Files :**

- Create : `public/js/songViewCore.js`
- Test : `test/public/songViewCore.test.js`

**Interfaces :**

- Produces :
  - `VIEW_MODES: readonly ('grid' | 'table')[]` (gelé) et `@typedef {'grid' | 'table'} ViewMode`
  - `VIEW_STORAGE_KEY = 'usm.view'`
  - `parseViewMode(value: string | null | undefined): ViewMode` — `'table'` si la valeur vaut
    exactement `'table'`, sinon `'grid'`
  - `@typedef {'artist' | 'title' | 'year'} SortColumn`
  - `sortForColumn(column: SortColumn, current: SortKey): SortKey`
  - `columnSortState(sort: SortKey): { column: SortColumn, direction: 'ascending' | 'descending' } | null`
  - `SortKey` est importé par `import('./songFilters.js').SortKey` (aucun import à l'exécution :
    le module reste sans dépendance).

- [ ] **Étape 1 : écrire les tests qui échouent**

```js
describe('parseViewMode — mode mémorisé', () => {
  it('« table » donne le tableau', () => assert.equal(parseViewMode('table'), 'table'));
  it('valeur absente, inconnue ou mal écrite : vignettes', () => {
    for (const value of [null, undefined, '', 'grid', 'TABLE', 'liste']) {
      assert.equal(parseViewMode(value), 'grid');
    }
  });
});

describe('sortForColumn — clic sur un en-tête', () => {
  it('Artiste et Titre : tri alphabétique', () => {
    assert.equal(sortForColumn('artist', 'year-desc'), 'artist');
    assert.equal(sortForColumn('title', 'artist'), 'title');
  });
  it('Année : bascule entre récentes et anciennes', () => {
    assert.equal(sortForColumn('year', 'year-desc'), 'year-asc');
    assert.equal(sortForColumn('year', 'year-asc'), 'year-desc');
  });
  it('Année depuis un autre tri : récentes d’abord', () => {
    for (const sort of ['artist', 'played', 'added', 'recent']) {
      assert.equal(sortForColumn('year', sort), 'year-desc');
    }
  });
});

describe('columnSortState — en-tête à marquer', () => {
  it('tris liés à une colonne', () => {
    assert.deepEqual(columnSortState('artist'), { column: 'artist', direction: 'ascending' });
    assert.deepEqual(columnSortState('title'), { column: 'title', direction: 'ascending' });
    assert.deepEqual(columnSortState('year-desc'), { column: 'year', direction: 'descending' });
    assert.deepEqual(columnSortState('year-asc'), { column: 'year', direction: 'ascending' });
  });
  it('autres tris : aucun en-tête', () => {
    for (const sort of ['played', 'added', 'recent']) assert.equal(columnSortState(sort), null);
  });
});
```

- [ ] **Étape 2 : lancer les tests, vérifier l'échec**

Run : `node --test test/public/songViewCore.test.js`
Expected : FAIL (module introuvable).

- [ ] **Étape 3 : écrire `public/js/songViewCore.js`** avec les exports ci-dessus. Les tables de
      correspondance sont des constantes en tête de module.

- [ ] **Étape 4 : lancer les tests, vérifier le succès**

Run : `node --test test/public/songViewCore.test.js` puis `npm run lint`
Expected : PASS, lint sans erreur.

- [ ] **Étape 5 : commit**

```bash
git add -- public/js/songViewCore.js test/public/songViewCore.test.js
git commit -m "feat: logique de la vue tableau (mode mémorisé, tri par en-têtes)" -- public/js/songViewCore.js test/public/songViewCore.test.js
```

### Task 2: mode tableau dans `songGrid.js` (HTML, CSS, traductions)

**Files :**

- Modify : `public/index.html` (tableau sous `#song-grid`, modèle de ligne)
- Modify : `public/js/songGrid.js`
- Modify : `public/css/app.css`
- Modify : `public/locales/en.json`, `public/locales/fr.json`
- Modify : `public/js/main.js` (nouveaux paramètres de `createSongGrid`, sans bouton de bascule)

**Interfaces :**

- Consumes : `columnSortState(sort)`, `ViewMode`, `SortColumn` (tâche 1).
- Produces (ajouts à l'objet renvoyé par `createSongGrid`) :
  - `setView(mode: ViewMode): void` — affiche la grille ou le tableau, puis redessine la liste
    courante depuis le haut (même liste, même état de lecture). Sans effet si le mode est déjà actif.
  - `setSort(sort: SortKey): void` — met à jour `aria-sort` et la flèche des en-têtes.
- Nouveaux paramètres de `createSongGrid` :
  - `table: HTMLElement` (le `<div class="table-responsive">` qui contient le tableau),
  - `rowTemplate: HTMLTemplateElement`,
  - `onSort: (column: SortColumn) => void`,
  - `template` est renommé `cardTemplate`.

**HTML (décisions) :**

- Sous `#song-grid` : `<div id="song-table" class="table-responsive" hidden>` contenant
  `<table class="table table-striped table-hover align-middle song-table">`, un `<thead>` et un
  `<tbody>` (qui reçoit les lignes).
- En-têtes, dans l'ordre : lecture, pochette, Artiste, Titre, Année
  (`d-none d-sm-table-cell`), indicateurs, actions. Lecture, pochette, indicateurs et actions
  ont un libellé `visually-hidden`. Artiste, Titre et Année contiennent un
  `<button type="button" class="song-sort" data-sort-column="artist|title|year">` avec le
  libellé et une flèche `<svg class="bi song-sort-arrow"><use href="…#arrow-up"/></svg>`,
  masquée tant que la colonne n'est pas triée (`arrow-up` / `arrow-down` sont déjà dans le
  sprite).
- `<template id="song-row-template">` : une ligne `<tr class="song-item song-row">` avec les
  **mêmes classes** que la carte pour ce qui est commun (`song-play` avec ses quatre icônes,
  `song-cover` + `song-thumb` 40×40, `song-artist`, `song-title`, `song-year`, `song-flags`,
  `song-info`, `song-playlists`, mêmes `data-action`).
- La carte reçoit aussi la classe `song-item` (sur l'`<article>`).

**JS (décisions) :**

- Partout où le code cherche `.song-card` (clics, `applyPlayback`, `setPlayback`), utiliser
  `.song-item`.
- Extraire de `createCard` une fonction `fillSongItem(fragment, song)` qui remplit les parties
  communes (textes, pochette, boutons, indicateurs, état de lecture). Seule différence : sans année,
  la carte retire `.song-year`, la ligne laisse la cellule vide.
- Un seul écouteur de clics sur un parent commun aux deux vues (ou un par conteneur, même
  fonction). Un clic sur `[data-sort-column]` appelle `onSort(column)`.
- `showMessage` écrit toujours dans `#song-grid` : en mode tableau, la grille (le message) est
  affichée et le tableau masqué ; le rendu suivant avec résultats rétablit l'inverse.
- `setPlaylistButtons` bascule `can-edit-playlists` sur les deux conteneurs.
- `main.js` : passer les nouveaux paramètres ; `onSort` reste un `() => {}` provisoire jusqu'à la
  tâche 3 ; appeler `grid.setSort(state.criteria.sort)` dans `applyFilters()` avant
  `grid.render(visible)`.

**CSS (décisions)** — dans `app.css`, sous un commentaire « Vue tableau » :

- `.song-table .song-play` : `position: static`, `transform: none`, `opacity: 1`,
  `--play-size: 2rem`, `border-width: 2px`, `box-shadow: none` ; désactivé :
  `visibility: hidden` (garde la colonne).
- `.song-table .song-info`, `.song-table .song-flags` : `position: static` ; indicateurs en ligne
  (`flex-direction: row`).
- `.song-thumb` : 40×40, `object-fit: cover`, coins arrondis.
- Artiste et Titre tronqués avec `…` (cellules à largeur limitée).
- Ligne en lecture : `.song-table tr.is-playing { --bs-table-bg-state: var(--bs-primary-bg-subtle); }`.
- `.song-sort` : bouton sans bordure ni fond, hérite de la couleur et de la graisse de l'en-tête.

**Traductions (en.json puis fr.json)** — nouveau groupe `songs.table` :
`play` « Play » / « Lecture », `cover` « Cover » / « Pochette », `artist` « Artist » / « Artiste »,
`title` « Title » / « Titre », `year` « Year » / « Année », `flags` « Indicators » /
« Indicateurs », `actions` « Actions » / « Actions ».

- [ ] **Étape 1 : modifier le HTML, les traductions et le CSS** comme décidé ci-dessus.
- [ ] **Étape 2 : modifier `songGrid.js` et `main.js`** (interfaces ci-dessus).
- [ ] **Étape 3 : vérifier**

Run : `npm run lint` puis `npm test`
Expected : tout passe, y compris `locales.test.js`.

- [ ] **Étape 4 : vérification manuelle dans le navigateur** (`npm run dev` ; la bascule
      n'existe pas encore : ajouter temporairement `grid.setView('table')` après la création de la
      grille dans `main.js`, **à retirer avant le commit**). Contrôler : lignes alternées, mini-pochettes, lecture /
      pause / ondes sur la ligne, fiche et playlists, chargement au défilement, filtre sans résultat
      (Review Focus 5), chanson sans année (Review Focus 1), vue vignettes inchangée.

- [ ] **Étape 5 : commit**

```bash
git commit -m "feat: vue tableau des chansons (lignes alternées, mêmes infos que les vignettes)" -- public/index.html public/js/songGrid.js public/js/main.js public/css/app.css public/locales/en.json public/locales/fr.json
```

### Task 3: bouton de bascule et tri par en-têtes

**Files :**

- Modify : `public/index.html` (bascule dans `.results-toolbar`, juste après le menu Tri)
- Modify : `public/js/main.js`
- Modify : `public/locales/en.json`, `public/locales/fr.json`

**Interfaces :**

- Consumes : `parseViewMode`, `VIEW_STORAGE_KEY`, `sortForColumn` (tâche 1) ;
  `grid.setView`, paramètre `onSort` (tâche 2).

**Décisions :**

- HTML : `<div class="btn-group view-toggle" role="group" aria-label="Display"
  data-i18n-aria-label="songs.view.label">` avec deux `<button type="button" class="facet-chip"
  data-view="grid|table" aria-pressed="false">` contenant seulement une icône
  (`card-image` pour les vignettes, `list-ul` pour le tableau, déjà dans le sprite) et un
  `title` / `aria-label` traduits (`data-i18n-title`, `data-i18n-aria-label`).
- `main.js`, fonction `setupViewToggle()` :
  - au démarrage, lire `localStorage.getItem(VIEW_STORAGE_KEY)` dans un `try/catch`
    (repli `null`), passer par `parseViewMode`, appeler `grid.setView` **avant** le premier
    `applyFilters()` ;
  - au clic : `grid.setView(mode)`, `aria-pressed` et `active` à jour sur les deux boutons,
    enregistrement dans `localStorage` (dans un `try/catch`).
- `onSort(column)` dans `createSongGrid` : même effet que le menu Tri (le `onChange` de
  `createFiltersView`) : `state.criteria = { ...state.criteria, sort: sortForColumn(column,
  state.criteria.sort) }` puis `applyFilters()`. Le menu Tri se met à jour avec
  `filters.update(...)`, déjà appelé par `applyFilters()` ; vérifier que l'URL suit comme pour le
  menu.
- Vérifier qu'il ne reste pas d'appel temporaire à `setView` de la tâche 2.

**Traductions** — groupe `songs.view` : `label` « Display » / « Affichage », `grid`
« Thumbnails » / « Vignettes », `table` « Table » / « Tableau ».

- [ ] **Étape 1 : ajouter la bascule (HTML, traductions) et brancher `setupViewToggle` et `onSort`**.
- [ ] **Étape 2 : vérifier**

Run : `npm run lint` puis `npm test`
Expected : tout passe.

- [ ] **Étape 3 : vérification manuelle** : bascule dans les deux sens ; choix retenu après
      rechargement ; en-têtes Artiste / Titre / Année triant et marqués, Année qui alterne, menu Tri et
      URL synchronisés ; tri « Most played » choisi dans le menu → aucun en-tête marqué (Review Focus 3) ;
      changement de vue pendant une lecture (Review Focus 4) ; changement de langue (en-têtes et
      infobulles traduits) ; affichage téléphone (colonne Année masquée).

- [ ] **Étape 4 : cartographie et commit**

Run : `npm run map`

```bash
git commit -m "feat: bascule vignettes / tableau et tri par en-têtes" -- public/index.html public/js/main.js public/locales/en.json public/locales/fr.json docs/CARTOGRAPHIE.md
```
