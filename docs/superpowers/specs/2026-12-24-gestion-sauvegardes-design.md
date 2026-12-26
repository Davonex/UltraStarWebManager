# Nettoyer les sauvegardes — design court

Date : 2026-12-24 · Taille : fonctionnalité moyenne (serveur + frontend)

## Intention

`BACKUP_DIR` garde tout l'historique et grossit sans limite, surtout avec les vidéos, les MP3 et
les chansons supprimées. L'administrateur veut voir ce que cela occupe et en effacer une partie,
sans perdre par erreur la dernière copie d'un fichier.

## Objectifs

- Entrée ☰ **« Nettoyer les sauvegardes »** (admin), avec sa propre fenêtre.
- **Évaluation** : nombre, taille, dates extrêmes, répartition par type (`.txt`, playlists, audio,
  vidéos, images, chansons supprimées), seules copies restantes, fichiers inconnus.
- **Règle** : effacer ce qui a plus de N jours (30) **et** ne fait pas partie des N dernières
  versions de son fichier (3), pour les types cochés. 0 jour et 0 version = tout.
- **Seule copie restante** : le fichier n'est plus dans la bibliothèque sous ce nom (supprimé,
  renommé ou converti) ; sa sauvegarde la plus récente est signalée et exclue, sauf case cochée.
- **Chansons supprimées** (`deleted/`) : un dossier = un élément, type décoché au départ. Le nombre
  de versions ne s'y applique pas (c'est une chanson entière) ; l'âge et la case « seules copies »
  s'y appliquent.
- **Simulation**, choix par chanson ou par fichier, puis **confirmation** (nombre, place, seules
  copies, irréversible). La simulation dit aussi ce que la règle conserve et pourquoi.

## Non-objectifs

Restauration depuis l'interface, nettoyage automatique ou programmé.

## Sécurité

- Routes au niveau `admin`, évaluation comprise.
- Un fichier n'est effacé que si son nom a la forme `<nom>.<horodatage><extension connue>` (ou s'il
  appartient à un dossier `deleted/<dossier>.<horodatage>/`). Les autres sont comptés, jamais
  effacés. Les journaux de `renames/` sont conservés.
- Le navigateur renvoie ce qu'il a montré (chemin, empreinte, « seule copie ») ; le serveur
  revérifie tout avant chaque effacement : chemin dans `BACKUP_DIR`, aucun lien symbolique sur le
  trajet, contenu inchangé, et pas devenu entre-temps la seule copie.
- `BACKUP_DIR` qui contient les chansons, les playlists ou UltraStar, ou qui se trouve dans un
  dossier de chansons, de playlists ou de pochettes : tout est refusé, avec l'explication.
- Bibliothèque introuvable (disque débranché) : toute dernière version compte comme seule copie.
- Un échec n'arrête pas les autres effacements.

## Approches

1. **Fenêtre dédiée** (retenue) : séparée des réglages, assez de place sur téléphone.
2. Section de la fenêtre « Les sauvegardes » : mélange « Enregistrer » et effacement définitif.
3. Onglet des corrections en masse : cette fenêtre corrige des chansons, pas du ménage.

Côté serveur, la simulation n'est pas mémorisée : comme pour la suppression d'une chanson, le
navigateur renvoie l'état vu. Pas d'état à gérer, et un redémarrage ne casse rien.

## Découpage

- `src/parsers/backupFiles.js` : reconnaître un chemin de sauvegarde, appliquer la règle (pur) ;
- `src/services/backupCleanService.js` : parcours, seules copies, effacement ;
- `src/controllers/backupsController.js` : `GET /api/backups`, `POST /api/backups/clean` ;
- `public/js/backupsCore.js` (pur, testé) et `public/js/backupsView.js` (fenêtre).
