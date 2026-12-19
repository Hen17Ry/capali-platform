# Production readiness — suivi d'avancement

Branche : `chore/production-readiness` (depuis `origin/feature/email-module`) → PR vers `develop`.
Constat initial détaillé : [`AUDIT.md`](./AUDIT.md). Chaque phase se termine par `npm run lint`, `npx nuxi typecheck`,
`npm run build` et les tests, tous verts.

Légende : `[x]` fait · `[ ]` à faire · `[~]` partiel (voir note).

> Le contre-audit de décembre 2026 a revérifié ces cases une par une ; la mission 3 a traité les risques résiduels ;
> la mission 4 a finalisé les fonctions du cahier des charges (matrice : [`qa/REQUIREMENTS_TRACEABILITY.md`](./qa/REQUIREMENTS_TRACEABILITY.md)) ;
> la mission 5 a repris l'interface, le système de composants et l'accessibilité ([`UI.md`](./UI.md)).
> Voir [`qa/README.md`](./qa/README.md) et [`qa/RELEASE_BLOCKERS.md`](./qa/RELEASE_BLOCKERS.md) pour ce qui reste à
> faire avant la mise en production.

## Phase 0 — Base

- [x] Branche créée depuis `origin/feature/email-module` (`4d045a0`)
- [x] État initial : lint ✅ (0 erreur, 50 warnings) · typecheck ✅ · build ✅ · tests : aucun
- [x] Audit complet → `docs/AUDIT.md`

## Phase 1 — Sécurité (critique)

