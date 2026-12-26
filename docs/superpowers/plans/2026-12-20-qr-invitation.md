# QR code d'invitation — plan d'implémentation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal :** une fenêtre « Inviter des amis » (menu ☰ et « À propos ») affiche un grand QR code
de l'adresse réseau du serveur, pour que les invités ouvrent l'application sur leur téléphone.

**Architecture :** le serveur liste ses adresses IPv4 réseau (`GET /api/network/addresses`),
le navigateur encode l'adresse choisie avec un générateur QR maison pur (`public/js/qrCode.js`)
et la dessine en SVG (`public/js/inviteView.js`).

**Tech Stack :** Node ≥ 22.9, Express 5, Bootstrap 5, modules ES natifs, `node:test`.

**Spec :** `docs/superpowers/specs/2026-12-20-qr-invitation-design.md`

## Global Constraints

- Aucune nouvelle dépendance npm.
- QR : mode octet, correction d'erreur **M**, versions **1 à 10**.
- Aucune clé dans le QR code : adresse simple `http://<IP>:<port>/`.
- Route `GET /api/network/addresses`, `requireRole('read')`, test 401 sans connexion.
- CSP stricte : SVG par `createElementNS`, pas d'attribut `style=`, pas de `innerHTML`.
- Textes : clés dans `en.json` puis `fr.json` (même commit) ; commentaires en français.
- `process.env` lu seulement dans `src/config/` ; `os.networkInterfaces` injectable.

## Review Focus

1. Adresse trop longue pour la version 10-M (> 213 octets) → `encodeQr` lève une `RangeError`,
   la fenêtre affiche un message au lieu de planter.
2. Plusieurs cartes réseau (Wi-Fi + cartes virtuelles) → l'adresse par laquelle le navigateur
   est arrivé passe en tête ; sinon ordre du système.
3. `HOST=127.0.0.1` → `isOpen: false`, liste vide, message « ouvrez l'accès réseau ».
4. `HOST=192.168.1.10` (une seule adresse précise) → seule cette adresse est proposée.
5. Thème sombre → le QR garde modules noirs sur fond blanc avec marge (zone calme de 4 modules).

---

### Task 1 : générateur QR pur

**Files :**

- Create : `public/js/qrCode.js`
- Test : `test/public/qrCode.test.js`

**Interfaces :**

