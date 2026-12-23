# UltraStarWebManager

_English version: [README.md](README.md)_

Un gestionnaire web pour une bibliothèque de chansons de karaoké **UltraStar** : parcourir,
filtrer, écouter et corriger ses chansons depuis n'importe quel navigateur du PC ou du réseau
local.

Node.js + Express 5 côté serveur, Bootstrap 5 et modules ES natifs dans le navigateur (aucun
framework, aucune étape de build).

![UltraStarWebManager : menu, recherche, filtres et grille de pochettes (artiste, titre et année sur chaque pochette)](img/Accueil.png)

## Fonctionnalités

- **Grille des chansons** avec pochettes : artiste, titre et année en haut de chaque pochette,
  icônes rondes pour les vidéos, les avertissements (icône outils), les duos et les pistes
  instrumentales (`#INSTRUMENTAL`, note de musique), et boutons pour la fenêtre Info et les
  playlists.
- **Vue tableau** : les mêmes chansons en liste à lignes alternées (mini-pochette, artiste, titre,
  année, icônes, actions), triées d'un clic sur les en-têtes de colonnes ; le choix est mémorisé.
- **Filtres rapides** (dans le navigateur) : recherche par artiste/titre (sans tenir compte des
  accents ni du type d'apostrophe, `'` ou `’`), puis fenêtres à choix multiples **Artiste, Langue, Décennie, Genre, Édition, Tags** avec le
  nombre de chansons et les images de catégories d'UltraStar, plus les filtres **Duos**,
  **Instrumental** (chansons avec une piste `#INSTRUMENTAL`), **Difficulté** (Facile / Moyen /
  Difficile : tiers de votre bibliothèque selon la difficulté à chanter) et **Avertissements** (par
  type). Les filtres sont gardés dans l'adresse.
- **Extrait audio** : 30 secondes à partir de `#PREVIEWSTART` (ou du medley, ou de 30 % de la
  chanson), avec fondu, barre de progression cliquable et volume mémorisé.
- **Vidéo muette** synchronisée avec l'extrait, décalée de `#VIDEOGAP` comme UltraStar Deluxe.
- **Juke box** : enchaîne une playlist ou les chansons affichées, en extraits ou en chansons
  complètes, à volume homogène (ReplayGain) ; affichage **Soirée** en plein écran (vidéo, carte de
  la chanson, paroles) ou barre de lecture pour vérifier une playlist à l'oreille.
- **Vérification et conversion vidéo** : format, codec et résolution dans la fenêtre Info ; un
  avertissement pour toute vidéo qui n'est pas en MP4 H.264 ou dépasse 1080p, avec conversion en
  un clic (niveau écriture, ffmpeg nécessaire).
- **Fenêtre Info** d'une chanson (niveau écriture : un bouton à côté du dossier copie son chemin
  complet dans le presse-papiers) : informations, synchronisation, version du format, fichiers
  présents ou absents (dont les pistes `#VOCALS` et `#INSTRUMENTAL`), **ReplayGain** du fichier audio, statistiques, avertissements et tous les
  autres en-têtes du `.txt`.
- **Contrôle des fichiers** : chaque chanson liste ses problèmes (en-têtes ou fichiers manquants,
  année, langue ou édition absente — `#EDITION` sert au tri dans UltraStar Deluxe —, ligne de fin
  absente, encodage autre que UTF-8 sans BOM exigé par le format 1.1.0, caractères mal encodés
  comme `Ã©` au lieu de `é`, format antérieur à 1.1, noms de dossier ou de fichiers ne suivant pas
  `Artiste - Titre [suffixe]`…).
- **Playlists** : les fichiers `.upl` de `PLAYLIST_DIR` deviennent un filtre **Playlists**, chacun
  illustré par une mosaïque de ses premières pochettes. Pendant la lecture, le bouton **Playlists**
  de la barre du bas les liste, cochées quand elles contiennent la chanson : cocher l'ajoute,
  décocher la retire (niveau écriture) ; le bouton playlist de chaque pochette fait de même.
  **Nouvelle playlist** (niveau écriture), dans le filtre Playlists, demande son nom et son nom de
  fichier.
- **MusicBrainz et Discogs** (niveau écriture) : chercher l'écriture exacte de **l'artiste et du
  titre**, **l'année, la langue et le genre** d'une chanson sur
  [MusicBrainz](https://musicbrainz.org/) ou [Discogs](https://www.discogs.com/) (année de
  première sortie, styles et genres ; jeton gratuit `DISCOGS_TOKEN` nécessaire), ainsi qu'une
  **pochette**, et garder les valeurs choisies.
- **Modification** (niveau écriture) : double-cliquer sur **Artiste, Titre, Langue, Genre, Année,
  Édition, Tags, Créateur**, la **synchronisation** (BPM, GAP, VIDEOGAP, début de l'extrait, début
  et fin du medley, START, END), les **fichiers** (musique, vidéo, pochette, fond) ou, pour un
  duo, les **noms des chanteurs (P1 / P2)** dans la fenêtre Info pour les modifier sur place, en
  choisissant une valeur existante ou en en créant une ; sauvegarde datée, encodage d'origine
  conservé.
- **Corrections en masse** (niveau écriture, menu ☰ › _Corrections en masse_) : simuler
  d'abord, choisir les fichiers, puis appliquer avec une barre de progression. Outils :
  conversion en UTF-8 sans BOM ; conversion des vidéos en MP4 H.264 par lots en tâche de fond ;
  **conversion de la musique en MP3** (M4A, OGG, FLAC, WAV ou WAV renommé `.mp3` ; une ligne par
  fichier, la musique d'un duo est convertie une fois et tous les `.txt` suivent) ; **passage au
  format 1.1.0** (ajoute `#VERSION:1.1.0` et `#AUDIO` à côté de `#MP3`, qui est gardé ; renomme
  `#AUTHOR`, `#DUETSINGERP1/2`, `#PREVIEW` ; retire `#ENCODING` ; UTF-8 sans BOM ; fichiers en
  mode relatif laissés de côté), avec la liste des changements de chaque fichier. Cet onglet
  n'apparaît que si l'avertissement **Format antérieur à 1.1** est activé dans Préférences ›
  Avertissements (désactivé par défaut). UltraStar World Party refuse les fichiers 1.1.0.
  **Fusion des `.txt` instrumentaux** : une copie « instru » aux mêmes notes que le `.txt` normal
  devient son en-tête `#INSTRUMENTAL`. Chaque outil a son aide dans une bulle **?**.
- **Réparation des playlists** (niveau écriture, Corrections en masse › _Playlists_, ou le petit bouton
  rond outils sur la vignette d'une playlist dans le filtre Playlists, quand elle a des lignes sans chanson) : pour chaque ligne cassée,
  les chansons les plus proches sont proposées avec un score de ressemblance (accents,
  ponctuation, parenthèses, marque de duo et mots de liaison comme `feat.`, `&`, `et` ignorés ; la
  meilleure est choisie d'office à partir de 85 %). Choisir une suggestion ou **Autre chanson…**
  (recherche dans la bibliothèque) — la ligne prend le nom actuel de la chanson —, **Retirer de la
  playlist** ou **Ne rien changer**. Quand c'est la chanson qui est mal écrite (`Michael Jones-`),
  **Corriger plutôt la chanson** lui donne l'écriture de la playlist (sauvegarde ; les autres
  playlists suivent). Une écriture par playlist, sauvegardée avant, refusée si elle a changé
  depuis la simulation. Avec `ULTRASTAR_DIR`, le journal d'UltraStar Deluxe (`Error.log`, dernière
  session) est aussi utilisé : une ligne cassée qu'il a signalée est marquée, et une ligne qu'il a
  refusée alors que la chanson existe est listée à part, avec un lien vers la chanson et vers
  l'éditeur de la playlist ; la pastille les compte aussi.
  UltraStar Deluxe ignore les majuscules mais **pas les accents ni les espaces** : une ligne
  retrouvée seulement par la comparaison souple de l'outil (`La Boheme` pour `La Bohème`, `Ã ` pour
  `à`) est signalée **écriture différente** ; sa correction reprend l'écriture de la chanson (ou
  retire la ligne si la playlist a déjà la bonne). Les réparations comparent les lignes au
  caractère près : une ligne correcte voisine n'est jamais touchée.
