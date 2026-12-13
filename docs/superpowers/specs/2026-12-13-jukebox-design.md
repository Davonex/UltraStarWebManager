# Juke box — conception

Date : 2026-12-13 · Statut : à valider par Davo

## Intention

Enchaîner automatiquement les chansons d'une liste, en **aperçus** (30 s) ou en **chansons
complètes**, pour deux usages :

1. **Début de soirée** : le Juke box tourne seul sur la télé, en plein écran, pour donner
   envie aux invités de chanter. Personne ne touche à rien.
2. **Vérification d'une playlist** : Davo travaille dans une autre fenêtre et écoute la
   playlist défiler. Il vérifie surtout **à l'oreille** (volume, point de départ de
   l'aperçu, qualité du son).

## Objectifs

- Une file d'attente qui enchaîne sans intervention, d'un bout à l'autre de la liste.
- Deux modes de lecture : aperçu ou chanson complète, au choix au lancement, modifiable en
  cours de route.
- Deux présentations : **Soirée** (plein écran) et **Barre** (barre de lecture actuelle).
- Volume homogène d'une chanson à l'autre grâce au ReplayGain.

## Non-objectifs

- **Aucune marque « à revoir »** pendant la vérification (écarté par Davo : « je me
  débrouille »).
- Pas de notation, pas de micro, pas de score : ce n'est pas un jeu de karaoké.
- Pas d'édition (#GAP, #VIDEOGAP…) depuis le Juke box : c'est le rôle de la fenêtre
  « Paroles ».
- Aucune écriture de fichier. Une seule route ajoutée, en lecture : l'image [BG]
  (`GET /api/songs/:id/background`), que le serveur ne servait pas encore.

## Anti-objectifs (échec même si « ça marche »)

- Un message bloquant en pleine soirée (« Erreur, OK ? ») : la soirée s'arrête.
- Casser l'aperçu actuel des vignettes (clic sur une pochette → 30 s).
- La télé qui se met en veille au bout de 10 minutes.
- Une chanson nettement plus forte que les autres.

## Contraintes (projet)

- Frontend sans build, modules ES natifs, Bootstrap 5, CSP stricte (aucun style ni script
  en ligne ; styles dynamiques via `element.style` ou classes).
- **Un seul `<audio>` partagé** pour la lecture de la page (normes) : le Juke box pilote
  le lecteur existant, il n'en crée pas un second.
- Tout texte d'interface via `public/locales/en.json` puis `fr.json` (même commit).
  Les données des chansons (titre, artiste, genre, langue) ne sont jamais traduites.
