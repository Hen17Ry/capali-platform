# Tests et couverture

État au contre-audit (décembre 2026).

## 1. Chiffres

| Suite | Avant le contre-audit | Après | Commande |
|---|---|---|---|
| Tests unitaires (`tests/unit`, sans base de données) | 14 fichiers, 166 tests | 15 fichiers, **201 tests** | `npm test` |
| Tests d'API (`tests/api`, build de production + PostgreSQL, Redis, MongoDB, S3 réels) | 7 fichiers, 75 tests | 10 fichiers, **134 tests** | `npm run test:api` |
| Routes d'API appelées par un test d'API | 69 / 83 (mesuré pendant le contre-audit, avant `regression.test.ts`) | **83 / 83**, chacune avec au moins un test fonctionnel | — |

Tests ajoutés par le contre-audit :

| Fichier | Contenu |
|---|---|
| `tests/api/counter-audit.test.ts` | Un bloc par constat CA-01 à CA-10 ; chaque test échouait avant la correction |
| `tests/api/sec-items.test.ts` | Cas négatifs manquants pour SEC-01, 03, 04, 05, 10, 11, 13, 16, 17, 19, 20 |
| `tests/api/regression.test.ts` | Routes qu'aucun test n'appelait : annuaire des mentors, réponses du forum, conversations, tableau de bord, renvoi de confirmation, galeries, listes et envois du back-office |
| `tests/unit/admin-routes.test.ts` | Échoue si une route de `server/api/admin` ne vérifie pas elle-même les droits |
| `tests/unit/security.test.ts`, `config.test.ts` | Chemin décodé vu par une vraie application h3 ; refus des paiements fictifs en production |

## 2. Couverture du code par les tests unitaires

`npm run test:coverage` (ajouté par le contre-audit, `@vitest/coverage-v8`, rapport HTML dans `coverage/`).

| Périmètre | Lignes | Branches | Fonctions |
|---|---|---|---|
| `server/**`, `app/utils`, `app/composables` | 20,5 % | 21,9 % | 24,8 % |

Ce chiffre ne mesure que les tests unitaires : le code exercé par les tests d'API tourne dans le serveur de test,
dans un autre processus, et n'est pas compté. Les utilitaires purs sont bien couverts (`config` 93 %, `tokens` 92 %,
`password` 90 %, `http` 89 %, `security` 83 %, `sanitize`, `content`, `dates` 100 %). Les modules qui touchent la base
(`account`, `auth`, `session`, `payments`, `mentorship`, `realtime`…) sont à 0 % en unitaire et couverts par les
tests d'API (couverture par route ci-dessus). Mesurer la couverture du serveur pendant les tests d'API
(`NODE_V8_COVERAGE` + cartes de sources) est une amélioration possible (P3).

## 3. Revue de la qualité des tests

| Critère | Constat |
|---|---|
| Réalisme | Les tests d'API visent le **build de production** et de vrais services (pas de base simulée). Seuls Stripe et Kkiapay sont remplacés par un faux service local, ce qui est voulu (aucune transaction réelle) |
| Indépendance | Chaque test crée ses propres comptes (adresses uniques) et sa propre adresse IP (`X-Forwarded-For` aléatoire avec `NUXT_TRUST_PROXY_HOPS=1`) : pas d'ordre imposé, pas de collision de limites de débit |
| Cas négatifs | Ajoutés pour toutes les failles corrigées : refus, absence d'effet de bord (titre inchangé, statut `pending` conservé, fichier toujours présent…) |
| Tests qui ne prouvaient rien | Aucun trouvé. Un test du contre-audit qui reproduisait le décodage du chemin « à la main » a été remplacé par un essai sur une vraie application h3 avant d'être commité |
| Intermittence | Test bcrypt (coût 12) au-delà de 5 s sous charge → délai explicite de 30 s. Tests WebSocket : délais de 1,5 à 5 s, attente d'un événement réel (pas de `sleep` fixe) |
| Reproductibilité | `docker compose -f docker-compose.test.yml up -d --wait`, puis `npm run build && npm run test:api` ; la CI exécute la même chose |
| Limites connues | CSP vérifiée hors suite (le serveur de test tourne sans `NODE_ENV=production`) ; comportement réel de Stripe et Kkiapay non testé ; pas de test de bout en bout dans un navigateur |

## 4. Parcours sans test automatisé

| Parcours | Raison | Vérification faite |
|---|---|---|
| Interface (pages Vue) | Pas de tests de navigateur dans le projet | Pages rendues par le build de production (`/`, 404, en-têtes) |
| Rappels 48 h (`server/plugins/cron.ts`) | Tâche planifiée, désactivée en test | Lecture du code (verrou, marqueur) |
| Envoi réel des emails | Resend non configuré en test | Gabarits et lots testés en unitaire (`unit/email`) |
| Sauvegardes et restauration | Hors suite | Procédure relue (`DEPLOYMENT.md`, `deploy/backup.sh`) |