- **Éditeur de playlist** (niveau écriture, _Éditer la playlist_ dans l'onglet Playlists) : chaque
  ligne avec son état tel qu'UltraStar Deluxe le verra (trouvée / écriture différente /
  introuvable), modifiable (`Artiste : Titre`, avec la bibliothèque en suggestions), déplaçable et
  supprimable ; ajout de lignes, renommage de la playlist, **Corriger les écritures** en un clic.
  _Vérifier les changements_ montre ce qui va changer (+ajouts, −retraits, ordre, nom), puis
  _Enregistrer_ réécrit le fichier (en-tête, encodage et fins de ligne conservés, sauvegarde
  datée, refus si le fichier a changé entre-temps).
  En bas de l'onglet Playlists, un lien discret **crée ou met à jour `all.upl`**, la playlist de
  toutes les chansons (une ligne par artiste/titre, écriture exacte, triées par artiste puis
  titre ; en-tête et nom conservés, sauvegarde avant), après avoir affiché le bilan.
- **Préférences** (admin, menu ☰ › _Paramètres_) : **norme de nommage** de chaque
  élément (dossier, `.txt`, `.txt` de duo, audio, vidéo, pochette, fond, voix, instrumental), avec
  un interrupteur, un modèle modifiable comme `{artist} - {title} [CO]` et un exemple en direct ;
  **sauvegardes** ; **avertissements** détectés ou non.
- **Renommer selon la norme** (niveau écriture) : depuis l'avertissement de nommage d'une chanson,
  une fenêtre liste le dossier et chaque fichier (nom actuel → nom proposé, modifiable, avec les
  conflits) et les changements de chaque `.txt`, puis renomme tout d'un coup, avec annulation.
- **Supprimer une chanson** (admin) : depuis la fenêtre Info, supprime tout le dossier ou seulement
  le `.txt`, après avoir montré les fichiers concernés. Tout est déplacé dans `BACKUP_DIR` (les
  dossiers dans `BACKUP_DIR/deleted/`) : les remettre en place pour restaurer, ou vider ce dossier
  pour libérer la place disque.
- **UltraStar Deluxe** (avec `ULTRASTAR_DIR`, lecture seule) : nombre de passages et meilleurs
  scores lus dans `Ultrastar.db` dans la fenêtre Info, et tri **Les plus chantées** ; un bouton
  **journal** liste les avertissements et erreurs de la dernière session d'UltraStar Deluxe
  (`Error.log`), avec un lien vers chaque chanson concernée, et les scores dont la chanson n'est
  plus retrouvée (renommée ou supprimée).
- **Paroles synchronisées** : toutes les phrases de la chanson, la syllabe chantée en surbrillance
  au rythme de la musique, pour repérer un décalage ; tester un décalage de ± 10 / 50 ms, puis
  l'appliquer à `#GAP` (niveau écriture).
- Bouton **Actualiser** pour relire la bibliothèque et les images des catégories (décennies,
  éditions, langues, tags) sans redémarrer le serveur.
- **Inviter des amis** : un QR code de l'adresse réseau du serveur, à scanner avec l'appareil photo
  d'un téléphone pendant une soirée karaoké.
- **Niveaux d'accès** pour le partage sur le réseau local : lecture (peut être publique) <
  écriture < admin.
- Interface **anglaise et française**, adaptée au téléphone : barre du haut compacte (logo et menu ☰ : À propos, Corrections en masse, journal d'UltraStar Deluxe, Paramètres avec la langue, connexion / déconnexion), bouton « Filtres » qui déplie les
  pastilles sur téléphone, zones tactiles de 44 px, bouton de lecture toujours visible sur écran tactile.

## Prérequis

- Windows, macOS ou Linux avec **Node.js 22.9 ou plus récent** (LTS conseillée)
- Une bibliothèque de chansons UltraStar (`.txt` + fichiers audio/vidéo/pochette)
- Facultatif : une installation d'**UltraStar Deluxe**, pour ses images de catégories (dossier
  `covers`), ses scores (`Ultrastar.db`, Node.js **22.13** ou plus récent nécessaire pour le module
  intégré `node:sqlite`) et son journal (`Error.log`)
- Facultatif : **ffmpeg** (avec `ffprobe`), pour convertir les vidéos et la musique, et calculer le
  ReplayGain

## Démarrage rapide

```bash
npm install
copy .env.example .env      # Windows (cp sous macOS/Linux), puis renseigner SONG_DIR ou ULTRASTAR_DIR
npm run dev                 # redémarre automatiquement à chaque modification
```

Ouvrir <http://127.0.0.1:3000>. Sur ce PC, l'accès est complet (admin), sans clé.

## Configuration (`.env`)

| Variable              | Description                                                                                                                            |
| --------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| `PORT`                | Port HTTP (par défaut `3000`)                                                                                                          |
| `HOST`                | `127.0.0.1` = ce PC seulement (par défaut) ; `0.0.0.0` = réseau local                                                                  |
| `SONG_DIR`            | Dossier racine des chansons UltraStar                                                                                                  |
| `PLAYLIST_DIR`        | Dossier des playlists `.upl`                                                                                                           |
| `ULTRASTAR_DIR`       | Facultatif : dossier d'installation d'UltraStar Deluxe (lecture seule) : `covers/`, `Ultrastar.db` (scores), `Error.log`, `config.ini` |
| `CATEGORY_COVERS_DIR` | Ancienne variable, remplace `ULTRASTAR_DIR\covers` si elle est renseignée                                                              |
| `READ_KEY`            | Clé de **lecture** (parcourir, écouter) — **vide = lecture publique**                                                                  |
| `WRITE_KEY`           | Clé d'**écriture** (modifier les en-têtes, pochettes, playlists, actualiser la bibliothèque)                                           |
| `ADMIN_KEY`           | Clé **admin** (écriture + suppression)                                                                                                 |
| `ALLOWED_HOSTS`       | Noms d'hôte supplémentaires acceptés dans l'en-tête `Host`, séparés par des virgules                                                   |
| `TRUST_LOCALHOST`     | `true` (par défaut) : les requêtes de ce PC sont admin sans clé                                                                        |
| `SESSION_DAYS`        | Durée d'une connexion (par défaut `30`)                                                                                                |
| `BACKUP_DIR`          | Sauvegardes datées des fichiers modifiés (par défaut : `backups/` dans le projet)                                                      |
| `SETTINGS_FILE`       | Préférences enregistrées depuis l'interface (par défaut : `settings.json` dans le projet, ignoré par git)                              |
| `DISCOGS_TOKEN`       | Facultatif : jeton personnel Discogs (discogs.com › Settings › Developers), active la recherche Discogs                                |
| `FFMPEG_PATH`         | Chemin complet de `ffmpeg.exe` (`ffprobe.exe` à côté) ; vide = `ffmpeg` du `PATH`                                                      |

