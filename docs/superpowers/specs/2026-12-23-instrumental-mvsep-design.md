# Créer l'instrumental avec MVSEP — design court

Date : 2026-12-23 · Taille : fonctionnalité moyenne (serveur + fiche chanson)

## Intention

Obtenir la version instrumentale d'une chanson sans quitter UltraStarWebManager : l'audio est
envoyé à MVSEP (<https://mvsep.com>), qui sépare la voix de la musique ; le résultat est rangé
dans le dossier de la chanson et déclaré dans le `.txt` (`#INSTRUMENTAL`).

## Objectifs

- **Une chanson à la fois**, depuis sa fiche : bouton « Créer l'instrumental », niveau `write`.
  Visible si `MVSEP_TOKEN` est défini, si la chanson a un audio et pas de `#INSTRUMENTAL`.
- **Confirmation avant tout envoi** (simulation côté serveur, rien n'est envoyé) : fichier qui
  part chez MVSEP, durée (si ffprobe est disponible), fichiers créés, `.txt` modifiés, rappel
  qu'un compte payant consomme des crédits.
- Case « Garder aussi la voix seule », décochée par défaut : ajoute `[VOC]` et `#VOCALS`.
- **Tâche de fond** : envoi → file d'attente → séparation → téléchargement → enregistrement.
  L'étape est affichée dans la fiche ; la tâche continue si la fiche est fermée.
- Noms selon les modèles de nommage des préférences (défaut `Artiste - Titre [INSTR].mp3`).
- Tous les `.txt` du dossier qui utilisent **le même audio** (solo et duo) et n'ont pas encore
  `#INSTRUMENTAL` sont mis à jour : une seule séparation suffit.

## Non-objectifs

- Pas de traitement en masse, pas de choix du modèle dans l'interface.
- Pas d'affichage du solde de crédits, pas d'achat.
- Pas de reprise après un redémarrage du serveur : la tâche est oubliée (son identifiant MVSEP
  est journalisé, le résultat reste récupérable sur leur site avant sa suppression).

## Contraintes

- **Aucune nouvelle dépendance** : `fetch`, `FormData` et `Blob` de Node.
- Clé dans `.env` (`MVSEP_TOKEN`), lue par `src/config/`, jamais envoyée au navigateur ni
  journalisée. À régénérer si elle date d'avant l'incident de sécurité d'octobre 2026.
- `is_demo=0` toujours : `1` rendrait le résultat public.
- Aucun nom de chanson transmis : le fichier est envoyé sous un nom neutre (`audio.mp3`).
- Téléchargement uniquement en HTTPS depuis `mvsep.com` ou un sous-domaine (redirections
  comprises), avec une taille maximale.
- Jamais d'écrasement : si un fichier cible existe, refus (409) **avant** l'envoi, et nouveau
  contrôle avant l'enregistrement.
- Écriture : fichier temporaire caché, contrôle (non vide, vrai MP3), `rename`, puis `.txt`
  modifié avec sauvegarde datée. Si aucun `.txt` ne peut être mis à jour, les fichiers créés
  sont conservés et l'erreur l'indique : la séparation a peut-être été payée.
- `.txt` modifié pendant la séparation : on ajoute la ligne à la version **actuelle** du fichier
  au lieu d'échouer.
- Les tests n'appellent jamais MVSEP (faux `fetch`, dossier temporaire).

## API MVSEP utilisée

| Étape        | Appel                                                                                            |
| ------------ | ------------------------------------------------------------------------------------------------ |
| Envoi        | `POST /api/separation/create` : `api_token`, `audiofile`, `sep_type`, `output_format`, `is_demo` |
| Suivi        | `GET /api/separation/get?hash=…`                                                                 |
| Récupération | `data.files[]` : `url` (adresse) et `download` (nom du fichier)                                  |

- Modèle : `sep_type=40` (BS Roformer, voix + instrumental), options par défaut du service.
  Sortie : `output_format=0` (MP3 320 kb/s).
- États : `waiting`, `processing`, `distributing`, `merging`, `done`, `failed`, `not_found`.
- Relecture toutes les 20 s, `Retry-After` respecté sur une réponse 429, abandon après 60 min.
- **Point incertain** : `url` et `download` ne sont pas documentés, ils viennent du client
  d'exemple publié par MVSEP. La piste est reconnue d'après son nom ; si elle ne l'est pas,
  erreur `MVSEP_UNEXPECTED_RESULT` et rien n'est enregistré. Un essai réel avec la clé de
  l'utilisateur valide ce point avant de considérer la fonction terminée.

## Découpage

- `src/parsers/mvsep.js` : lecture des réponses (état, choix des pistes), fonctions pures.
- `src/services/mvsepService.js` : client HTTP (envoi, suivi, téléchargement).
- `src/services/instrumentalCreateService.js` : contrôles, tâche de fond, enregistrement.
- `songEditService.js` : écriture de `#VOCALS` en plus de `#INSTRUMENTAL`.
- Routes `POST` et `GET /api/songs/:id/create-instrumental`, niveau `write` (tests 401 et 403).
- Fiche chanson : panneau dans son propre module, `songDetails.js` étant déjà très long.
- Une seule séparation à la fois pour toute l'application (limite des comptes gratuits).
- Erreurs traduites en `en` et `fr` : clé absente ou refusée, service injoignable ou occupé,
  séparation échouée, délai dépassé, résultat inattendu, fichier déjà présent.

## Approches

1. **MVSEP, tâche suivie par le serveur** (retenue) : bonne qualité, rien à installer, même
   principe que la conversion vidéo. Contrepartie : l'audio part chez un tiers.
2. MVSEP avec `webhook_url` : évite les relectures, mais impose un serveur joignable depuis
   Internet, contraire à l'écoute locale par défaut.
3. Séparation locale (Demucs, UVR) : rien ne sort du PC, mais Python et des modèles volumineux
   à installer, et un traitement long sans carte graphique adaptée.

## Laissé au constructeur

Mise en page exacte du panneau, textes, mots reconnus dans les noms de pistes, taille maximale
du téléchargement.
