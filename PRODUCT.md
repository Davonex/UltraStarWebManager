# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

- **Le propriétaire de la bibliothèque (Davo)**, sur le PC Windows qui héberge le serveur
  (accès admin sans clé). Il fait des **sessions de maintenance** sur une bibliothèque
  UltraStar de plusieurs milliers de chansons (≈ 4 300) : il traite les avertissements, édite
  les en-têtes, renomme selon les règles de nommage, lance des conversions en masse (UTF-8,
  vidéos MP4 H.264, MP3, ReplayGain) et gère les playlists `.upl`.
- **Les invités d'une soirée karaoké** (famille, amis), sur leur **téléphone** via le réseau
  local, le plus souvent en accès **lecture** : ils parcourent le catalogue, filtrent, écoutent
  un extrait et choisissent une chanson à chanter dans UltraStar Deluxe.

## Product Purpose

Gérer une bibliothèque de chansons UltraStar depuis un navigateur : un **catalogue visuel**
(pochettes, filtres, preview audio et vidéo, playlists) pour choisir une chanson, et un
**atelier de correction** qui détecte les écarts au format UltraStar 1.1.0 et les corrige,
fichier par fichier ou en masse.

Réussite : la bibliothèque devient propre et conforme sans jamais être abîmée, et n'importe
qui sur le réseau local trouve vite la chanson qu'il veut chanter.

## Positioning

Ce qui distingue l'outil des logiciels existants (UltraStar-Manager, Yass, Karedi…) :

1. **Web, depuis tout appareil** : un navigateur suffit, sur le PC ou un téléphone du réseau
   local, sans logiciel à installer sur chaque poste.
2. **Conformité au format 1.1.0** : détection et correction en masse des écarts à la spec
   (encodage, nommage, vidéos, ReplayGain, en-têtes dépréciés…).
3. **Un catalogue agréable à parcourir** : pochettes, filtres rapides, extraits audio et vidéo.
   Le plaisir de choisir une chanson compte autant que l'édition.

## Operating Context

- Serveur Node.js local sur un PC Windows ; écoute sur `127.0.0.1` par défaut, `0.0.0.0` pour
  le partage sur le réseau local (jamais Internet).
- Niveaux d'accès `read` < `write` < `admin` ; la lecture peut être publique sur le réseau
  local, l'écriture et l'administration demandent une clé (sauf sur le PC hôte).
- Deux usages, deux appareils : maintenance au PC (écran large, souris, clavier) et choix de
  chansons en soirée sur téléphone (tactile).
- Fichiers manipulés : `.txt` UltraStar, audio, vidéos, pochettes, fonds, playlists `.upl`,
  images de catégories d'une installation UltraStar Deluxe (lecture seule).
- Outils voisins dans le quotidien de l'utilisateur : UltraStar Deluxe (le jeu), Yass,
  MusicBrainz (recherche d'année, langue, genre), ffmpeg.

## Capabilities and Constraints

- Fonctionnalités : voir `README.md` (grille, filtres, preview, détails, édition en place,
  MusicBrainz, playlists, renommage avec annulation, corrections en masse, préférences).
- **Sûreté des écritures** non négociable : simulation (dry-run) avant toute modification en
  masse, sauvegarde datée, écriture atomique, encodage et fins de ligne conservés, refus si le
  fichier a changé ailleurs (voir `CLAUDE.md`).
- Interface **multilingue** (`en` par défaut, `fr`) : aucun texte en dur, clés dans
  `public/locales/*.json`. Les données des chansons ne sont jamais traduites.
- Stack imposée : Express 5, Bootstrap 5 servi localement, modules ES natifs, **sans framework
  ni étape de build**, minimum de dépendances.
- **CSP stricte** : aucun script ni style en ligne, aucune ressource d'un autre domaine (CDN,
  polices web externes) ; l'outil fonctionne hors ligne.
- Listes longues rendues par pages au défilement ; plusieurs milliers de pochettes possibles.
- Terminologie : chanson, pochette (`[CO]`), fond (`[BG]`), duo (`P1`/`P2`, `[DUET]`),
  avertissement, simulation, sauvegarde, correction en masse, playlist.

## Brand Commitments

- Nom : **UltraStarWebManager**.
- **Thème sombre conservé** (choix explicite de l'utilisateur).
- Icônes : Bootstrap Icons (sous-ensemble local) ; icône vidéo issue d'UltraStar-Manager (GPL-2.0).

## Evidence on Hand

- Capture de l'écran d'accueil : `img/Accueil.png`.
- Bibliothèque d'exemple de l'utilisateur dans `samplesongs/` et `sampleplaylists/`, en
  **lecture seule** et protégée par le droit d'auteur : jamais versionnée ni copiée.
- Pochettes et images de catégories : celles de l'utilisateur, non distribuées.
- Pas d'utilisateurs externes, de témoignages ni de chiffres d'usage : n'en inventer aucun.

## Product Principles

1. **Ne jamais abîmer la bibliothèque** : montrer avant d'écrire, sauvegarder, pouvoir revenir
   en arrière.
2. **Deux usages, une seule interface** : l'atelier de maintenance au PC ne doit pas encombrer
   le catalogue des invités sur téléphone, et inversement.
3. **La spec 1.1.0 comme référence**, mais signaler plutôt que corriger d'office ce que la spec
   laisse ambigu, et tenir compte de l'application cible.
4. **Les pochettes d'abord** : le catalogue se parcourt visuellement ; le chrome de l'interface
   reste discret.
5. **Local et autonome** : pas de dépendance réseau hors appels explicites (MusicBrainz), pas
   de ressource externe.

## Accessibility & Inclusion

- **Clavier et lecteur d'écran** : exigence explicite. Toute commande est atteignable et
  utilisable au clavier, avec un focus visible ; libellés `aria-*` traduits.
- **Tactile et mobile** : aussi confortable sur téléphone que sur PC (cibles tactiles,
  actions visibles sans survol).
- Contrastes suffisants sur le thème sombre, y compris pour le texte posé sur les pochettes.