Les chemins peuvent contenir des espaces et des parenthèses, sans guillemets, par exemple
`ULTRASTAR_DIR=C:\Program Files (x86)\UltraStar Deluxe`.

Si `SONG_DIR` est vide, l'outil prend `SongDir1` du `config.ini` d'UltraStar Deluxe ; si
`PLAYLIST_DIR` est vide, `ULTRASTAR_DIR\playlists`.

## Utilisation de l'interface

**Barre du haut** — Le menu ☰ à gauche regroupe **À propos** (état du serveur, niveau d'accès et
version, aussi ouvert par le logo à droite), **Inviter des amis** (QR code), **Corrections en
masse**, le **journal d'UltraStar Deluxe** et les **Paramètres** (normes de nommage, sauvegardes,
avertissements, langue), plus la connexion / déconnexion. Un point rouge sur le menu signale un
serveur injoignable ou des playlists à réparer. Le champ de recherche est au milieu.

![Le menu ☰ : À propos, Corrections en masse, journal d'UltraStar Deluxe, Paramètres et langue](img/menu.png)

**Filtres** — Les puces ouvrent une fenêtre de tuiles (toucher pour choisir plusieurs valeurs).
Plusieurs valeurs d'une même puce se combinent avec OU, des puces différentes avec ET : _French OU
English, ET années 1990_. La fenêtre **Artiste** liste les artistes par ordre alphabétique, avec une
recherche pour les longues listes ; les écritures qui ne diffèrent que par la casse, les accents ou
les espaces comptent pour un seul artiste (un duo comme _A & B_ reste à part). **Duos**, **Instrumental** et **Avertissements** s'activent ou se
désactivent ; **Réinitialiser** efface tout sauf le tri. À côté du menu de tri : la bascule
**Vignettes | Tableau**, l'interrupteur **Vidéos**, le bouton **Juke box** et le bouton
**Actualiser** (niveau écriture).
**Tri** : artiste, titre, année, **Ajoutées récemment** (date de création du dossier : un dossier
copié prend la date de la copie, même si ses fichiers gardent leurs anciennes dates), **Modifiées
récemment** (dernière modification du `.txt`, y compris par cet outil) ou **Les plus chantées**
(passages dans UltraStar Deluxe, puis meilleur score ; proposé quand `Ultrastar.db` est lisible).
UltraStar Deluxe reconnaît une chanson à son artiste et à son titre : les renommer détache son
historique.

![Le filtre Décennie : tuiles avec les images de catégories d'UltraStar Deluxe et leur nombre de chansons](img/Filtres.png)

**Images de catégories** — Avec `ULTRASTAR_DIR`, les tuiles et la fenêtre Info affichent les
images d'UltraStar Deluxe ; sinon des initiales :

| Facette  | Image cherchée dans `covers/`                                   |
| -------- | --------------------------------------------------------------- |
| Langue   | `Language/French.jpg` (gère aussi `Finish.jpg` pour le finnois) |
| Décennie | `Decade/1990.jpg`, puis `1990.jpg`                              |
| Édition  | `ABBA.jpg`, `Duo.jpg`… (racine de `covers`)                     |
| Tags     | `tag/love_song.jpg` (`_` remplace une espace)                   |

La correspondance ignore la casse et les accents. Le dossier est seulement lu, jamais copié ni
modifié.

**Extrait audio** — Survoler une pochette et cliquer sur ▶ (cliquer à nouveau pour mettre en
pause). L'extrait commence à `#PREVIEWSTART`, sinon au début du medley (`#MEDLEYSTARTBEAT`), sinon
à 30 % de la chanson, et dure 30 secondes avec un fondu. La barre de lecture montre toute la
chanson avec l'extrait en surbrillance : cliquer, glisser ou utiliser les flèches pour s'y
déplacer — un nouvel extrait commence à cet endroit. `Échap` arrête la lecture.

**Vidéo** — Quand `#VIDEO` est dans un format lisible par les navigateurs (`.mp4` H.264/VP9,
`.webm`), elle est lue **sans le son** au-dessus de la barre de lecture, synchronisée avec
l'extrait, à _temps de la chanson + `#VIDEOGAP`_ comme UltraStar Deluxe. Les navigateurs ne lisent
pas `.avi`, `.mkv`, `.mpg` ni l'ancien MPEG-4 Part 2 : pas de vidéo pour ces chansons.

![Une chanson en lecture : vidéo sans le son au-dessus de la barre de lecture, pochette jouée encadrée](img/Video.png)

**Vue tableau** — La bascule **Vignettes | Tableau** à côté du menu de tri affiche les mêmes
chansons dans un tableau à lignes alternées : bouton de lecture, mini-pochette, artiste, titre,
année, icônes vidéo / avertissements / duo / instrumental et boutons Info et playlists. Cliquer sur
l'en-tête **Artiste**, **Titre** ou **Année** trie la liste (le menu de tri et l'adresse suivent) ;
les autres tris restent dans le menu. Les filtres, le chargement par pages et la chanson en lecture
sont conservés au changement de vue. Le choix est retenu par le navigateur. Sur téléphone, la
colonne Année est masquée.

**Juke box** (niveau lecture) — Le bouton **Juke box** enchaîne les chansons sans que personne ne
touche à rien. Choisir quoi jouer (les **chansons affichées**, après filtres et dans l'ordre du tri,
ou une **playlist** dans son ordre), **extraits** (30 s) ou **chansons complètes**, **aléatoire**,
**recommencer à la fin**, et l'affichage :

- **Plein écran (soirée)**, pour une télé branchée sur le PC : la vidéo en plein écran, sans le son
  et calée sur la musique (`#VIDEOGAP`), avec une carte (pochette, artiste, titre, année, genre,
  langue) les premières secondes, puis un petit rappel ; sans vidéo lisible, le fond `[BG]` ou la
  pochette, avec la carte affichée tout du long. Les paroles défilent en bas (phrase en cours,
  syllabe chantée en couleur, phrase suivante ; une couleur par chanteur dans un duo). Les commandes
  et le curseur se masquent après quelques secondes ; l'écran reste allumé.
- **Barre de lecture**, pour vérifier une playlist à l'oreille en travaillant dans une autre
  fenêtre : boutons précédent / suivant et position (`7 / 42`) ajoutés à la barre habituelle.

Le volume est homogénéisé avec le ReplayGain des chansons (une chanson sans tag est lue comme à
0 dB). Une chanson illisible est sautée sans message. Touches : `Espace` lecture / pause, `←` / `→`
précédente / suivante, `Échap` quitte le plein écran (le Juke box continue dans la barre). Lancer
l'extrait d'une pochette ou ouvrir la fenêtre Paroles arrête le Juke box. Rien n'est jamais écrit.

**Fenêtre Info** — Le bouton **(i)** en bas à gauche d'une pochette ouvre une fenêtre, relue dans
le `.txt` à chaque ouverture : informations (langues, éditions, tags avec leurs images, année,
créateur, chanteurs d'un duo), synchronisation (BPM, GAP, VIDEOGAP, début de l'extrait, medley,
START/END), fichiers (✔ présent, ✘ absent ; aussi les pistes `#VOCALS` et `#INSTRUMENTAL` quand le
`.txt` les déclare) et version du format, statistiques (notes, phrases),
avertissements et tous les autres en-têtes.
Le triangle devant chaque titre replie ou déplie la catégorie : seule **Informations** est ouverte au
départ, et les catégories ouvertes le restent d'une chanson à l'autre jusqu'au rechargement de la page.

![Fenêtre Info : pochette, badges année, duo, vidéo et avertissements, puis les informations modifiables](img/Infos.png)

**Avertissements** — Une icône ronde **outils** sur une pochette (sous l'icône vidéo) signale des
problèmes dans son `.txt` : la survoler pour la liste, ou ouvrir la fenêtre Info. La puce
**Avertissements** ouvre la liste des types
d'avertissement (avec **Tous les avertissements** en tête), chacun avec son nombre de chansons.

![Avertissements d'une chanson dans la fenêtre Info, avec les boutons de conversion](img/Infos_correction.png)

**Paroles** — Le bouton **Paroles** de la fenêtre Info joue la chanson entière et affiche toutes les
phrases, la syllabe chantée en surbrillance au moment prévu par le fichier (BPM, `#GAP`) : un
décalage avec la musique se voit tout de suite. Les boutons **Décalage testé** (−50, −10, +10,
+50 ms) déplacent la surbrillance sans rien écrire ; **Appliquer au GAP** (niveau écriture)
enregistre le nouveau `#GAP`, avec sauvegarde avant. Cliquer sur une phrase la fait écouter
depuis juste avant. Les notes dorées sont en jaune, le freestyle et le rap en italique ; les phrases
d'un duo indiquent P1 ou P2.
L'interrupteur **Vidéo** affiche la vidéo de la chanson au-dessus des paroles, sans le son et placée
comme dans UltraStar Deluxe (temps vidéo = temps de la musique + `#VIDEOGAP`) : son propre
**décalage testé** (−0,5, −0,1, +0,1, +0,5 s) la déplace en direct, et **Appliquer au VIDEOGAP**
(niveau écriture) enregistre la nouvelle valeur, avec sauvegarde avant.
L'interrupteur **Instrumental** (chansons avec une piste `#INSTRUMENTAL`) joue la version sans la
voix, au même instant de la chanson, pour chanter dessus ; le choix est gardé pour la chanson suivante.

![Fenêtre Paroles : la phrase chantée en gras, sa syllabe en cours en surbrillance](img/Lyrics.png)

**Playlists** — Indiquer dans `PLAYLIST_DIR` le dossier des playlists UltraStar (ou
`ULTRASTAR_DIR`). Chaque fichier `.upl` (lignes `Artiste : Titre`) est relié à la bibliothèque par
l'artiste et le titre et apparaît dans le filtre **Playlists**. Dans la barre du bas, le bouton
**Playlists** (♫) ouvre un menu de toutes les playlists, cochées quand elles contiennent la chanson
en cours. Avec le niveau écriture, **cocher** ajoute la chanson à la fin de la playlist (jamais deux
fois) et **décocher** la retire. Chaque changement garde l'encodage et les fins de ligne du
fichier, fait une sauvegarde datée dans `BACKUP_DIR/_playlists/`, écrit de façon atomique et est
refusé si la playlist a été modifiée ailleurs depuis l'ouverture du menu.

**MusicBrainz** (niveau écriture, internet nécessaire) — Dans la fenêtre Info, le bouton
**MusicBrainz · Discogs** cherche la chanson par artiste et titre : mots exacts d'abord, puis, si
rien n'est trouvé, le titre sans marque de duo et l'artiste mot par mot sans mots de liaison
(`Stone et Charden` trouve `Stone & Charden`), puis n'importe quel mot de l'artiste. Choisir
l'enregistrement qui correspond (album, année et pertinence affichés ; un lien l'ouvre sur
musicbrainz.org) : **l'artiste et le titre** (écriture exacte), **l'année** (première sortie), les
**langues** (langue des paroles de ses disques, écrite à la façon d'UltraStar : `French`,
`English`…) et les **genres** (votes sur l'enregistrement, son album et son artiste) s'affichent à
côté des valeurs actuelles. Cocher ce qu'il faut garder (seules les valeurs manquantes sont cochées
au départ ; l'artiste et le titre jamais) et **Appliquer**, avec les mêmes précautions
d'enregistrement que ci-dessous. Le serveur interroge MusicBrainz lui-même (User-Agent identifié,
une requête par seconde au plus, réponses en cache).

**Discogs** (niveau écriture, internet et `DISCOGS_TOKEN` nécessaires) — La même fenêtre a un
choix **MusicBrainz | Discogs** (le dernier choix est retenu par le navigateur). Discogs décrit des
disques : la chanson est cherchée dans les listes de titres des **masters** (un master regroupe
toutes les éditions d'un disque et porte l'année de **première sortie**, la bonne pour `#YEAR`),
puis des éditions. Discogs enregistre les titres de pistes sans apostrophe : elles sont donc retirées
de la recherche (`I'm Looking Through You` est cherché comme `Im Looking Through You`). Les disques
pirates (« Unofficial Release ») passent en dernier, et une recherche qui ne trouve que des pirates
continue avec les recherches plus larges. Les disques qui portent le nom de la chanson (singles)
passent en tête. Valeurs proposées : l'artiste tel qu'il est crédité (sans les numéros
d'homonymes comme `Sloane (2)`), le titre exact de la piste, l'année, et les **styles puis
genres** du disque pour `#GENRE`. Discogs ne donne pas la langue : utiliser MusicBrainz pour
`#LANGUAGE`. Créer un jeton personnel sur discogs.com › Settings › Developers › _Generate new
token_ et ajouter `DISCOGS_TOKEN=…` au `.env`. Les boutons affichent le logo de chaque site si
`public/img/sources/musicbrainz.png` et `discogs.png` existent (les logos officiels ne sont pas
fournis : ce sont des marques de leurs propriétaires), sinon une icône générique ; sur
téléphone, seuls les logos s'affichent.

**Pochette** — Les deux sources proposent aussi une pochette : l'image du disque sur Discogs, la
face avant de l'album dans le [Cover Art Archive](https://coverartarchive.org/) pour MusicBrainz
(1200 px quand elle existe). L'image proposée s'affiche à côté de l'actuelle (relayée par le
serveur) ; elle n'est cochée d'office que si la chanson n'a pas de pochette. Appliquer la
télécharge (en HTTPS depuis Discogs ou le Cover Art Archive seulement, vraie image JPEG/PNG
seulement, 15 Mo au plus), l'enregistre dans le dossier de la chanson sous le nom de la norme
(`Artiste - Titre [CO].jpg`) — un fichier existant de ce nom est d'abord sauvegardé — et met à
jour `#COVER`. Une ancienne pochette d'un autre nom reste dans le dossier.

**Modification** (niveau écriture) — Dans la fenêtre Info, **double-cliquer** sur la valeur
d'**Artiste**, **Titre**, **Langue**, **Genre**, **Année**, **Édition**, **Tags**, **Créateur** ou,
pour un duo, **Chanteur 1 / Chanteur 2** (ou cliquer sur le ✏ qui apparaît au survol, toujours
visible sur écran tactile) pour la modifier sur place. Artiste, titre, année et chanteurs sont un
simple champ texte (Entrée enregistre, Échap annule ; un nom de chanteur peut contenir des
virgules ; les anciens fichiers avec `#DUETSINGERP1` / `#DUETSINGERP2` gardent ces en-têtes). Les
autres champs proposent les valeurs déjà utilisées dans la bibliothèque (en choisir une garde son
écriture exacte) ou en acceptent une nouvelle : Entrée pour ajouter, × pour retirer.
**Enregistrer** avec ✓ ou Entrée dans un champ vide ; **annuler** avec ✕ ou Échap. L'enregistrement :

1. est refusé si le fichier a été modifié ailleurs depuis son affichage (par exemple dans Yass) ;
2. copie l'original dans `backups/<dossier de la chanson>/<fichier>.<date>.txt` (historique
   conservé) ;
3. réécrit le fichier de façon atomique, en ne changeant **que les lignes d'en-tête modifiées** et
   en gardant son encodage (UTF-8, UTF-8 avec BOM ou Windows-1252) et ses fins de ligne. Un
   caractère qui n'existe pas en Windows-1252 (emoji, écritures asiatiques…) est refusé plutôt que
   corrompu ;
4. met à jour la grille et les filtres immédiatement.

**Synchronisation** — BPM, GAP (ms), VIDEOGAP (s, peut être négatif), début de l'extrait (s),
début et fin du medley (beats, fin après début), START (s) et END (ms) se modifient en nombres
bruts, avec un point ou une virgule ; le fichier garde son propre séparateur décimal. Une valeur
vide retire l'en-tête (BPM est obligatoire). Changer le BPM ou le GAP décale toutes les notes : à
réserver à une correction connue.

**Fichiers** — Dans la partie **Fichiers**, la musique, la vidéo, la pochette et le fond se
modifient de la même façon : le double-clic ouvre la liste des fichiers du dossier de la chanson
qui conviennent (images pour la pochette et le fond, fichiers audio pour la musique…). En choisir
un corrige un avertissement « fichier introuvable » ; **aucun** retire l'en-tête (pas pour la
musique). La musique met à jour `#AUDIO` et/ou `#MP3`, selon ceux présents dans le fichier. Un nom
qui n'est pas dans le dossier, ou du mauvais type, est refusé.