- Logique sans DOM dans un module « core » testé dans `test/public/`.
- Accessible au niveau **lecture** (rien n'est écrit).
- Construction du DOM sans `innerHTML` sur des données de chanson.

- **Matériel en soirée** (réponse de Davo) : la télé est **branchée sur le PC** qui fait
  tourner l'outil (HDMI, second écran). Le navigateur est donc sur `localhost` : Screen
  Wake Lock et plein écran disponibles, pilotage au clavier et à la souris. Pas besoin
  d'ouvrir l'outil au réseau ni de gérer une télécommande.

## Approches envisagées

1. **Faire grandir le lecteur actuel** — _retenue_. Une file d'attente (logique pure)
   pilote `previewPlayer.js`, qui apprend la chanson complète et le volume ReplayGain.
   La barre du bas sert au mode vérification ; l'écran Soirée est une vue plein écran
   abonnée au même lecteur. Un seul `<audio>`, mode Barre presque gratuit. Risque :
   on touche un module central → tests de non-régression de l'aperçu.
2. **Juke box autonome avec son propre `<audio>`** (comme la fenêtre Paroles). Rien
   d'existant n'est touché, mais le mode vérification doublerait la barre actuelle et deux
   lecteurs pourraient jouer en même temps. Écartée.
3. **Étendre la fenêtre « Paroles »** (enchaînement + plein écran). Écartée : elle
   mélangerait des outils d'édition à un écran de soirée qu'on ne doit pas pouvoir
   dérégler par erreur.

Davo a choisi l'approche 1.

## Ce qui a été décidé

### Ce qu'on joue

- **Source** : une playlist (ordre du `.upl`, `Playlist.songIds`), ou **la liste affichée**
  du catalogue (après filtres), dans l'ordre de tri courant.
- **Ordre** : celui de la source, ou **aléatoire** (mélangé une fois au lancement).
- **Boucle** : à la fin, on recommence au début (activée par défaut, désactivable). En
  aléatoire, un nouveau tour remélange.

### Comment ça joue

- **Aperçu** : même fenêtre que l'aperçu actuel (`previewWindow` de `previewCore.js` :
  #PREVIEWSTART, sinon début du medley, sinon fraction de la chanson ; 30 s ; fondu final).
- **Chanson complète** : du début du fichier audio à la fin, avec le même fondu sur les
  dernières secondes.
- **Enchaînement** : fondu de fin, courte pause, chanson suivante.
- **Volume ReplayGain** : appliqué quand la chanson a des tags (`Song.replayGain`),
  multiplié au volume choisi par l'utilisateur. Sans tag : traitée comme une chanson à 0 dB (même marge), pour ne pas sonner plus fort que les autres.
- **Chanson illisible** (audio absent, erreur de chargement) : **sautée sans message
  bloquant**, on passe à la suivante. Si toute la file est illisible, le Juke box s'arrête
  (pas de boucle infinie).
- **Commandes** : lecture/pause, précédent, suivant, quitter. Clavier : Espace, ← / →,
  Échap (quitte le plein écran).

### Présentation « Barre » (vérification)

- La barre de lecture actuelle (`playerBar.js`) gagne les boutons **précédent / suivant**,
  la position **« 7 / 42 »** et un bouton pour arrêter le Juke box. Rien d'autre ne change.

### Présentation « Soirée » (plein écran) — maquette validée « mélange A + B »

- **Avec une vidéo lisible** (MP4/WebM, `videoMimeType`) : vidéo plein écran, calée sur la
  musique avec #VIDEOGAP (`videoTimeFor` / `needsVideoResync`), sans son.
  - **Début de chanson** : carte par-dessus la vidéo — pochette, artiste, titre, année,
    genre, langue — pendant ~6 s, puis fondu.
  - **Ensuite** : rappel discret en haut à gauche (mini-pochette + artiste + titre).
- **Sans vidéo lisible** (AVI, MKV, pas de vidéo) : fond [BG], sinon la pochette agrandie,
  assombri ; la **carte reste affichée** toute la chanson.
- **Bandeau des paroles** en bas : phrase en cours (syllabe chantée en couleur) + phrase
  suivante, en plus petit. Duo : une couleur par chanteur (P1 / P2). Sans paroles : pas de
  bandeau.
- Compteur discret « Aperçu · 7 / 42 » ; fine barre de progression tout en bas.
- Commandes affichées au mouvement de la souris, masquées après quelques secondes
  d'inactivité (curseur masqué aussi).
- **Écran maintenu allumé** (Screen Wake Lock) tant que le Juke box joue en plein écran.

## Repères dans le code existant

| Besoin                      | Existant à réutiliser                                                  |
| --------------------------- | ---------------------------------------------------------------------- |
| Fenêtre d'aperçu, fondu     | `public/js/previewCore.js` : `previewWindow`, `fadeFactor`             |
| Lecteur unique              | `public/js/previewPlayer.js` (`createPreviewPlayer`)                   |
| Barre de lecture            | `public/js/playerBar.js`                                               |
| Phrase / syllabe en cours   | `public/js/lyricsCore.js` : `activeLineIndex`, `syllableState`         |
| Paroles d'une chanson       | `getSongLyrics` (`public/js/api.js`) → `GET /api/songs/:id/lyrics`     |
| Calage vidéo                | `previewCore.js` : `videoMimeType`, `videoTimeFor`, `needsVideoResync` |
| URLs audio / vidéo / images | `public/js/api.js` : `audioUrl`, `videoUrl`…                           |
| Playlists, liste filtrée    | `public/js/main.js` (`loadPlaylists`, `applyFilters`)                  |
| ReplayGain d'une chanson    | `Song.replayGain` (déjà fourni par le catalogue)                       |

## Appels de Claude (à vérifier par Davo)

Décisions prises pendant la relecture « constructeur », sans changer ce qui a été validé :

- **ReplayGain** : `audio.volume` ne dépasse pas 1, on ne peut donc pas amplifier. Toutes
  les chansons sont lues avec une marge fixe (constante `REPLAYGAIN_HEADROOM_DB`, ~6 dB) :
  facteur = 10^((trackGain − marge) / 20), plafonné à 1. Les chansons fortes baissent, les
  chansons douces gardent jusqu'à +6 dB de rattrapage.
- **Chanson complète** : tout le fichier audio (pas de #START / #END, absents du catalogue
  côté navigateur).
- **Changer aperçu ↔ complet en cours de route** : s'applique à la chanson suivante.
- **« Liste affichée »** : figée au lancement ; changer les filtres ensuite ne modifie pas
  la file.
- **Échap en Soirée** : quitte le plein écran, le Juke box **continue dans la barre**. Un
  bouton de la barre permet de repasser en plein écran.
- **Le lecteur est partagé** : cliquer l'aperçu d'une vignette, ou ouvrir la fenêtre
  « Paroles », **arrête le Juke box**.
- **Précédent** : revient au début de la chanson en cours si elle joue depuis plus de
  quelques secondes, sinon chanson précédente (comportement habituel des lecteurs).

## Laissé au constructeur

- Découpage exact des modules (proposition : `jukeboxCore.js` pur — file, aléatoire,
  précédent/suivant, boucle, saut, facteur ReplayGain ; `jukeboxScreen.js` — vue Soirée ;
  extensions de `previewPlayer.js` et `playerBar.js` ; assemblage dans `main.js`).
- Où placer le bouton de lancement et la petite fenêtre de lancement (source, aperçu /
  complet, ordre, boucle, présentation), dans le style de l'interface existante.
- Durées exactes (carte ~6 s, pause entre chansons, masquage des commandes) : constantes
  nommées, valeurs raisonnables.
- Calcul précis du facteur ReplayGain (voir appels de Claude ci-dessous).
- Préchargement éventuel de la chanson suivante.
