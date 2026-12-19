# Audit des dépendances, des images et des secrets

Analyse du 17 décembre 2026 (contre-audit), mise à jour le 18 décembre 2026 (mission 3), branche
`chore/production-readiness`. Les avis cités sont ceux publiés à ces dates ; plusieurs sont postérieurs à l'audit
initial (SEC-22).

## 1. Synthèse

| Contrôle | Contre-audit (17 déc.) | Mission 3 (18 déc.) | Ce qui part en production |
|---|---|---|---|
| `npm audit` (toutes dépendances) | 1 haute, 22 modérées, 1 basse | **1 haute (`tar`), 17 modérées, 1 basse** | — |
| `npm audit --omit=dev` | 1 haute, 22 modérées | **1 haute, 17 modérées** | Seuls les paquets copiés dans `.output` partent en production (voir §3) : aucun n'est signalé |
| OSV-Scanner (`package-lock.json`) | 9 paquets | **7 paquets** (`css-what` et `semver` 6 corrigés) | aucun |
| Trivy, image `capali-app` | 0 critique, 0 haute, 3 modérées (`css-what`) | **aucune vulnérabilité** ; 1 « secret » : faux positif (§2) | — |
| Trivy, images tierces | non analysées | voir §2 bis : SeaweedFS et Alpine mis à jour ; résiduels amont | Caddy, PostgreSQL, Redis, MongoDB |
| Gitleaks (historique complet et dossier) | 93 commits, 5 faux positifs | **125 commits, 14 faux positifs** ; mot de passe historique : 0 ajout (§5) | — |
| Actions GitHub | `checkout@v4`, `setup-node@v4` (Node 20, avertissement) | `checkout@v7` (sans identifiants conservés), `setup-node@v7` (Node 24) | — |

## 2. Image de production (Trivy 0.76.2)

Contre-audit (`d32d969`) : npm, npx, corepack et yarn retirés de l'étage d'exécution (ils portaient toutes les
vulnérabilités critiques et hautes de `node:22-alpine`).

Mission 3, image `capali-app:mission3` construite depuis la branche (`node:22-alpine`, Node 22.24.0, Alpine 3.25.1) :
- **vulnérabilités : aucune** (système et modules Node.js) ; `css-what` 8.1.0 dans `.output`, `tar` absent, pas de
  npm ; utilisateur 1000 ; outils `ops/` : `migrate`, `seed-admin`, `admin-security`, `storage-gc` ;
- **secrets : 1 détection, faux positif** : la chaîne `sk_test_placeholder` de la liste des valeurs par défaut que
  `server/utils/config.ts` **refuse** au démarrage en production (présente depuis `e49aae2`).

## 2 bis. Images tierces de la pile de production (Trivy 0.76.2, 18 décembre 2026)