**Artiste et titre** ne peuvent pas être vides. Un changement s'applique aussi aux autres `.txt` du
dossier qui sont la même chanson (solo, duo… ; la marque de duo comme `[DUET]` reste sur le titre
du duo) et à chaque ligne `Artiste : Titre` des playlists, chaque fichier avec sa sauvegarde
datée. Les scores déjà enregistrés par UltraStar Deluxe restent sous l'ancien artiste et l'ancien
titre. Utiliser ensuite **Renommer selon la norme** pour que le dossier et les fichiers suivent.

**Musique pas en MP3** (niveau écriture, ffmpeg nécessaire) — Une chanson dont la musique est en
M4A, OGG, FLAC, WAV…, ou un « faux MP3 » (un WAV nommé `.mp3`), reçoit l'avertissement **Musique
pas en MP3** : le MP3 est le format le plus compatible et le seul qui reçoit le ReplayGain.
**Convertir en MP3** montre ce qui va se passer, puis encode la musique (VBR qualité 2, environ
190 kbit/s). Pour une autre extension, `<nom>.mp3` est créé et `#MP3` / `#AUDIO` est mis à jour dans
chaque `.txt` du dossier qui utilise le fichier ; l'original est retiré dès qu'aucun `.txt` ne
l'utilise plus. Un faux MP3 est remplacé sous le même nom. L'original est sauvegardé avant, sauf si
cette sauvegarde est désactivée dans **Préférences › Sauvegardes**.

