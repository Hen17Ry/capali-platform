# Audit des dépendances, de l'image et des secrets

Analyse du 17 décembre 2026, branche `chore/production-readiness`. Les avis cités sont ceux publiés à cette date ;
plusieurs sont postérieurs à l'audit initial (SEC-22).

## 1. Synthèse

| Contrôle | Branche (avant) | Branche (après) | Ce qui part en production |
|---|---|---|---|
| `npm audit` (toutes dépendances) | 1 haute, 22 modérées, 1 basse | identique (aucune correction compatible disponible) | — |
| `npm audit --omit=dev` | 1 haute, 22 modérées | identique | Seuls les paquets copiés dans `.output` partent en production (voir §3) |
| OSV-Scanner (`package-lock.json`, 1 416 paquets) | 9 paquets signalés | identique | dont `css-what` seulement dans `.output` |
| Trivy, image `capali-app` | **1 critique, 34 hautes**, 19 modérées, 1 basse | **0 critique, 0 haute**, 3 modérées | 3 modérées `css-what` (non exploitables ici) |
| Gitleaks, historique (93 commits) et dossier | 5 faux positifs | — | Aucun secret réel ; mot de passe admin historique : voir §5 |

## 2. Image de production (Trivy 0.76.2)

Toutes les vulnérabilités critiques et hautes venaient du **client npm fourni par `node:22-alpine`**
(`/usr/local/lib/node_modules/npm`) : `cross-spawn` (critique), son propre `tar@7.5.22` (21 avis hauts),
`brace-expansion`, `ip-address`, `pacote`, `picomatch`, `sigstore`. L'application ne s'en sert pas à l'exécution
(`node .output/server/index.mjs`, `node ops/migrate.mjs`, `node ops/seed-admin.mjs`).

Correction `d32d969` : npm, npx, corepack et yarn retirés de l'étage d'exécution, `apk upgrade` (busybox
1.38.0-r10). Résultat Trivy après reconstruction : Alpine 3.25.1 sans vulnérabilité, Node.js : 3 modérées
(`css-what`). Vérifié : `node` et les outils `ops/` fonctionnent toujours dans l'image.

## 3. Ce qui part réellement en production

Nitro copie dans `.output/server/node_modules` uniquement les modules importés à l'exécution. Parmi les paquets
signalés, seuls **`css-what` 6.2.2** (via `cheerio` → `css-select`) et `semver` 7.8.6 (non vulnérable) y figurent.
Tous les autres paquets signalés (`tar`, `esbuild`, `glob`, `minimatch`, `semver` 6, `archiver`, `workbox-build`,
`@esbuild-kit/*`) ne servent qu'à l'installation, au build ou aux outils de développement.

## 4. Analyse de chaque alerte de la branche