| Image | Rôle, exposition | Constat | Action |
|---|---|---|---|
| `chrislusf/seaweedfs` 4.55 → **4.58** | Stockage S3, réseau interne | 4.55 : 17 hautes (busybox, OpenSSL, `golang.org/x/net`) ; 4.58 : **2 hautes** (bibliothèques Go) | Mise à jour (même version majeure), `7c600a8` ; tests S3 51/51 et pile de production vérifiés |
| `alpine` 3.22 → **3.25** | Sauvegarde des fichiers, sans réseau | 3.22 : 10 hautes ; 3.25 : 3 modérées | Mise à jour, `7c600a8` ; sauvegarde `files --now` vérifiée |
| `caddy:2-alpine` (dernière publiée) | **Exposé à Internet** | 21 hautes : Alpine 3.24 (busybox, OpenSSL) et modules Go (`x/net`, `go-jose`, `klauspost/compress`) | Aucune image plus récente ; **à suivre** : `docker compose pull caddy` à chaque version de Caddy |
| `postgres:16-alpine` | Interne | 30 hautes, 1 critique, toutes dans `gosu` (binaire Go qui ne sert qu'à quitter root au démarrage) | Résiduel amont, non atteignable depuis le réseau |
| `redis:7-alpine` | Interne | 10 hautes (Alpine 3.22 de l'image amont) | Corrigé seulement par Redis 8 (version majeure) : **non imposé**, à décider |
| `mongo:7` | Interne | 105 hautes, 1 critique, presque toutes dans les outils Go (`mongodump`…) et `mongosh` | Résiduel amont ; MongoDB 8 serait une version majeure : **non imposé** |

Ces images sont des images officielles à étiquette flottante (`16-alpine`, `7-alpine`…) : `docker compose pull`
avant chaque mise à jour (`DEPLOYMENT.md` §11) récupère les reconstructions amont.

### 2 ter. Redis 7 et MongoDB 7 : fin de support et plan de migration (mission 4, décision : pas de version majeure sans nécessité)

| Composant | Étiquette | Fin de support publiée (vérifiée le 18 décembre 2026) | Conséquence |
|---|---|---|---|
| Redis Open Source 7.2 / 7.4 | `redis:7-alpine` (suit la dernière 7.x) | 1er décembre 2029 (versions LTS, tableau de cycle de vie redis.io). Attention : les dates de **Redis Software** (produit commercial, 7.4 terminé le 30 novembre 2026) ne s'appliquent pas ici | Aucune migration nécessaire avant 2029. Les vulnérabilités signalées viennent de l'Alpine de l'image amont (réseau interne seulement) ; elles disparaissent quand l'image amont est reconstruite (`docker compose pull`) |
| MongoDB 7.0 | `mongo:7` | **31 août 2027** (cycle de vie MongoDB, prolongé d'un an en 2026) | Migration vers 8.0 à **planifier avant juillet 2027** ; pas d'urgence au lancement |

Licences : Redis 7.4 et suivantes sont sous RSALv2/SSPLv1 (Redis 8 ajoute l'AGPLv3) ; un usage interne par
l'association, sans revente du service Redis, n'est pas concerné.

**Plan de migration MongoDB 7 → 8 (à exécuter en préproduction d'abord)**
1. Sauvegarde : `docker compose run --rm backup-mongo` (ou `mongodump` manuel), copie hors du serveur.
2. Vérifier la compatibilité : `db.adminCommand({ getParameter: 1, featureCompatibilityVersion: 1 })` doit renvoyer `7.0`.
3. Remplacer `mongo:7` par `mongo:8.0` dans `docker-compose.prod.yml` (service et sauvegarde), `docker compose pull mongodb`
   puis `docker compose up -d mongodb app`.
4. Contrôles : `/api/health` (`mongodb: ok`), forum (lecture, publication, signalement), messagerie (envoi, pagination),
   tests d'API sur la pile de test passée en `mongo:8.0`.
5. Après une semaine sans incident seulement : `db.adminCommand({ setFeatureCompatibilityVersion: "8.0", confirm: true })`.

**Retour arrière** : tant que la compatibilité reste en `7.0`, remettre `mongo:7` et redémarrer suffit (mêmes
fichiers de données). Après le passage en `8.0`, seule la restauration de la sauvegarde de l'étape 1 permet de revenir.

Redis : aucune migration prévue. Si Redis 8 devenait nécessaire (fin de support, faille non corrigée en 7.x) :
même démarche (préproduction, tests d'API, `/api/health`) ; retour arrière immédiat (les données Redis sont des
sessions, compteurs et verrous : leur perte déconnecte les membres sans perte de données durables).

## 3. Ce qui part réellement en production

Nitro copie dans `.output/server/node_modules` uniquement les modules importés à l'exécution. Parmi les paquets
signalés au contre-audit, seuls `css-what` (via `cheerio` → `css-select`) et `semver` 7.8.6 (non vulnérable) y
figuraient. Depuis la mission 3, `css-what` y est en **8.1.0** (corrigé). Tous les paquets encore signalés (`tar`,
`esbuild`, `glob`, `minimatch`, `archiver`, `workbox-build`, `@esbuild-kit/*`) ne servent qu'à l'installation, au
build ou aux outils de développement. `npm audit --omit=dev` les compte parce que `nuxt` et `drizzle-kit` sont
déclarés en dépendances d'exécution.

## 4. Analyse de chaque alerte

| Paquet | Gravité | Origine | En production | Exploitable | Décision (mission 3) |
|---|---|---|---|---|---|
| **`tar` 7.5.24** | Haute (22 avis : liens symboliques, déni de service à l'extraction) | `nuxt` → `nitropack` 2.14.0 → `@vercel/nft` 1.11.18 → `@mapbox/node-pre-gyp` 2.0.3 | **Non** (ni `.output` ni l'image) | Non : seul `node-pre-gyp` l'utilise, à l'installation, sur ses propres archives | **Conservé** (décision du propriétaire, mission 4 : tolérance **provisoire**, pas une acceptation définitive) : `tar` 8 essayé par `overrides` : `node-pre-gyp` 2.0.3 (dernière version) appelle `tar.extract({ cwd, strip, onentry })` en flux, qui échoue en `tar` 8 (« extract needs input or file ») : l'installation des modules natifs casserait. Voir §4 bis |
| `css-what` 6.2.2 → **8.1.0** | Modérée (3 avis) | `cheerio` 1.2.0 → `css-select` 5 (exige `^6.1.0`) | Oui (récupération de page, admin) | Non (sélecteurs constants) | **Corrigé** `725694d` : `overrides` vers `^8.1.0`. Vérifié : 27 sélecteurs du code analysés à l'identique par 6.2.2 et 8.1.0 ; 8.1.0 est un module ESM, chargé par Node 22.24 en `require` comme en `import` ; tests de récupération de page verts |
| `semver` 6.3.1 → **6.3.2** | Modérée (ReDoS) | Babel (build) | Non | Non | **Corrigé** `725694d` (`npm audit fix`, sans changement majeur) |
| `cheerio` (analyse HTML) | — | direct | Oui | Déni de service : temps quadratique sur une page très imbriquée (10 000 niveaux : 1,3 s ; 180 000 : 85 s) | **Corrigé** `f9056f0` : page refusée au-delà de 512 niveaux (limite de Chromium), mesurée en temps linéaire avant l'analyse |
| `esbuild` 0.18.20 / 0.27.7 | Modérée / basse | `drizzle-kit`, `vite` | Non | Non (serveur de développement) | Accepter |
| `glob`, `minimatch`, `archiver`, `readdir-glob`, `workbox-build` | Modérée | build (PWA, Nitro) | Non | Non (motifs de fichiers du build) | Accepter : corrigés seulement dans des versions majeures |
| `nuxt`, `@nuxt/nitro-server` 4.7.1 | Modérée (OSV) | direct | Oui | **Faux positif** : avis corrigés en 4.6.2 / 4.6.4, publiés avant 4.7.0 | Aucune action |

### 4 bis. `tar` 7 : risque résiduel de build, surveillance et correction durable

- **Où il agit** : uniquement pendant `npm ci` / `npm run build` (machine du développeur, CI, étape de build de
  l'image). Absent de `.output` et de l'image de production (vérifié à chaque mission par Trivy et par
  `ls .output/server/node_modules`).
- **Risque résiduel** : une archive malveillante extraite par `node-pre-gyp` pendant l'installation pourrait écrire hors
  de son dossier. Cela suppose une archive de module natif compromise chez son éditeur ; le verrouillage
  (`package-lock.json`, `npm ci`, intégrité SHA-512) limite ce risque aux versions déjà publiées et verrouillées.
- **Chaîne de build vérifiée** (mission 4) : `npm ci` reproductible, build Nuxt, image Docker multi-étapes dont l'étape
  finale ne contient ni npm ni `tar`.
- **Surveillance** : la CI exécute `npm audit --omit=dev --audit-level=critical` à chaque push ; revue mensuelle de
  `npm outdated @mapbox/node-pre-gyp @vercel/nft nitropack` et des avis `tar`.
- **Correction durable** : passer à `tar` 8 dès qu'une version de `@mapbox/node-pre-gyp` (ou de `@vercel/nft`) le
  prend en charge ; retirer alors l'exception. Si aucune version compatible ne sort d'ici la prochaine version majeure
  de Nuxt, isoler l'installation dans l'étape de build Docker uniquement (déjà le cas pour l'image).

`npm audit fix --force` propose des rétrogradations (`nuxt@4.6.3`, `cheerio@0.22.0`, `drizzle-kit@0.18.1`) : refusées.
La CI exécute `npm audit --omit=dev --audit-level=critical` : aucune alerte critique.

## 5. Secrets

- **Historique complet** (`gitleaks git --log-opts=--all`, Gitleaks 8.30.1, 125 commits) : 14 détections, toutes des
  faux positifs : jetons et mots de passe de test dans les tests, chaîne `sk_test_placeholder` dans d'anciennes
  versions du code et dans les documents qui la citent, noms de variables d'environnement dans un commentaire de
  `storage-gc.ts`.
- **Dossier de travail** (`gitleaks dir`) : `.env` local (ignoré par git, jamais commité, exclu par `.dockerignore`),
  dossiers de build `.output`, `.output-ops`, `coverage`, et les mêmes faux positifs.
- Aucune clé `sk_live`, `pk_live`, `re_…`, `whsec_…`, `AKIA…` ni clé privée dans l'historique.
- **Mot de passe administrateur publié** (ancien script d'initialisation, commits `3199be8` … `c4c7ecc` d'un dépôt
  public) : recherche exacte, sans l'afficher, dans tous les commits de la mission 3 : **aucun ajout** ; ses
  5 occurrences restantes dans les documents ont été **retirées** par `11ee870` ; absent des messages de commit et
  de tous les fichiers suivis. L'historique n'a pas été réécrit (il est public : une réécriture ne protégerait rien).
  Il est désormais refusé par tous les outils (`seed-admin`, `admin-security`), et la vérification des anciens
  environnements est décrite dans [ADMIN_SECURITY.md](ADMIN_SECURITY.md). La description de la PR #89, qui le citait,
  a été réécrite sans lui ; GitHub conserve toutefois l'ancienne version dans l'historique des modifications de
  la description, à supprimer depuis l'interface web (menu « edited » → révision → « Delete revision from history »).

## 6. Alertes de `main` (à distinguer de la branche)

`main` (`0cbbbf7`) n'a reçu ni `develop` ni cette branche. Son `package-lock.json` donne, avec `npm audit`
(lecture du fichier seul, sans installation) : **96 alertes, dont 8 critiques et 55 hautes**, notamment `mongodb`
et `mongoose` (exécution), `vite`, `seroval`, `simple-git`, `cross-spawn`, `shell-quote`, et des dizaines d'avis
`@tiptap/*` et `@intlify/*`.

Ces alertes **ne concernent pas la branche** : elles disparaîtront quand `develop` (avec cette PR) sera fusionnée dans
`main`. Aucune modification directe de `main` n'a été faite. Si `main` est déployée quelque part, elle est exposée à
ces vulnérabilités jusqu'à cette fusion.

## 7. Actions GitHub

`actions/checkout` v4 et `actions/setup-node` v4 tournaient sur Node 20, déprécié par GitHub (P3-13). Passage à
`actions/checkout@v7` (7.0.1) avec `persist-credentials: false` (le jeton n'est plus conservé dans `.git/config`
pendant le job) et `actions/setup-node@v7` (7.2.0), sur Node 24 ; ils exigent un exécuteur 2.327.1 ou plus récent
(les exécuteurs hébergés par GitHub le sont). Commit `8f38ab7`.

## 8. Reproduire

```bash
npm audit --json                       # toutes dépendances
npm audit --omit=dev --json            # dépendances d'exécution déclarées
docker run --rm -v "$PWD/package-lock.json:/src/package-lock.json:ro" \
  ghcr.io/google/osv-scanner:latest scan source --lockfile /src/package-lock.json
docker build -t capali-app .
docker run --rm -v /var/run/docker.sock:/var/run/docker.sock:ro \
  ghcr.io/aquasecurity/trivy:0.76.2 image --scanners vuln,secret capali-app
for i in caddy:2-alpine postgres:16-alpine redis:7-alpine mongo:7 chrislusf/seaweedfs:4.58 alpine:3.25; do
  docker run --rm -v /var/run/docker.sock:/var/run/docker.sock:ro ghcr.io/aquasecurity/trivy:0.76.2 image --scanners vuln "$i"
done
gitleaks git --log-opts=--all .        # historique
gitleaks dir .                         # dossier de travail
```
