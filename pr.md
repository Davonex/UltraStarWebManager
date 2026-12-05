## Résumé
- **Caractères mal encodés** (« Ã© » au lieu de « é ») : nouvel avertissement, aperçu ligne par ligne, puis réparation (encodage et fins de ligne conservés, sauvegarde datée).
- **Corrections en masse** : onglet « Musique dans la vidéo » pour créer les MP3 par lot (tâche de fond, arrêt possible, MP3 réutilisé entre solo et duo).
- **Conversion vidéo** : les autres .txt du dossier (duo…) suivent la nouvelle vidéo, et l'original n'est supprimé que s'il n'est plus utilisé. Corrige des « fichiers introuvables ».
- **MusicBrainz** : requêtes de repli (artiste mot par mot, sans « et » ni « feat. ») ; artiste et titre exacts proposés.
- **Tri « Ajoutées récemment »** (date de création du dossier).
- **Fond = pochette** : l'image est nommée comme la pochette ; sans autre image, `#BACKGROUND` est retiré au renommage.
- **Artiste et titre modifiables** (à la main ou via MusicBrainz) : suivis par les autres .txt du dossier et par les playlists .upl.

## Tests
- `npm run lint` et `npm test` : 411 tests OK
- Vérifié dans le navigateur sur une bibliothèque de test, et en simulation sur la vraie bibliothèque

🤖 Generated with [Claude Code](https://claude.com/claude-code)
