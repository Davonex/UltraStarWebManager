## Résumé
- **Synchronisation modifiable** dans la fiche : BPM, GAP, VIDEOGAP, début de l'extrait, début et fin du medley, START, END. Les nombres sont contrôlés, le séparateur décimal du fichier est conservé et la fin du medley doit être après son début.
- **ReplayGain en masse** : nouvel onglet des corrections en masse.
  - Un seul calcul par MP3, même partagé entre solo et duo.
  - Lots en tâche de fond, avec arrêt possible.
  - Espace disque des sauvegardes affiché.
- **Préférences « Les sauvegardes »** : les .txt et les playlists sont toujours sauvegardés. La sauvegarde de la vidéo d'origine (conversion) et du MP3 (ReplayGain) est facultative.
- **Menu ⚙** : « Norme de nommage » et « Les sauvegardes », chacun dans sa fenêtre.
- **Version 0.8.0.**

## Tests
- `npm run lint` et `npm test` : 420 tests OK.
- Vérifié dans le navigateur sur une bibliothèque de test, avec le vrai ffmpeg pour le ReplayGain.

🤖 Generated with [Claude Code](https://claude.com/claude-code)
