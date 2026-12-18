# Vue tableau du catalogue — design court

Date : 2026-12-18 · Taille : petite modification (frontend uniquement)

## Intention

Proposer, à côté de la grille de vignettes, une **vue tableau** plus dense : mêmes informations
que la vignette, lignes à fond alterné, pour parcourir une grosse bibliothèque d'un coup d'œil.

## Objectifs

- Bouton **Vignettes / Tableau** dans la barre d'outils des résultats, à côté du menu Tri.
  Choix mémorisé dans `localStorage` (préférence d'affichage, pas un critère de l'URL).
- Colonnes : lecture (▶ / ⏸ / chargement / ondes), mini-pochette ~40 px (`loading="lazy"`,
  image de remplacement), Artiste, Titre, Année, indicateurs (vidéo, avertissements avec
  infobulle, duo), actions (« i », playlists si niveau écriture).
- Fond alterné : `table-striped` Bootstrap ; `table-hover` ; ligne en lecture surlignée
  (`is-playing`).
- **Tri par en-têtes** : Artiste → `artist`, Titre → `title`, Année → bascule
  `year-desc` / `year-asc`. L'en-tête actif montre une flèche et `aria-sort` ; le menu Tri
  reste synchronisé (même critère `sort`, même URL). Les autres tris (ajout, passages,
  récents) restent dans le menu ; aucun en-tête n'est alors marqué actif.
- Même rendu par pages au défilement (`IntersectionObserver`, 96 éléments), mêmes filtres ;
  changer de vue redessine la liste filtrée courante.
- Téléphone : colonne Année masquée (`d-none d-sm-table-cell`), tableau dans
  `table-responsive`.
- Textes : nouvelles clés dans `en.json` puis `fr.json` (bascule de vue, en-têtes).

## Non-objectifs

- Pas de colonnes supplémentaires (genre, langue, passages…) : mêmes infos que la vignette.
- Pas de tri descendant par artiste ou titre (il faudrait de nouvelles clés de tri).
- Pas de redimensionnement ni de choix des colonnes.

## Contraintes

- CSP stricte : pas de style en ligne, modèles `<template>` dans `index.html`.
- DOM construit par `textContent` (jamais `innerHTML` avec des données de chanson).
- Délégation d'événements conservée.

## Approches considérées

1. **Un seul module `songGrid.js`, deux modèles (carte / ligne)** — retenue. Pagination,
   état de lecture et délégation des clics communs ; seule la fabrication d'un élément
   change. Sélecteur commun `[data-song-id]` au lieu de `.song-card`.
2. Module `songTable.js` séparé — écartée : duplique environ 60 % du code de `songGrid.js`.
3. Restyler les cartes en lignes par CSS seul — écartée : colonnes mal alignées, pas d'en-têtes
   cliquables.

## Laissé au constructeur

- Icône du bouton de bascule (`grid-3x3-gap` / `list-ul` du sprite local, à ajouter si absentes).
- Partage du code entre `createCard` et `createRow` (extraction des parties communes :
  indicateurs, boutons, pochette).
- Tests : logique pure éventuelle (correspondance en-tête ↔ clé de tri) testée sans DOM.