- [x] SEC-01 Uploads : authentification, dossiers autorisés, type réel (magic bytes), JPEG/PNG/WebP ≤ 5 Mo, documents en `attachment`, CSP sandbox sur `/s3/**`
- [x] SEC-02 Suppression du bypass admin en dev
- [x] SEC-03 WebSocket authentifié par cookie de session (+ contrôle d'origine), suppression de socket.io, diffusion multi-instances via Redis
- [x] SEC-04 / SEC-05 / SEC-24 Paiements : liaison paiement ↔ inscription/don, contrôle montant/devise, `transactionId` unique (migration), idempotence, plus de simulation
- [x] SEC-06 Webhook Stripe : refus si secret absent, prise en charge des billets
- [x] SEC-07 Mot de passe oublié : `APP_URL`, email normalisé, token haché, sessions révoquées, bcrypt 12
- [x] SEC-08 Emails de masse : envoi individuel par lots (API batch Resend), `notif_email` respecté, comptes supprimés exclus
- [x] SEC-09 Secrets : échec au démarrage en production si un secret manque ou vaut une valeur par défaut ; compose sans mot de passe en dur
- [x] BUG-02 `siteUrl` → `APP_URL` ; montants validés (entiers)

## Phase 1 bis — Sécurité (haute / moyenne)

- [x] SEC-10 Plus de `passwordHash` / token de reset dans les réponses
- [x] SEC-11 `mediaUrl` des messages limité à nos images
- [x] SEC-12 Forum : regex échappée, ObjectId validés, signalements privés, longueurs max, masquage immédiat, thématiques = ressources
- [x] SEC-13 Mentorat : mentor validé/disponible, pas soi-même, message ≥ 100, une demande active, capacité, 5 jours ouvrables + annulation auto, clôture par les deux parties avec motif
- [x] SEC-14 Index Redis des sessions par utilisateur, révocation à la suspension / au changement de rôle
- [x] SEC-15 IP client fiable uniquement derrière le proxy (`NUXT_TRUST_PROXY_HOPS`)
- [x] SEC-16 CSRF double-submit cookie + headers de sécurité (CSP avec nonce, HSTS, XFO, nosniff…)
- [x] SEC-17 Import de lien : anti-SSRF (IP privées, redirections, taille, délai)
- [x] SEC-18 HTML assaini (DOMPurify) à l'enregistrement et à l'affichage ; description d'événement en texte
- [~] SEC-19 / SEC-20 Validation Zod et rate-limit sur les routes publiques (rate-limit fait ; Zod sur les routes sensibles, balayage complet en phase 3)
- [x] SEC-21 Verrou Redis sur les tâches planifiées
- [x] SEC-22 `npm audit fix` sans montée majeure
- [x] SEC-23 Variables échappées dans tous les emails
- [x] Nouveaux points trouvés en cours de route : voir « Journal » en bas et `AUDIT.md` (BUG-16 à BUG-19)

## Phase 2 — Tests

- [x] Vitest : 149 tests unitaires (validation, CSRF/CSP, config, jetons, assainissement, SSRF, uploads, emails, auth) — `npm test`
- [x] 66 tests d'API sur le build de production (Postgres/Redis/Mongo/S3 réels, Stripe/Kkiapay simulés, emails journalisés) — `npm run test:api`
- [x] `docker-compose.test.yml` (S3 via SeaweedFS : l'image MinIO n'est plus publiée)
- [x] CI GitHub Actions : lint, typage (app + tests), tests unitaires, `npm audit` (critique), build, tests d'API

## Phase 3 — Qualité & conformité

- [x] Un seul système d'email (templates TypeScript échappés), suppression de `mail.ts`, `templates/email.ts`, `emails/*.vue`
- [x] Zod sur toutes les routes qui reçoivent des données (identifiants compris), format d'erreur homogène (`httpError` : message français + `data.code`)
- [x] Nettoyage : fichiers de test racine, `generate_emails.*`, `audit.json`, scripts de board, `fix-urls.ts`, `update_branches.sh`, dépendances inutilisées (`AdminRichEditor` gardé : voir hors périmètre)
- [x] RGPD : case CGU, vérification d'email (+ bandeau de renvoi), suppression de compte (mot SUPPRIMER + mot de passe, anonymisation), export JSON
- [x] Préférences de notification (`notif_email`) dans le profil ; bio, pays d'origine et domaine modifiables
- [x] Mentorat : 5 jours ouvrés, clôture par chacun avec motif (BUG-09, BUG-10), historique lisible, page « Mes demandes » (annulation), onglet historique mentor
- [x] Newsletter réelle (Resend, lots, désinscription)
- [x] KPI admin et dashboard lus dans MongoDB
- [x] Liste des sujets hors périmètre (cf. `AUDIT.md` §7)

## Phase 4 — UI / UX

- [x] Analyse de sites de référence → principes (`docs/UI.md`) : ADPList, Campus France, dons Wikimedia, Linear (MentorCruise refuse l'accès automatisé)
- [x] Navigation : menu, pied de page et lien d'évitement sur toutes les pages publiques (BUG-22)
- [x] Accueil (contenu visible sans JS, animations composées : BUG-23), mentors (filtres, disponibilité, sujets lisibles), fiche mentor, forum, ressources, espace membre, back-office
- [x] Mobile 375 px, WCAG 2.1 AA (Lighthouse accessibilité 96–100), skeletons, performance 3G (≈ 125 Ko de JS, polices locales, images allégées), SEO (meta, sitemap, robots, OG : Lighthouse 100)
- [x] i18n (mission 4) : interface publique, espace membre et l'essentiel du back-office en FR/EN, messages du serveur traduits, tests de parité ; restent en français : emails, textes juridiques, test d'orientation, éditeurs de contenu ([`qa/I18N_REPORT.md`](./qa/I18N_REPORT.md))
- [x] Avant / après : captures mobile et bureau sur le build de production (données de démonstration)
- [x] Mission 5 — audit UX par écran et sites de référence ([`qa/UI_UX_AUDIT.md`](./qa/UI_UX_AUDIT.md)), système de composants sans bibliothèque ([`DESIGN_SYSTEM.md`](./DESIGN_SYSTEM.md)), dialogues natifs remplacés (test qui les interdit), accueil selon la situation, back-office traduit et sécurisé (PD-13, PD-25)
- [x] Mission 5 — largeurs de 320 à 1 440 px ([`qa/RESPONSIVE_REPORT.md`](./qa/RESPONSIVE_REPORT.md)), axe-core et clavier ([`qa/ACCESSIBILITY_REPORT.md`](./qa/ACCESSIBILITY_REPORT.md)), performance avant / après en 3G ([`qa/FRONTEND_PERFORMANCE.md`](./qa/FRONTEND_PERFORMANCE.md)), comparaison visuelle ([`qa/VISUAL_COMPARISON.md`](./qa/VISUAL_COMPARISON.md))
- [x] Mission 5 — 28 tests d'interface Playwright (`tests/e2e`), lancés par la CI avec captures en cas d'échec
- [~] Lecteurs d'écran réels et chargement < 2 s en 3G sur toutes les pages : non atteints ou non vérifiés (M5-3, M5-4 de [`qa/RELEASE_BLOCKERS.md`](./qa/RELEASE_BLOCKERS.md))

## Phase 5 — Production

- [x] `runtimeConfig` surchargeable au runtime (`NUXT_*`), devtools coupés en prod, plus d'`allowedHosts`/HMR, Kkiapay chargé à la demande
- [x] `Dockerfile` : Node 22, utilisateur non root, healthcheck ; outils autonomes `ops/migrate.mjs` et `ops/seed-admin.mjs` (l'image ne contient ni `tsx` ni les sources)
- [x] `docker-compose.prod.yml` : Caddy (HTTPS, compression), migrations au démarrage, bases sur réseau interne sans port publié, application en lecture seule, sauvegardes quotidiennes (30 j / 7 j), journaux des conteneurs dans journald (89 jours, mission 4)
- [x] `docs/DEPLOYMENT.md` (VPS pas à pas), `deploy/production.env.example`, runbook réécrit, README, ADR-0006 (sessions Redis, remplace l'ADR-0004) ; `.env.example` complet ; `docker-compose.yml` de dev limité à 127.0.0.1 et passé sur SeaweedFS (BUG-19)
- [x] CI : job « Image et pile de production » (compose valide, build de l'image, contenu, utilisateur non root)
- [x] PR vers `develop` (#89, ouverte ; non fusionnée)

## Journal

- 2026-12-19 — Mission 5 (interface, design system, accessibilité). Jetons et composants communs (boutons, champs,
  fenêtres `<dialog>`, confirmations, messages brefs, récapitulatif d'erreurs, pagination) ; dialogues natifs retirés ;
  accueil selon la situation, chiffres réels ; menus au clavier (une `transition: all` rendait les liens du menu
  mobile inatteignables) ; back-office traduit, tableaux en fiches sous 768 px, éditeur riche rétabli ; suppression
  d'un membre par l'équipe avec motif, mot de passe, limite et journal, jamais un administrateur (PD-13) ; newsletter
  confirmée et tracée. Mesures avant / après sur les mêmes données : contenu coupé 32 → 3 mesures sur 491 (corrigées
  ensuite) ; axe 36 → 151 captures sur 162 sans violation (corrections ensuite, reste un faux positif) ; LCP de
  l'accueil en 3G simulé 4,3 → 2,9 s. Trouvés en route : 4 mentors recommandés au lieu de 3 au plus, décalage de la
  carte de connexion (bouton Google), objets `Intl` recréés à chaque date, une violation de CSP par image dans la
  console (`<NuxtImg>`). Pile de production locale reconstruite : santé, compression, en-têtes, et 29 vérifications
  dans Chromium (largeurs 375 et 1 280 px, inscription, connexion, refus du back-office). 28 tests d'interface,
  431 tests unitaires, 281 tests d'API.
- 2026-12-18 — Mission 4 (finalisation fonctionnelle). Connexion Google OpenID Connect ; inscription sans
  énumération (option B) ; changement de mot de passe ; avatar recadré et réservé aux adresses confirmées ; une seule
  demande de mentorat active, coordonnées à l'acceptation, pause et capacité par le mentor ; forum : épingler, fermer,
  catégories = thèmes, recherche, vues par visiteur, décisions de modération journalisées ; centre de notifications
  (réponses, mentions, rappels d'événement compris) ; messagerie paginée ; tableau de bord et actions
  d'administration, journal d'audit ; chiffres et partenaires fictifs retirés ; test d'orientation sans inscription
  imposée ; état des inscriptions aux événements ; interface bilingue ; journaux des conteneurs à 89 jours. Décisions
  et écarts : [`qa/PRODUCT_DECISIONS.md`](./qa/PRODUCT_DECISIONS.md), [`qa/FUNCTIONAL_AUDIT.md`](./qa/FUNCTIONAL_AUDIT.md).
- 2026-12-18 — Mission 3 (risques résiduels). Rapprochement Kkiapay côté serveur (webhook authentifié, référence
  `PAY-…` par tentative, vérification serveur, tâche toutes les 2 minutes, journal financier, page Paiements de
  l'administration) et remboursements Stripe constatés ; mot de passe administrateur publié retiré et refusé, outil
  `ops/admin-security.mjs` ; limite de connexion par compte ; mots de passe de 12 caractères, compromis refusés ;
  journaux sans secret, Caddy 89 jours ; inscription invité protégée par lien de reprise ; règles d'envoi d'images
  et outil `ops/storage-gc.mjs` ; file d'envoi des emails (page Emails) ; `css-what` 8.1, garde contre les pages trop
  imbriquées ; actions GitHub v7 ; SeaweedFS 4.58 et Alpine 3.25. Migrations 0020 et 0021. ADR-0006 complété
  (`SameSite=Lax`), ADR-0007. Vérifications : lint ✅, typecheck ✅, build ✅, 239 tests unitaires, 215 tests
  d'API, image sans vulnérabilité, pile de production locale (santé, persistance, sauvegardes, tâche planifiée).
- 2026-12-17 — Phase 5 terminée. Pile de production essayée de bout en bout sur une copie propre du dépôt
  (domaine `localhost`, certificat local de Caddy) : migrations au démarrage (rejouables, sous verrou), création du
  bucket, premier administrateur, connexion, dépôt et relecture d'un fichier, WebSocket via Caddy, compression zstd,
  redirection HTTP → HTTPS, HSTS, seul Caddy publie des ports, PostgreSQL sans accès à Internet, retour à l'image
  précédente par `APP_VERSION`. Sauvegardes PostgreSQL, MongoDB et fichiers écrites puis **restaurées** avec les
  commandes de `DEPLOYMENT.md`. Trouvé en route : pas de changement de mot de passe depuis le profil (BUG-25).
  Vérifications : lint ✅, typecheck ✅, 166 tests unitaires ✅, build ✅, 75 tests d'API ✅.

- 2026-12-17 — Phase 4 terminée. Trouvés en route : menu et pied de page absents de toutes les pages sauf l'accueil
  (BUG-22, l'audit disait la politique de confidentialité « accessible partout »), contenu de l'accueil invisible avant
  l'hydratation et animations coûteuses (BUG-23), chiffres de l'accueil en dur (BUG-24, à décider), manifeste PWA en
  double (`public/manifest.webmanifest` sans icônes), HTML non compressé par Node (à faire par le reverse proxy).
  Ajout de `npm run db:seed:demo`. Vérifications : lint 0 erreur 0 avertissement, typecheck ✅, build ✅,
  166 tests unitaires, 75 tests d'API.

- 2026-12-03 — Phase 3 terminée. Zod et format d'erreur sur les dernières routes admin (galeries notamment), refus de
  supprimer un événement avec des billets payés, RGPD (suppression anonymisée, export), préférences d'email, mentorat
  conforme (jours ouvrés, clôture par chacun, historique, « Mes demandes »). Trouvés en route : l'espace membre était
  inutilisable sur mobile (barre latérale fixe de 260 px) ; l'éditeur de ressources écrit du texte brut depuis 06345c8,
  que l'assainissement à l'enregistrement aurait abîmé (`&` → `&amp;`) : seul le HTML est désormais assaini.
  Vérifications : lint 0 erreur 0 avertissement, typecheck ✅, build ✅, 159 tests unitaires, 75 tests d'API.

- 2026-12-03 — Phase 2 terminée : 149 tests unitaires, 66 tests d'API, CI. Vérifications : lint 0 erreur, typecheck ✅,
  build ✅ (aussi sans `.env`), tests ✅. Corrigés en route : affichage du contenu des ressources (BUG-07, oublié en
  phase 1), valeurs par défaut de `.env.example` refusées en production.
- 2026-12-03 — Phases 1 et 1 bis terminées (sécurité). Points trouvés en route : pages SWR rendues sans cookie
  (BUG-16), `mentors/recommended` toujours en 401 (BUG-17), décalage horaire des formulaires d'événements (BUG-18),
  image MinIO introuvable (BUG-19), `$fetch` auto-importé figé (le jeton CSRF passe par `window.fetch`), Zod 4 applique
  les valeurs par défaut aux clés absentes des PATCH (`validatePatchBody`). `npm audit --omit=dev` : 6 critiques →
  0 ; reste `tar` (outillage de build via `@vercel/nft`, absent de l'image) : risque accepté.
- 2026-12-03 — Audit initial. Constat critique supplémentaire non listé dans la mission : les emails à template
  (`@vue-email/compiler`) ne fonctionnent pas dans le build de production (BUG-01).