- Produces : `encodeQr(text: string): boolean[][]` — matrice carrée (true = module noir),
  taille `17 + 4 × version`, plus petite version 1-10 qui contient le texte en UTF-8, masque
  choisi par score de pénalité (règles 1-4 de l'ISO 18004). `RangeError` si trop long.
- Produces (exportés pour les tests) : `reedSolomonRemainder(data: number[], degree: number): number[]`,
  `formatBits(maskIndex: number): number` (niveau M), `versionBits(version: number): number`.

- [ ] **Step 1 : tests qui échouent**
  - `reedSolomonRemainder([32,91,11,120,209,114,220,77,67,64,236,17,236,17,236,17], 10)`
    → `[196,35,39,119,235,215,231,226,93,23]` (exemple 1-M de référence).
  - `formatBits(0)` → `0b101010000010010` ; `formatBits(5)` → `0b100000011001110`.
  - `versionBits(7)` → `0b000111110010010100`.
  - `encodeQr('http://192.168.1.10:3000/')` : 29 × 29 (version 3), trois motifs de repérage
    7 × 7 aux coins (bord noir, anneau blanc, centre 3 × 3 noir), lignes de synchronisation
    alternées en ligne 6 et colonne 6, module sombre en `(4·v + 9, 8)`.
  - Texte de 100 caractères → taille ≥ 45 et motif d'alignement 5 × 5 présent.
  - Texte de 300 caractères → `RangeError`.
  - Deux appels identiques → matrices égales (déterministe).
- [ ] **Step 2 :** `npm test` → échec (module absent).
- [ ] **Step 3 : implémenter** — tables des versions 1-10 en M (codewords de données, blocs
      groupe 1/2, codewords d'ECC par bloc), positions des motifs d'alignement, GF(256) polynôme
      `0x11d`, entrelacement des blocs, bits de restes, 8 masques, format (BCH `0x537`, XOR
      `0x5412`), version (BCH `0x1f25`, v ≥ 7). Fonctions ≤ 30 lignes.
- [ ] **Step 4 :** `npm test` → vert.
- [ ] **Step 5 : commit** `feat: générateur de QR code sans dépendance`

### Task 2 : adresses réseau côté serveur

**Files :**

- Create : `src/services/networkService.js`, `src/controllers/networkController.js`
- Modify : `src/app.js` (construit le service), `src/routes/api.js` (route)
- Test : `test/services/networkService.test.js`, `test/routes/network.test.js`

**Interfaces :**

- Produces : `createNetwork({ host, port, publicRead, networkInterfaces? })` →
  `{ getAddresses(requestHost: string): NetworkAddresses }` avec
  `@typedef NetworkAddresses { isOpen: boolean, urls: string[], publicRead: boolean }`.
  - `isOpen` = `!isLoopbackHost(host)` ; fermé → `urls: []`.
  - `host` = `0.0.0.0` / `::` → toutes les IPv4 non internes ; sinon seulement `host`.
  - URL `http://<ip>:<port>/` ; celle dont l'IP = `requestHost` passe en tête.
- Produces : `GET /api/network/addresses` → `{ data: NetworkAddresses }` (requête :
  `req.hostname`).

- [ ] **Step 1 : tests du service** (interfaces factices : `Wi-Fi` 192.168.1.10, `vEthernet`
      172.20.0.1, `Loopback` 127.0.0.1 interne, une IPv6)
  - `0.0.0.0` → les deux IPv4 externes, pas de 127.0.0.1 ni IPv6.
  - `requestHost` 172.20.0.1 → elle passe en premier.
  - `192.168.1.10` → `['http://192.168.1.10:3000/']`.
  - `127.0.0.1` → `{ isOpen: false, urls: [] }`.
  - `publicRead` recopié.
- [ ] **Step 2 : tests de route** — 200 avec `data.isOpen === false` (config par défaut) ;
      401 avec `READ_KEY` défini et `TRUST_LOCALHOST=false`.
- [ ] **Step 3 :** `npm test` → échec.
- [ ] **Step 4 : implémenter** service + contrôleur + câblage (`deps.network` injectable dans
      `createApp`, sinon `createNetwork` avec `config.host`, `config.port`, `config.publicRead`).
- [ ] **Step 5 :** `npm test` → vert.
- [ ] **Step 6 : commit** `feat: route des adresses réseau pour l'invitation`

### Task 3 : fenêtre « Inviter des amis »

**Files :**

- Create : `public/js/inviteView.js`
- Modify : `public/index.html` (entrée de menu après « À propos », bouton dans « À propos »,
  modale `#invite-modal`), `public/js/api.js` (`getNetworkAddresses`), `public/js/main.js`,
  `public/css/app.css`, `public/locales/en.json`, `public/locales/fr.json`

**Interfaces :**

- Consumes : `encodeQr` (Task 1), `GET /api/network/addresses` (Task 2).
- Produces : `createInviteView({ modal })` → `{ refresh(): void }` ; charge les adresses à
  chaque `show.bs.modal`.

- [ ] **Step 1 :** clés `invite.*` dans `en.json` puis `fr.json` : `menu` (« Invite friends »
      / « Inviter des amis »), `title`, `hint` (scanner avec l'appareil photo, même Wi-Fi),
      `address`, `closed` (serveur réservé à ce PC, `HOST=0.0.0.0` dans `.env`), `keyNeeded`
      (clé de lecture à saisir), `tooLong`, `firewall` (autoriser le port dans le pare-feu).
- [ ] **Step 2 :** `npm test` → `locales.test.js` vert.
- [ ] **Step 3 :** HTML + `inviteView.js` : SVG `viewBox` = taille + 8 (zone calme 4),
      un `<path>` noir, fond `<rect>` blanc, classe `.invite-qr` (≈ 280 px, max 80vw) ;
      `<select>` si plusieurs adresses ; lien cliquable de l'adresse ; re-rendu dans
      `refresh()` (changement de langue).
- [ ] **Step 4 :** `npm run lint` et `npm test` → verts.
- [ ] **Step 5 : commit** `feat: fenêtre « Inviter des amis » avec QR code`

### Task 4 : vérification

- [ ] `npm run map`, `npm run lint`, `npm test` → verts ; commit `docs:` de la cartographie.
- [ ] Navigateur : ouvrir la fenêtre depuis le menu et depuis « À propos », vérifier le QR et
      le message serveur fermé.
- [ ] Davo scanne le QR avec son téléphone (seule vraie validation du décodage).