**Encodage** (niveau écriture) — Le format 1.1.0 exige l'UTF-8 sans BOM. Quand une chanson est en
Windows-1252 ou a un BOM, son avertissement dans la fenêtre Info propose **Convertir en UTF-8** :
mêmes précautions (contrôle des changements, sauvegarde datée, écriture atomique), même texte et
mêmes fins de ligne ; le serveur vérifie que le nouveau fichier redonne exactement le même texte
avant de l'écrire.

**Caractères mal encodés** (niveau écriture) — Certains fichiers contiennent du texte enregistré
en UTF-8, relu en Windows-1252 puis réenregistré : `Ã ` au lieu de `à`, `Ã©` au lieu de `é`, `â€™`
au lieu de `’`. La chanson reçoit l'avertissement **Caractères mal encodés** (l'analyse s'arrête à
la ligne de fin `E`). **Voir la réparation** liste chaque ligne avant et après ; **Réparer** écrit
ensuite le fichier avec les précautions habituelles, en gardant son encodage et ses fins de ligne.

**Format 1.1.0** (niveau écriture) — Avec l'avertissement **Format antérieur à 1.1** activé dans
les préférences, la fenêtre Info propose **Voir la conversion** sous cet avertissement : la liste
des lignes d'en-tête modifiées, puis **Convertir en 1.1.0** (mêmes règles que la conversion en
masse).

