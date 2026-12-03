# Production readiness — suivi d'avancement

Branche : `chore/production-readiness` (depuis `origin/feature/email-module`) → PR vers `develop`.
Constat initial détaillé : [`AUDIT.md`](./AUDIT.md). Chaque phase se termine par `npm run lint`, `npx nuxi typecheck`,
`npm run build` et les tests, tous verts.

Légende : `[x]` fait · `[ ]` à faire · `[~]` partiel (voir note).

## Phase 0 — Base

- [x] Branche créée depuis `origin/feature/email-module` (`4d045a0`)
- [x] État initial : lint ✅ (0 erreur, 50 warnings) · typecheck ✅ · build ✅ · tests : aucun
- [x] Audit complet → `docs/AUDIT.md`

## Phase 1 — Sécurité (critique)

- [ ] SEC-01 Uploads : authentification, dossiers autorisés, type réel (magic bytes), JPEG/PNG/WebP ≤ 5 Mo, documents en `attachment`, CSP sandbox sur `/s3/**`
- [ ] SEC-02 Suppression du bypass admin en dev
- [ ] SEC-03 WebSocket authentifié par cookie de session (+ contrôle d'origine), suppression de socket.io, diffusion multi-instances via Redis
- [ ] SEC-04 / SEC-05 / SEC-24 Paiements : liaison paiement ↔ inscription/don, contrôle montant/devise, `transactionId` unique (migration), idempotence, plus de simulation
- [ ] SEC-06 Webhook Stripe : refus si secret absent, prise en charge des billets
- [ ] SEC-07 Mot de passe oublié : `APP_URL`, email normalisé, token haché, sessions révoquées, bcrypt 12
- [ ] SEC-08 Emails de masse : envoi individuel par lots (API batch Resend), `notif_email` respecté, comptes supprimés exclus
- [ ] SEC-09 Secrets : échec au démarrage en production si un secret manque ou vaut une valeur par défaut ; compose sans mot de passe en dur
- [ ] BUG-02 `siteUrl` → `APP_URL` ; montants validés (entiers)

## Phase 1 bis — Sécurité (haute / moyenne)

- [ ] SEC-10 Plus de `passwordHash` / token de reset dans les réponses
- [ ] SEC-11 `mediaUrl` des messages limité à nos images
- [ ] SEC-12 Forum : regex échappée, ObjectId validés, signalements privés, longueurs max, masquage immédiat, thématiques = ressources
- [ ] SEC-13 Mentorat : mentor validé/disponible, pas soi-même, message ≥ 100, une demande active, capacité, 5 jours ouvrables + annulation auto, clôture par les deux parties avec motif
- [ ] SEC-14 Index Redis des sessions par utilisateur, révocation à la suspension / au changement de rôle
- [ ] SEC-15 IP client fiable uniquement derrière le proxy (`NUXT_TRUST_PROXY_HOPS`)
- [ ] SEC-16 CSRF double-submit cookie + headers de sécurité (CSP avec nonce, HSTS, XFO, nosniff…)
- [ ] SEC-17 Import de lien : anti-SSRF (IP privées, redirections, taille, délai)
- [ ] SEC-18 HTML assaini (DOMPurify) à l'enregistrement et à l'affichage ; description d'événement en texte
- [ ] SEC-19 / SEC-20 Validation Zod et rate-limit sur les routes publiques
- [ ] SEC-21 Verrou Redis sur les tâches planifiées
- [ ] SEC-22 `npm audit fix` sans montée majeure
- [ ] SEC-23 Variables échappées dans tous les emails
- [ ] Nouveaux points trouvés en cours de route : voir « Journal » en bas

## Phase 2 — Tests

- [ ] Vitest : tests unitaires (validation, utilitaires, paiements, permissions)
- [ ] Tests d'API d'intégration (Postgres/Redis/Mongo/MinIO réels, Stripe/Kkiapay/Resend simulés)
- [ ] `docker-compose.test.yml`
- [ ] Job `test` dans la CI GitHub Actions

## Phase 3 — Qualité & conformité

- [ ] Un seul système d'email (templates TypeScript échappés), suppression de `mail.ts`, `templates/email.ts`, `emails/*.vue`
- [ ] Zod sur toutes les routes qui reçoivent des données, format d'erreur homogène
- [ ] Nettoyage : fichiers de test racine, `generate_emails.*`, `audit.json`, scripts de board, code mort, dépendances inutilisées
- [ ] RGPD : suppression de compte (double confirmation, anonymisation), export JSON, case CGU, vérification d'email
- [ ] Newsletter réelle (Resend, lots, désinscription)
- [ ] KPI admin et dashboard lus dans MongoDB

## Phase 4 — UI / UX

- [ ] Analyse de sites de référence → principes
- [ ] Accueil, inscription/connexion, mentors (liste + fiche), ressources, forum, dashboard, back-office
- [ ] Mobile 375 px, WCAG 2.1 AA, skeletons, performance 3G, i18n, SEO (meta, sitemap, robots, OG)
- [ ] Avant / après

## Phase 5 — Production

- [ ] `runtimeConfig` surchargeable au runtime (`NUXT_*`), devtools coupés en prod, plus d'`allowedHosts`/HMR, Kkiapay chargé à la demande
- [ ] `Dockerfile` : Node 22, utilisateur non-root, healthcheck, `/api/health`
- [ ] `docker-compose.prod.yml` (+ reverse proxy, sauvegardes)
- [ ] Documentation de déploiement (`docs/DEPLOYMENT.md`), `.env.example` complet
- [ ] PR vers `develop`

## Journal

- 2026-12-03 — Audit initial. Constat critique supplémentaire non listé dans la mission : les emails à template
  (`@vue-email/compiler`) ne fonctionnent pas dans le build de production (BUG-01).
