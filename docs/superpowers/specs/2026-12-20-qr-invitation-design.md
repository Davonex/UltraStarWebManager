# QR code d'invitation — design court

Date : 2026-12-20 · Taille : petite fonctionnalité (serveur + frontend)

## Intention

Pendant une soirée karaoké, les invités scannent un QR code avec leur téléphone pour ouvrir
UltraStarWebManager et parcourir les chansons, sans taper d'adresse.

## Objectifs

- Entrée de menu ☰ **« Inviter des amis »** qui ouvre une fenêtre avec un grand QR code
  (lisible de loin, ex. affiché sur la télé) et l'adresse en clair dessous.
- Bouton dans la fenêtre **« À propos »** qui ouvre la même fenêtre.
- Le QR code contient l'**adresse réseau simple** (`http://<IP>:<port>/`) : les invités
  arrivent en **consultation**. Aucune clé dans le QR code.
- Adresses fournies par le **serveur** (`os.networkInterfaces()`, IPv4 non internes), car le
  navigateur de l'hôte peut être sur `127.0.0.1`. Plusieurs adresses (Wi-Fi, câble, cartes
  virtuelles) → liste de choix ; celle par laquelle le navigateur est arrivé est choisie par
  défaut si elle en fait partie.
- Serveur fermé au réseau (`HOST` = boucle locale) : pas de QR code, message expliquant que
  les téléphones ne pourront pas se connecter (`HOST=0.0.0.0` dans `.env`).
- Si la consultation n'est pas ouverte à tous (`READ_KEY` défini), la fenêtre le signale :
  les invités devront saisir la clé de lecture.

## Non-objectifs

- Pas de clé (lecture ou écriture) dans le QR code.
- Pas d'impression ni de téléchargement de l'image.
- Pas de détection du pare-feu Windows (seulement un rappel dans le texte).

## Contraintes

- **Aucune nouvelle dépendance** : générateur QR maison, logique pure testable sans DOM
  (`public/js/qrCode.js`), mode octet, correction d'erreur M, versions 1 à 10.
- Rendu en SVG construit par `createElementNS` (CSP stricte, pas de style en ligne).
- Route `GET /api/network/addresses`, niveau `read` (test de refus 401 inclus).
- Textes en `en.json` puis `fr.json`.

## Approches

1. **Générateur maison** (retenu) : ~250 lignes pures + tests, zéro dépendance, conforme à la
   règle « minimum de dépendances ».
2. Paquet npm `qrcode` : éprouvé, mais ajoute plusieurs dépendances transitives et une
   génération côté serveur.
3. Service en ligne d'images QR : interdit (CSP, aucun fichier d'un autre domaine, fuite de
   l'adresse locale).

## Laissé au constructeur

Mise en page exacte de la fenêtre, taille du QR (≈ 280 px, blanc sur fond clair pour le
contraste), choix du masque par score de pénalité standard.