**Conversion vidéo** (niveau écriture, [ffmpeg](https://ffmpeg.org/) nécessaire, par exemple
`winget install ffmpeg`, puis `FFMPEG_PATH` dans `.env`) — Le format vidéo conseillé est le **MP4
H.264** : léger à décoder pour UltraStar Deluxe (qui décode sur le processeur) et lisible par les
navigateurs. Toute autre vidéo (`.avi`, `.mkv`, MP4 en HEVC, VP9, MPEG-4 Part 2…) reçoit un
avertissement, de même que toute vidéo de plus de 1080p (4K…) : lourde à décoder, sans gain
visible derrière les paroles. La fenêtre Info affiche le format et la résolution de la vidéo (lus
dans l'en-tête MP4 sans ffmpeg ; avec `ffprobe` pour les autres formats) et, sous
l'avertissement, un bouton **Convertir la vidéo en MP4 H.264** :

1. une simulation dit d'abord ce qui va se passer et demande confirmation ;
2. ffmpeg convertit en tâche de fond (barre de progression ; une conversion à la fois) : H.264
   High, CRF 22, image clé toutes les 2 s (démarrage et déplacement rapides), sans piste audio
   (UltraStar joue le MP3 de la chanson), `faststart`, **résolution d'origine conservée**, sauf
   au-delà de 1920 × 1080 où la vidéo est réduite pour tenir en 1080p, proportions gardées
   (jamais agrandie) ;
3. le résultat est vérifié (doit être du MP4 H.264), la vidéo d'origine est copiée dans
   `BACKUP_DIR`, puis `clip.avi` devient `clip.mp4`, `#VIDEO` est mis à jour dans le `.txt` (avec
   sa propre sauvegarde) et l'original est retiré du dossier ; un MP4 dans un autre codec est
   remplacé sous le même nom. En cas d'échec, le dossier de la chanson reste tel quel.

**Noms de fichiers** — Le format 1.1.0 demande que le fichier audio porte le nom du dossier, que la
pochette se termine par `[CO]`, le fond par `[BG]`, et que les fichiers voix / instrumental portent
`[VOC]` / `[INSTR]` ; il ne fixe pas de règle pour le dossier et le `.txt`. Selon l'usage de la
communauté (comme dans Karedi), chaque nom est comparé à `Artiste - Titre` (d'après `#ARTIST` et
`#TITLE`) :

| Élément            | Nom attendu                                                    |
| ------------------ | -------------------------------------------------------------- |
| dossier            | `Artiste - Titre`                                              |
| fichier chanson    | `Artiste - Titre.txt` ; duo : `Artiste - Titre [DUET].txt`     |
| audio, vidéo       | `Artiste - Titre.<ext>`                                        |
| pochette, fond     | `Artiste - Titre [CO].<ext>`, `Artiste - Titre [BG].<ext>`     |
| voix, instrumental | `Artiste - Titre [VOC].<ext>`, `Artiste - Titre [INSTR].<ext>` |

La casse, les accents et les espaces en trop sont ignorés ; un caractère interdit par Windows dans
les noms de fichiers (`/ : ? *…`) peut être retiré ou remplacé par `-`, `_` ou une espace (`AC/DC`
→ `AC-DC`) ; une marque de duo à la fin du titre (`[DUET]`, `(Duet)`, `- DUO`) est ignorée pour le
dossier et les médias. Chaque élément mal nommé a son propre avertissement, avec le nom attendu.

**ReplayGain** — La fenêtre Info affiche les tags ReplayGain du fichier audio (gain du morceau et
de l'album en dB, crête), lus dans son tag ID3v2 (`TXXX:REPLAYGAIN_*`, écrit par foobar2000,
mp3tag, beets…) ou APEv2 (écrit par MP3Gain). Seuls quelques Ko du fichier sont lus, à
l'ouverture de la fenêtre ; rien n'est écrit.
Les MP3 sans ReplayGain reçoivent un avertissement. Dessous, **Calculer le ReplayGain** mesure la
chanson avec ffmpeg (filtre `replaygain`, référence 89 dB comme MP3Gain) et affiche le gain et la
crête ; **Écrire dans le MP3** les enregistre en `REPLAYGAIN_TRACK_GAIN` / `REPLAYGAIN_TRACK_PEAK`
dans le tag ID3. Seul le tag est réécrit (même version ID3, autres cadres comme la pochette
conservés à l'octet près) ; les données audio ne sont pas touchées. Le MP3 est sauvegardé avant et
écrit de façon atomique.

**Musique et vidéo dans le même fichier** — Certaines chansons utilisent le même MP4 pour `#MP3`
(ou `#AUDIO`) et `#VIDEO` : elles reçoivent un avertissement et ne sont jamais converties (la
conversion supprime la bande son). Sous cet avertissement, **Créer le MP3** extrait la bande son
dans `<nom de la vidéo>.mp3` (ffmpeg, LAME VBR qualité 2) et y fait pointer `#AUDIO` et/ou `#MP3`,
selon ceux utilisés par le fichier ; la vidéo n'est pas touchée et peut ensuite être convertie
normalement. Quand une autre version de la chanson dans le même dossier (par exemple `[DUET]`) a
déjà créé ce MP3, il est simplement réutilisé.

**Corrections en masse** (niveau écriture) — Le menu ☰ › _Corrections en masse_ ouvre
la fenêtre des corrections en masse (son badge compte les lignes de playlist à réparer). Chaque outil fonctionne en trois temps :

![Fenêtre des corrections en masse : un onglet par outil, ici ReplayGain après une simulation](img/Bulks_corrections.png)

1. **Simuler** : liste les fichiers concernés ; rien n'est écrit.
2. **Choisir** : tous les fichiers sont cochés ; décocher ceux à laisser.
3. **Appliquer** : les fichiers sont traités par lots avec une barre de progression, puis un bilan
   indique ce qui a été converti et ce qui a échoué. Chaque fichier a sa sauvegarde datée ; un
   fichier modifié ailleurs depuis la simulation est ignoré, jamais écrasé. La grille est
   rechargée à la fin.

Outils (un onglet chacun) :

- **Encodage UTF-8** — convertit tous les fichiers en Windows-1252 ou avec BOM.
- **Vidéos MP4 H.264** — liste chaque vidéo à convertir (format, résolution, taille, et place
  nécessaire pour les sauvegardes des originaux). Choisir la **taille du lot** (5, 10, 20, 50 ou
  tout, 200 au plus) : le serveur convertit les vidéos suivantes de la sélection l'une après
  l'autre, en tâche de fond, en priorité basse pour que le PC reste utilisable. On peut fermer la
  fenêtre ou la page ; la rouvrir réaffiche l'avancement. **Arrêter après la vidéo en cours** ne
  laisse jamais de fichier à moitié converti. Ordre de grandeur sur un PC récent : 15 à 30 s pour
  un clip SD, 1 à 2 min en 1080p.
- **Pas en MP3** — convertit en MP3 les musiques signalées « pas en MP3 » (une ligne par fichier ;
  la musique partagée par un duo est convertie une fois), en tâche de fond, avec **Arrêter après
  la chanson en cours**.
- **Musique dans la vidéo** — liste les chansons dont le `#MP3` est le fichier vidéo et crée leur
  MP3 (comme **Créer le MP3** dans la fenêtre Info), en tâche de fond.
- **ReplayGain** — liste les MP3 sans ReplayGain (une ligne par fichier : un solo et un duo qui
  partagent le MP3 ne sont calculés qu'une fois), avec leur taille, puisque chaque MP3 est copié
  dans les sauvegardes avant l'écriture de son tag ID3. Traitement en tâche de fond par lots.
- **Playlists** — réparation des lignes cassées, éditeur de playlist et mise à jour de `all.upl`
  (voir plus haut).
- **Renommage** — renomme les dossiers et fichiers des chansons signalées « nommage », comme
  **Renommer** dans la fenêtre Info : ancien → nouveau nom pour chaque dossier, par lots de 20, et
  **Annuler ce renommage** juste après. Les chansons qui prendraient le même nom de dossier (souvent
  des doublons) sont laissées à renommer à la main.
- **Doublons** — rapport seulement : chansons présentes plusieurs fois (même artiste et même titre,
  accents et casse ignorés ; un duo et sa version solo ne comptent pas). **Comparer** affiche les
  exemplaires côte à côte et recommande celui à garder (audio présent, dossier normal, moins
  d'avertissements, partition plus complète…).
- **Format 1.1.0** — visible quand l'avertissement correspondant est activé (voir plus haut).
- **Instrumentaux** (admin) — quand un dossier contient un `.txt` normal et une copie « instru » aux
  mêmes notes, le `.txt` normal reçoit `#INSTRUMENTAL` (l'audio instrumental) et le `.txt` instru
  est copié dans les sauvegardes, puis supprimé ; les fichiers audio ne sont pas touchés.
  `#INSTRUMENTAL` est une balise du format 1.1.0 : UltraStar World Party refuse ces fichiers.

Un seul lot ffmpeg tourne à la fois.

## Partage sur le réseau local

L'outil est fait pour **ce PC ou un réseau local (intranet)**, jamais pour Internet.

1. Dans `.env` : `HOST=0.0.0.0`, au moins `WRITE_KEY` ou `ADMIN_KEY` (12 caractères ou plus,
   toutes différentes). Laisser `READ_KEY` vide pour que tout le monde puisse parcourir et écouter
   sans clé.
2. Démarrer le serveur : la console affiche les adresses à utiliser, par exemple
   `Network: http://192.168.1.20:3000`. Autoriser Node.js sur les **réseaux privés** quand le
   pare-feu Windows le demande.
3. Les autres appareils ouvrent cette adresse. Pour modifier, ils cliquent sur le bouton de
   connexion et saisissent une clé. Un lien de connexion `http://<adresse>:3000/login?key=…` peut
   aussi être ouvert une fois sur un téléphone : la clé est échangée contre un cookie de session
   et retirée de la barre d'adresse.
4. **Inviter des amis** (menu ☰, ou le bouton de **À propos**) : un grand QR code de l'adresse
   réseau, à scanner avec l'appareil photo du téléphone (même Wi-Fi). Les invités arrivent en
   lecture ; le QR code ne contient jamais de clé. Avec plusieurs cartes réseau, une liste permet
   de choisir ; les cartes virtuelles (WSL, Hyper-V, VirtualBox…) passent en dernier et les
   adresses auto-attribuées `169.254.x.x` sont écartées. Si le serveur n'accepte que ce PC
   (`HOST=127.0.0.1`), la fenêtre explique comment l'ouvrir.

Sur le PC du serveur lui-même, ouvrir `http://127.0.0.1:3000` plutôt que l'adresse réseau : c'est
seulement ainsi qu'il est reconnu comme **ce PC** (admin sans clé).

| Niveau       | Permet                                                                             |
| ------------ | ---------------------------------------------------------------------------------- |
| **lecture**  | Parcourir, filtrer, écouter, fenêtre Info (public quand `READ_KEY` est vide)       |
| **écriture** | Lecture + modifier les chansons et les playlists, corrections en masse, actualiser |
| **admin**    | Écriture + suppression et préférences (ce PC est admin par défaut)                 |

### Mesures de sécurité

- Les sessions sont signées (HMAC-SHA256) dans un cookie `HttpOnly`, `SameSite=Strict` ; changer
  une clé dans `.env` déconnecte tout le monde. Cinq mauvaises clés bloquent une adresse pendant
  15 minutes.
- L'API ne répond qu'à l'application elle-même : les requêtes envoyées par d'autres sites sont
  refusées (contrôles `Sec-Fetch-Site` / `Origin` ; les écritures exigent du JSON et l'en-tête
  `X-USM-Request`).
- Les en-têtes `Host` inconnus sont refusés (protection contre le DNS rebinding). Les adresses du
  PC sont relues quand une adresse inconnue arrive : une nouvelle IP (autre Wi-Fi) marche sans
  redémarrer.
- Politique de sécurité du contenu (CSP) stricte, sans script en ligne ni ressource externe :
  Bootstrap est servi localement, l'outil fonctionne aussi hors ligne.
- Tout chemin venant du navigateur est vérifié pour rester dans les dossiers configurés.
- Le chemin complet d'un dossier n'est envoyé qu'au niveau écriture.

**Renommer selon la norme** (niveau écriture) — Dans la fenêtre Info, les problèmes de nommage
d'une chanson sont regroupés en un avertissement, avec un bouton **Renommer selon la norme**. Le
renommage porte sur tout le **dossier** : chaque `.txt` qu'il contient (classique, duo…) partage la
musique, la vidéo et la pochette, donc chaque `.txt` qui cite un fichier renommé est mis à jour. La
fenêtre montre :

- le dossier et chaque fichier : nom actuel, nom proposé (modifiable, avec un bouton pour revenir à
  la proposition) et un état — conforme, renommé, conflit (caractère interdit, nom déjà pris,
  extension changée…) ou inutilisé (les fichiers cités par aucun `.txt` ne sont jamais renommés) ;
- les changements de chaque `.txt` (`#MP3`, `#VIDEO`, `#COVER`…) et son nouveau nom.

Quand `#BACKGROUND` est la même image que `#COVER`, l'image suit la règle de la **pochette**
(`[CO]`, pas d'avertissement « `[BG]` attendu »). Si le dossier n'a pas d'autre image, l'entrée
`#BACKGROUND` est inutile : l'avertissement de nommage le dit et le renommage la retire.

**Renommer** est possible dès qu'il n'y a plus de conflit. La lecture s'arrête d'abord (Windows
verrouille les fichiers en cours de lecture), chaque `.txt` modifié a sa sauvegarde datée, les
fichiers sont renommés en deux temps (pour qu'un simple changement de casse fonctionne sous
Windows), les `.txt` sont réécrits dans leur encodage d'origine et le dossier est renommé en
dernier. Si une étape échoue, tout ce qui a déjà été fait est remis en place. Un journal est écrit
dans `BACKUP_DIR/renames/`, et **Annuler ce renommage** rétablit les noms et le contenu des `.txt`,
à condition que rien n'ait changé entre-temps. Les playlists et les scores d'UltraStar Deluxe ne
sont pas concernés.

**Supprimer une chanson** (admin) — Le bouton **Supprimer…**, à droite dans la fenêtre Info, montre
d'abord ce qui serait supprimé, avec deux choix : **tout le dossier** (fichiers et taille totale
affichés) ou **seulement le `.txt`** (musique, vidéo et pochette conservées ; proposé quand d'autres
chansons, un duo par exemple, partagent le dossier). La lecture s'arrête d'abord, et la suppression
est refusée si le dossier a changé depuis son affichage. La racine de la bibliothèque et un dossier
contenant d'autres dossiers de chansons ne peuvent pas être supprimés en entier. Rien n'est perdu :
le dossier est déplacé dans `BACKUP_DIR/deleted/` (un `.txt` seul a sa sauvegarde datée habituelle).
Le remettre en place puis cliquer sur **Actualiser** restaure la chanson ; vider `deleted/` libère la
place disque. Les playlists ne sont pas modifiées : la chanson y apparaît comme introuvable.

**Préférences** (admin) — Le menu ☰ › _Paramètres_ liste les entrées, chacune
ouvrant sa fenêtre : **Norme de nommage**, **Sauvegardes** et **Avertissements**.
**Norme de nommage** liste chaque élément contrôlé par les avertissements de nommage : dossier,
`.txt`, `.txt` de duo, audio, vidéo, pochette, fond, voix et instrumental. Pour chacun : une case
pour activer ou non le contrôle, le modèle du nom attendu (`{artist}` et `{title}` viennent de
`#ARTIST` et `#TITLE` ; l'extension n'est pas contrôlée) et un exemple du résultat. **Valeurs par
défaut** rétablit `{artist} - {title}` avec les suffixes `[DUET]`, `[CO]`, `[BG]`, `[VOC]` et
`[INSTR]`. **Enregistrer** écrit `settings.json` (voir `SETTINGS_FILE`), puis relit la
bibliothèque pour que les avertissements suivent aussitôt. Les caractères interdits dans les noms
de fichiers Windows sont refusés.

**Avertissements** liste chaque type d'avertissement (année absente, langue absente, édition
absente, nommage, pas de ReplayGain, format antérieur à 1.1…) avec un interrupteur **Détecter** :
un type désactivé n'est plus cherché et disparaît de la fenêtre Info, du filtre Avertissements et
des icônes outils (la bibliothèque est relue à l'enregistrement).

**Sauvegardes** liste ce qui est copié dans `BACKUP_DIR` avant une écriture. Les `.txt` et les
playlists sont **toujours** sauvegardés (non réglable). Les sauvegardes de gros fichiers peuvent
être désactivées : la **vidéo d'origine** d'une conversion MP4 H.264, la **musique d'origine**
d'une conversion en MP3 et le **MP3 avant l'écriture de son ReplayGain**. Toutes sont activées par
défaut ; la fenêtre Info et les outils de masse indiquent quand une sauvegarde est désactivée.

## API

Toutes les réponses sont en JSON : `{ data: … }` en cas de succès, `{ error: { code, message } }`
en cas d'erreur (`401 AUTH_REQUIRED`, `403 FORBIDDEN_ROLE`, `404 SONG_NOT_FOUND`,
`503 SONG_DIR_NOT_CONFIGURED`…). La liste complète des routes, avec leur niveau d'accès et leurs
réponses, est dans le [README anglais](README.md#api).

Les formats `Song` et `SongDetails` sont décrits par leur `@typedef` dans
`src/services/catalogService.js`. Chaque chanson a une liste `warnings` de
`{ code, message, params }` (message en anglais ; l'interface traduit `warnings.<CODE>`).

## Développement

| Commande           | Rôle                                           |
| ------------------ | ---------------------------------------------- |
| `npm start`        | Démarre le serveur                             |
| `npm run dev`      | Démarre avec rechargement automatique          |
| `npm test`         | Lance les tests (`node:test`, sans dépendance) |
| `npm run lint`     | Vérifie le lint et le format avec Biome        |
| `npm run lint:fix` | Corrige ce qui peut l'être automatiquement     |

Conseillé : VS Code avec l'extension **Biome** (`biomejs.biome`) — le formatage à
l'enregistrement est configuré dans `.vscode/settings.json`.

### Organisation du projet

```
src/
  server.js        Démarrage du serveur uniquement
  app.js           Construction d'Express (testable sans démarrer de serveur)
  config/          Lecture et validation du .env
  middlewares/     En-têtes de sécurité, contrôles Host/Origin, niveaux d'accès
  routes/          URL → niveau d'accès → contrôleur, rien d'autre
  controllers/     Lit la requête, appelle un service, répond
  services/        Catalogue, images, authentification, modifications, écritures sûres
  parsers/         Formats UltraStar (.txt, .upl…) — fonctions pures, sans accès disque
  utils/           Petits utilitaires partagés (chemins sûrs, texte, concurrence, Windows-1252)
public/
  index.html       Page unique (Bootstrap)
  js/              Modules ES : api, filtres, grille, lecteur, vidéo, fenêtre Info, i18n…
  locales/         Traductions (en.json = référence, fr.json)
  img/vendor/      Icônes de tiers (Bootstrap Icons, UltraStar-Manager)
test/              Tests en miroir de src/ et public/js ; helpers/ crée des bibliothèques temporaires
```

### Règles de code

1. **ESM** partout, `const` par défaut, `async/await`.
2. `// @ts-check` + **JSDoc** sur les fonctions exportées : VS Code vérifie les types sans
   TypeScript.
3. Les **parsers** ne touchent jamais au disque ; les services ne font jamais confiance à un
   chemin venant du navigateur sans le vérifier.
4. Toute écriture de chanson ou de playlist passe par `src/services/fileWriter.js` :
   **sauvegarde datée** dans `BACKUP_DIR`, puis **écriture atomique** (fichier temporaire, puis
   renommage) ; encodage et fins de ligne d'origine conservés ; les changements sont d'abord
   montrés en **simulation**.
5. Chaque route de l'API déclare son niveau d'accès (`requireRole`) et a un test de refus.
6. Aucun texte d'interface en dur : des clés dans `public/locales/*.json` (un test vérifie que
   chaque langue a les mêmes clés).
7. Chaque nouveau parser, service ou utilitaire arrive **avec ses tests** ; `npm run lint && npm
   test` doivent passer avant chaque commit.
8. Messages de commit au format _Conventional Commits_ : `feat:`, `fix:`, `refactor:`, `test:`,
   `docs:`.

La référence du format `.txt` d'UltraStar utilisée par le parser (spécification 1.1.0,
<https://usdx.eu/format/>) est résumée dans `.claude/ultrastar-format.md`.

## Crédits

- [Bootstrap](https://getbootstrap.com/) 5, MIT — servi localement depuis `node_modules`.
- [Bootstrap Icons](https://icons.getbootstrap.com/) 1.13.2, MIT — seules les icônes utilisées
  sont copiées dans `public/img/vendor/bootstrap-icons/icons.svg` (licence à côté).
- Icône vidéo (`public/img/vendor/ultrastar-manager/video.png`) issue
  d'[UltraStar-Manager](https://github.com/UltraStar-Deluxe/UltraStar-Manager), GPL-2.0.
- Les images de catégories sont lues dans votre propre installation d'UltraStar Deluxe et ne sont
  pas fournies.