| Paquet | Gravité | Origine | Présent en production | Exploitable | Mise à jour possible | Proposition |
|---|---|---|---|---|---|---|
| **`tar` 7.5.24** | Haute (22 avis : échappement par liens symboliques, déni de service à l'extraction) | transitive : `nuxt` → `@nuxt/nitro-server` → `nitropack` 2.14.0 → `@vercel/nft` 1.11.18 → `@mapbox/node-pre-gyp` 2.0.3 | **Non** (ni `.output` ni l'image) | Non : seul `node-pre-gyp` l'utilise, au build, et aucune archive non fiable n'est extraite | Non côté amont : `node-pre-gyp` 2.0.3 (dernière version) exige `tar ^7.4.0` ; corrigé en `tar` 8.0.2. Possible par `overrides` vers `tar` 8, compatibilité non vérifiée | **Décision** : accepter (build seulement, aucun chemin d'exploitation) avec suivi, ou forcer `tar` 8 et vérifier le build |
| `css-what` 6.2.2 | Modérée (3 avis : sélecteurs très imbriqués, délimiteurs réémis) | transitive de `cheerio` 1.2.0 (direct) | **Oui** (récupération de page, admin seulement) | Non : les avis visent l'analyse de **sélecteurs** fournis par un attaquant ; ici les sélecteurs sont des constantes du code (`meta[property="og:title"]`…), seul le HTML vient de l'extérieur | Corrigé en 8.1.0 ; `css-select` 5 exige `^6.1.0`, aucune version de `cheerio` ne l'utilise encore | **Décision** : accepter avec suivi |
| `esbuild` 0.18.20 / 0.27.7 | Modérée / basse (serveur de développement) | `drizzle-kit` (outil de migration), `vite` | Non | Non : concerne le serveur de développement d'esbuild | Non sans changement majeur | Accepter |
| `glob`, `minimatch` | Modérée | `workbox-build` (PWA), `archiver` (build Nitro) | Non | Non : motifs de fichiers du build | Corrigé dans des versions majeures | Accepter |
| `semver` 6.3.1 | Modérée (ReDoS sur les plages) | outillage de build (Babel) | Non (`semver` 7.8.6 en production, non vulnérable) | Non : plages définies par le projet | Oui (6.3.2) par mise à jour transitive | Accepter (disparaîtra avec les mises à jour) |
| `nuxt` 4.7.1, `@nuxt/nitro-server` 4.7.1 | Modérée (selon OSV) | direct | Oui | **Faux positif** : les 4 avis (GHSA-96x6, -f3x9, -hf59, -vjh5) sont corrigés en 4.6.2 / 4.6.4, publiés avant 4.7.0 (23 nov.) sur la même ligne de versions. OSV marque toutes les versions à cause d'une plage 3.x sans version corrigée. `npm audit` ne signale `nuxt` que par ses dépendances de build | — | Aucune action |

`npm audit fix` sans changement majeur ne corrige rien de plus. Les corrections proposées avec `--force` sont des
rétrogradations (`nuxt@4.6.3`, `cheerio@0.22.0`, `drizzle-kit@0.18.1`) : à refuser.

La CI exécute `npm audit --omit=dev --audit-level=critical` : aucune alerte critique sur la branche.

## 5. Secrets

- **Historique** : `gitleaks git --log-opts=--all` (93 commits) : 5 détections, toutes des faux positifs (jeton de
  test dans un test, chaîne `sk_test_placeholder` dans d'anciennes versions de `config.ts`, des routes de dons et
  d'événements et du webhook).
- **Dossier de travail** : `gitleaks dir` : `.env` local (ignoré par git, jamais commité, exclu par `.dockerignore`)
  avec une clé Stripe **de test** ; un fichier de test ; `.output` (build local). Seul `.env.example` a été commité.
- Aucune clé `sk_live`, `pk_live`, `re_…`, `whsec_…`, `AKIA…` ni clé privée dans l'historique.
- **Commits de ce contre-audit** (17, relancé en fin de mission) : 4 détections, toutes des faux positifs (la chaîne
  `sk_test_placeholder` citée dans ces documents, deux mots de passe de test dans `tests/api/counter-audit.test.ts`).
- **Mot de passe administrateur initial initial de l'ancien script (volontairement non recopié)** : présent dans l'historique (commits `3199be8`, `49fa2b0`,
  `f095ed7`, jusqu'à `c4c7ecc`) d'un **dépôt public**. Le code actuel n'a plus de mot de passe par défaut
  (`ADMIN_PASSWORD` ≥ 12 caractères ou mot de passe aléatoire affiché une fois). Tout environnement initialisé avant
  `c4c7ecc` doit changer ce mot de passe (P0-OPS). Réécrire l'historique ne servirait à rien : il est déjà public.

## 6. Alertes de `main` (à distinguer de la branche)

`main` (`0cbbbf7`) n'a reçu ni `develop` ni cette branche. Son `package-lock.json` donne, avec `npm audit`
(lecture du fichier seul, sans installation) : **96 alertes, dont 8 critiques et 55 hautes** (90 hors dépendances de
développement), notamment `mongodb` et `mongoose` (exécution), `vite`, `seroval`, `simple-git`, `cross-spawn`,
`shell-quote`, et des dizaines d'avis `@tiptap/*` et `@intlify/*`. Les chiffres de Dependabot (169 alertes) comptent
un avis par paquet et par fichier ; l'ordre de grandeur est le même.

Ces alertes **ne concernent pas la branche** : elles disparaîtront quand `develop` (avec cette PR) sera fusionnée dans
`main`. Aucune modification directe de `main` n'a été faite. Si `main` est déployée quelque part, elle est exposée à
ces vulnérabilités jusqu'à cette fusion.

## 7. Reproduire

```bash
npm audit --json                       # toutes dépendances
npm audit --omit=dev --json            # dépendances d'exécution déclarées
docker run --rm -v "$PWD/package-lock.json:/src/package-lock.json:ro" \
  ghcr.io/google/osv-scanner:latest scan source --lockfile /src/package-lock.json
docker build -t capali-app .
docker run --rm -v /var/run/docker.sock:/var/run/docker.sock:ro \
  ghcr.io/aquasecurity/trivy:0.76.2 image --scanners vuln capali-app
gitleaks git --log-opts=--all .        # historique
gitleaks dir .                         # dossier de travail
```
