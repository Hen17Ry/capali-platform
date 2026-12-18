# Audit de la plateforme CAP ALI — décembre 2026

> Branche auditée : `origin/feature/email-module` @ `4d045a0` (= `develop` + 1 commit de correctifs CI).
> Références : `Cahier_Des_Charges_CAP_ALI.pdf` v1.0 (avril 2026), README, CONTRIBUTING, `docs/adr/*`, `docs/runbook.md`,
> plans et audits Antigravity (`analyse_capali`, `audit_capali_project`, `plan_admin_module`, `plan_event_registration`,
> `resources_implementation_plan`), lecture intégrale du code serveur (`server/**`) et ciblée du front (`app/**`).
>
> Ce document est la photographie **avant** la branche `chore/production-readiness`. La colonne « Statut » des tableaux
> est mise à jour au fil des corrections (voir aussi [`PRODUCTION_READINESS.md`](./PRODUCTION_READINESS.md)).
>
> **Contre-audit (décembre 2026)** : chaque correction a été retestée de façon indépendante. SEC-02 était inefficace
> (back-office accessible sans compte par un chemin encodé), SEC-07, SEC-14 et SEC-16 partielles ; toutes sont
> désormais corrigées. Résultats, nouveaux constats et points bloquants : [`qa/`](./qa/README.md).
>
> **Mission 3 (18 décembre 2026)** : risques résiduels traités : rapprochement des paiements Kkiapay côté serveur
> (webhook, tâche planifiée) et remboursements Stripe ([`qa/PAYMENT_RECONCILIATION.md`](./qa/PAYMENT_RECONCILIATION.md)),
> retrait du mot de passe administrateur publié ([`qa/ADMIN_SECURITY.md`](./qa/ADMIN_SECURITY.md)), limite de
> connexion par compte, mots de passe compromis refusés, journaux sans secret et rétention de 90 jours, inscriptions
> invité, fichiers, file d'envoi des emails, dépendances et images. État à jour : [`qa/RELEASE_BLOCKERS.md`](./qa/RELEASE_BLOCKERS.md).
>
> **Mission 4 (18 décembre 2026)** : finalisation fonctionnelle. Connexion Google, une demande de mentorat active,
> centre de notifications, modération complète du forum, tableau de bord et actions d'administration, journal
> d'audit, retrait des chiffres et partenaires fictifs, interface bilingue FR/EN. La conformité au cahier des charges
> est désormais suivie exigence par exigence, avec la règle « conforme = testé », dans
> [`qa/REQUIREMENTS_TRACEABILITY.md`](./qa/REQUIREMENTS_TRACEABILITY.md) ; le tableau du §2 ci-dessous reste l'état
> d'avant la mission 4 et sert de point de départ à cette matrice.

## 0. Résumé exécutif

La plateforme est fonctionnellement riche (mentorat, ressources avec éditeur riche, forum, messagerie temps réel, événements
payants, dons Stripe/Kkiapay, galeries, newsletter, back-office complet) et le socle technique est sain (Nuxt 4, Drizzle,
sessions Redis, build et typecheck verts). En revanche, **elle n'est pas déployable en l'état** :

1. **Plusieurs failles critiques exploitables sans compte** : upload de fichiers arbitraires servis sur le domaine (XSS
   stockée, hébergement de phishing), écoute des messages privés de n'importe qui via le WebSocket, validation de
   n'importe quelle inscription payante avec n'importe quel paiement, back-office ouvert si le serveur tourne en mode dev.
2. **Fuite de données personnelles** : chaque publication de ressource envoie un email dont le champ `To:` contient
   **l'adresse de tous les inscrits** (violation RGPD).
3. **Bugs bloquants en production** : tous les emails à base de template plantent une fois buildés (compilateur
   `@vue-email` à l'exécution), les paiements Stripe redirigent vers `http://localhost:3000`, la configuration est figée
   au build (l'image Docker n'aurait aucun secret), mots de passe par défaut connus (Redis sans mot de passe exposé,
   admin seedé avec un mot de passe publié dans le dépôt).
4. **Écarts RGPD du cahier des charges** : pas de suppression de compte, pas d'export, pas de case CGU, pas de
   vérification d'email.
5. **Aucun test automatisé.**

Légende sévérité : **Critique** = exploitable à distance sans privilège, perte d'argent/données, ou production cassée ·
**Haute** = exploitable par un utilisateur connecté ou fuite de données · **Moyenne** = durcissement nécessaire,
conformité · **Basse** = qualité, confort.

---

## 1. Cartographie

### 1.1 Stack réelle

| Composant | Cahier des charges | Implémentation réelle |
|---|---|---|
| Framework | NuxtJS 3 + Nitro | **Nuxt 4.4** + Nitro (Vue 3.5) |
| BDD principale | PostgreSQL 16 + Drizzle | PostgreSQL 16 + Drizzle 0.45 (15 migrations) |
| Forum / messagerie | PostgreSQL (MongoDB explicitement écarté, §12.1) | **MongoDB 7 + Mongoose** (tables Postgres `forum_*` créées mais inutilisées) |
| Auth | JWT access 15 min + refresh 30 j | **Sessions serveur Redis** (cookie `capali_session` HttpOnly, 7 j) — `utils/jwt.ts` est mort |
| Cache / sessions | Redis 7 | Redis 7 (sessions, rate-limit) |
| Fichiers | MinIO/S3 | MinIO, objets `public-read`, servis via le proxy Nitro `/s3/**` |
| Emails | Resend | Resend, **deux systèmes parallèles** (`utils/mail.ts` HTML inline, mort ; `utils/email.ts` + `emails/*.vue` compilés à l'exécution) |
| Paiements | — | Stripe Checkout (dons, billets) + Kkiapay (Mobile Money, XOF) |
| Temps réel | — | WebSocket natif Nitro `/ws` **et** plugin socket.io (doublon, inutilisé) |
| Tâches planifiées | — | `node-cron` dans un plugin Nitro (rappels 48 h) |
| CI | Tests + déploiement | Lint + typecheck + build, **aucun test**, pas de déploiement |

### 1.2 Pages (46)

- **Public** : `/` (landing), `/orientation` (test d'orientation + newsletter), `/mentors`, `/mentors/[id]`, `/resources`,
  `/resources/[id]`, `/forum`, `/forum/[id]`, `/events`, `/events/[id]`, `/galleries`, `/galleries/[id]`,
  `/donate/success`, pages légales (`/mentions-legales`, `/politique-confidentialite`, `/conditions-utilisation`).
- **Auth** : `/auth/login`, `/auth/register` (wizard 3 étapes étudiant/mentor), `/auth/forgot-password`, `/auth/reset-password`.
- **Espace membre** (`/dashboard/**`, middleware `auth.global.ts`) : tableau de bord, profil, annuaire mentors +
  fiche, « Mon mentorat » (côté mentor), messagerie (liste + conversation).
- **Back-office** (`/admin/**`, layout `admin`) : KPIs, utilisateurs, mentors, ressources (TipTap + import de lien),
  événements (+ inscrits), galeries, modération, messages, dons, newsletter.

### 1.3 API (75 routes, `server/api`)

| Domaine | Routes | Auth |
|---|---|---|
| `auth/*` | register, login, logout, me, forgot-password, reset-password | publique / session |
| `user/*` | profile (GET/PATCH), dashboard-stats | session |
| `mentors/*` | liste, fiche, recommandés (score SQL) | **publique** (cahier : authentifiée) |
| `mentorships/*` | request, mentor-requests, `[id]/status` | session |
| `messages/*` | conversations, `[id]` GET/POST, `[id]/close` | session + appartenance |
| `forum/*` (Mongo) | threads CRUD, posts PUT/DELETE, report | lecture publique, écriture session |
| `resources/*` | liste filtrée/paginée, détail | publique |
| `events/*` | liste, détail, `[id]/register`, `[id]/verify` | publique (invités autorisés) |
| `galleries/*` | liste, détail, par événement | publique |
| `donate/*` | stripe, kkiapay, verify, verify-kkiapay | publique |
| `newsletter/subscribe` | — | publique |
| `upload/image`, `upload/file` | — | **aucune** |
| `webhooks/stripe` | dons uniquement | signature Stripe |
| `admin/*` (29 routes) | stats, users, mentors, resources (+scrape), events (+attendees), galleries, reports, messages, donations, newsletter | middleware `server/middleware/admin.ts` |

### 1.4 Données

- **PostgreSQL** : `users`, `mentor_profiles`, `student_profiles`, `mentorship_requests`, `resources`, `events`,
  `event_attendees`, `donations`, `newsletter_subscribers`, `galleries`, `notifications` (inutilisée),
  `oauth_accounts` (inutilisée), `forum_threads`/`forum_posts` (inutilisées).
- **MongoDB** : `ForumThread`, `ForumPost` (avec tableau `reports[]`), `Message` (lié à `mentorship_requests.id`).
- **Redis** : `session:<uuid>` (JSON), `ratelimit:<action>:<ip>`.
- **MinIO** : bucket `capali`, préfixes libres choisis par le client (`?folder=`).

### 1.5 Flux principaux

- **Auth** : `register`/`login` → session Redis + cookie HttpOnly SameSite=Lax → `me` relu à chaque navigation par le
  middleware client. Reset : token aléatoire stocké **en clair** dans `users.reset_password_token`, lien construit avec
  le header `Host`.
- **Don Stripe** : `donate/stripe` crée le don `pending` + Checkout Session → retour `/donate/success` → `donate/verify`
  (ou webhook) passe en `completed` et envoie l'email (à chaque appel).
- **Don Kkiapay** : `donate/kkiapay` crée le don → widget → `donate/verify-kkiapay` interroge l'API Kkiapay
  (montant XOF vérifié, mais `transactionId` réutilisable).
- **Billet d'événement** : `events/[id]/register` (transaction, contrôle de jauge) → Stripe Checkout ou widget Kkiapay →
  `events/[id]/verify` **sans lier le paiement à l'inscription**.
- **Emails** : appels « fire-and-forget » à `emailService.*` → rendu `@vue-email/compiler` (SFC compilées à l'exécution)
  → Resend.
- **Messagerie** : POST HTTP → Mongo → `notifyUser()` sur la Map en mémoire `wsPeers` (une socket par utilisateur,
  instance unique).
- **Cron** : toutes les heures, rappel email des événements commençant dans 48–49 h.

---

## 2. Conformité au cahier des charges

> État d'avant la mission 4. État courant, exigence par exigence : [`qa/REQUIREMENTS_TRACEABILITY.md`](./qa/REQUIREMENTS_TRACEABILITY.md).

Statut : ✅ fait · 🟡 partiel / écart · ❌ manquant · 🔒 corrigé dans `chore/production-readiness`.

### 2.1 Authentification & compte (§4.1, Must Have V1)

| Exigence | État | Commentaire |
|---|---|---|
| Inscription email + mot de passe | ✅ | Zod, rate-limit, bcrypt 12 |
| Inscription OAuth Google | ❌ | `nuxt-auth-utils`, `@auth/*` installés mais non utilisés |
| Statut obligatoire (4 profils) | ✅ | |
| Email de confirmation obligatoire, accès limité sans | 🔒 | c4c7ecc : lien signé 48 h, forum/mentorat exigent un email confirmé ; bandeau de renvoi côté front : phase 3 |
| Redirection vers formulaire mentor étendu | ✅ | Wizard 3 étapes |
| Connexion, messages explicites | ✅ | |
| « Rester connecté » (30 j) | 🔒 | c4c7ecc |
| Reset mot de passe (lien 1 h) | 🔒 | c4c7ecc |
| Photo de profil (upload + recadrage) | 🟡 | Upload sans recadrage |
| Infos profil (pays, ville, domaine, bio 280) | 🔒 | 365f9cb |
| Préférences de notification | 🔒 | 365f9cb : `notif_email` (newsletter, alertes, mentions) ; résumé hebdomadaire hors périmètre |
| Suppression de compte (double confirmation, RGPD) | 🔒 | 365f9cb : mot SUPPRIMER + mot de passe, anonymisation |
| Export JSON des données (RGPD) | 🔒 | 365f9cb |

### 2.2 Mentorat (§4.2, module central)

| Exigence | État | Commentaire |
|---|---|---|
| Formulaire mentor (ville, heures, mode, langues, domaine, max 1–3) | ✅ | Enrichi (expériences, LinkedIn…) ; max accepté jusqu'à 10 |
| Validation admin avant visibilité | 🔒 | 3886bf9 |
| Mise en pause par le mentor | 🟡 | Seulement côté admin |
| Liste filtrée ville / domaine / présentiel-distanciel | 🔒 | 357fbd0 : filtres sujet, ville et format combinables, disponibilité affichée |
| Message obligatoire ≥ 100 caractères | 🔒 | 3886bf9 |
| Une seule demande active à la fois | 🔒 | 3886bf9 : pas de doublon par mentor, 2 mentors maximum par mentoré (règle existante conservée) |
| Délai de 5 jours ouvrables + annulation automatique | 🔒 | bdb6446 : lundi–vendredi, heure de Paris (jours fériés non décomptés) |
| Capacité max du mentor | 🔒 | 3886bf9 : vérifiée à la demande et à l'acceptation, sous verrou |
| Note de refus visible du mentoré | 🔒 | bdb6446 : page « Mes demandes » |
| Coordonnées échangées à l'acceptation | 🟡 | Remplacé par la messagerie interne |
| Clôture par chacune des parties avec motif | 🔒 | bdb6446 |
| Historique des relations clôturées | 🔒 | bdb6446 : conversations relisibles, onglet historique |

### 2.3 Ressources (§4.3)

| Exigence | État | Commentaire |
|---|---|---|
| Thématiques, types, pays, niveau | ✅ | Enums Postgres |
| Recherche plein texte titre + contenu | 🟡 | `ILIKE` (pas de `tsvector`), acceptable au volume actuel |
| Filtres combinables, 20/page, tri date | ✅ | |
| Éditeur riche, upload d'images, aperçu, brouillon | ✅ | TipTap + import de lien social |
| Affichage du contenu riche | 🔒 | HTML assaini (DOMPurify) rendu sur la page de la ressource |

### 2.4 Forum (§4.4, Should Have V1.5)

| Exigence | État | Commentaire |
|---|---|---|
| Thématiques identiques aux ressources | 🔒 | b2b4e0f : liste fermée |
| Fil (titre + message), réponses | ✅ | Réponses à plat (pas d'imbrication à un niveau) |
| Mentions `@pseudo` | 🟡 | Email si le nom complet correspond exactement |
| Signalement → masquage immédiat | 🔒 | b2b4e0f : masqué jusqu'à la décision d'un modérateur |
| Épinglage / fermeture par l'admin | ❌ | Champs présents, aucune route |
| Recherche par mots-clés | 🔒 | b2b4e0f : recherche échappée |

### 2.5 Événements, notifications, messagerie, PWA (§4 récapitulatif)

| Exigence | État | Commentaire |
|---|---|---|
| Agenda France/Bénin/En ligne, inscription, archives | ✅ | + billets payants, jauge, galeries |
| Rappel email 48 h avant | 🔒 | 3886bf9 : invités inclus, places payées seulement, verrou Redis |
| Notifications in-app (cloche) | ❌ | Table `notifications` inutilisée (V1.5) |
| Messagerie interne (V2) | ✅ | Livrée en avance ; pas de signalement de message |
| PWA | ✅ | `@vite-pwa/nuxt` |

### 2.6 Back-office (§4.5)

| Exigence | État | Commentaire |
|---|---|---|
| Inscrits total / ce mois / évolution | 🟡 | Pas de série temporelle |
| Mises en relation actives / clôturées / en attente | ✅ | |
| Ressources les plus consultées | ❌ | Aucun compteur de vues |
| Événements à venir + nombre d'inscrits | ✅ | Le compteur inclut les paiements en attente/échoués |
| Posts signalés en attente | 🔒 | b2b4e0f : lus dans MongoDB |
| Recherche / profil / suspension / suppression d'utilisateur | 🔒 | c3b7aca : `suspended_at` réversible, sessions révoquées |
| Validation mentors (valider / refuser / demander des compléments) | 🟡 | Pas de « demander des compléments » |
| Charge des mentors actifs | ❌ | |
| Newsletter | 🔒 | 252822b : envoi réel par lots, désinscription |

### 2.7 Sécurité & RGPD (§8)

| Exigence | État |
|---|---|
| bcrypt coût 12 | 🔒 |
| Cookies HttpOnly + Secure + SameSite | ✅ (Lax, complété par le CSRF double-submit) |
| Permissions centralisées dans des middlewares | 🟡 (admin oui, le reste route par route) |
| Un utilisateur n'accède qu'à ses données | 🟡 (cf. SEC-03, SEC-04, SEC-10) |
| HTTPS + headers HSTS / nosniff / X-Frame-Options / CSP | 🔒 (CSP avec nonce) |
| Rate limiting Redis (5 connexions/min/IP) | 🔒 |
| CSRF double-submit cookie | 🔒 |
| Zod sur tous les inputs | 🔒 (b0cce68 : dernières routes admin) |
| DOMPurify sur le HTML | 🔒 |
| Uploads 5 Mo, JPEG/PNG/WebP | 🔒 (type lu dans le contenu) |
| Effacement (soft delete + anonymisation) | 🔒 |
| Portabilité (export JSON) | 🔒 |
| Consentement CGU non pré-coché | 🔒 |
| Politique de confidentialité accessible partout | 🔒 (le pied de page n'était rendu que sur l'accueil : BUG-22, ddeb044) |

### 2.8 Exigences non fonctionnelles (§9) et architecture (§5)

| Exigence | État |
|---|---|
| Mobile-first 375 px, WCAG 2.1 AA, skeletons | 🔒 (Lighthouse accessibilité 96–100 sur les pages publiques, skeletons sur les listes) |
| Bundle JS initial < 200 Ko gzip, < 2 s en 3G | 🔒 ≈ 125 Ko de JS (brotli) au premier chargement ; polices auto-hébergées ; HTML compressé par le reverse proxy |
| i18n en place | 🟡 (~100 clés, la plupart des pages en dur) |
| SEO (meta, sitemap, robots, OG) | 🔒 1b21075, ef75fe3 (Lighthouse SEO 100 sur les pages publiques) |
| Nginx (SSL, LB), Docker prod, instances stateless | 🔒 Caddy (HTTPS automatique), image Node 22 non root avec healthcheck, `docker-compose.prod.yml` ; sessions, tâches planifiées (verrou Redis) et WebSocket (pub/sub Redis) compatibles avec plusieurs instances |
| Sauvegardes, monitoring (Uptime Kuma, Sentry), endpoint `/api/health` | 🔒 sauvegardes quotidiennes PostgreSQL et MongoDB (30 jours) et fichiers (7 jours), restaurations testées ; `/api/health` ; supervision externe à brancher sur la sonde (DEPLOYMENT.md §13) ; Sentry non retenu (journaux JSON) |
| Préfixe `/api/v1`, format d'erreur `{ error, code }`, JWT Bearer | 🟡 écarts assumés (cf. §6) |

---

## 3. Failles de sécurité

| ID | Sév. | Où | Problème | Statut |
|---|---|---|---|---|
| SEC-01 | **Critique** | `api/upload/image.post.ts`, `file.post.ts`, `utils/s3.ts` | Aucune authentification. `file` accepte **n'importe quel type** (HTML, SVG, JS) jusqu'à 20 Mo, `image` accepte SVG/GIF, le type vient du client, `?folder=` est libre, objets `public-read` servis sur le même domaine via `/s3/**` → XSS stockée, hébergement de phishing sous `capali.org`, remplissage du stockage. | 🔒 f119ed3 |
| SEC-02 | **Critique** | `server/middleware/admin.ts`, `nuxt.config.ts` (vite `allowedHosts`/HMR `capali.org`) | Bypass admin si `import.meta.dev` et pas de session. La config Vite suggère que `nuxt dev` a été exposé sur `capali.org` : dans ce cas **tout le back-office est ouvert à tout le monde**. | 🔒 c3b7aca, f98b59f ; **inefficace, complétée par 68ba8ff** (contre-audit CA-01) |
| SEC-03 | **Critique** | `server/routes/ws.ts`, `plugins/socket.io.ts`, `composables/useWebsocket.ts` | Le `userId` est lu dans la query string : n'importe qui (même non connecté) s'abonne aux messages privés de n'importe quel utilisateur. socket.io : même faille, et plugin inutilisé. | 🔒 2a4e25c |
| SEC-04 | **Critique** | `api/events/[id]/verify.post.ts` | La session Stripe n'est pas liée à l'inscription (`client_reference_id`, montant, événement, devise non vérifiés) : **n'importe quel paiement réussi (ex. un don de 1 €) valide n'importe quel billet**. Kkiapay : montant non vérifié, `transactionId` réutilisable. Simulation de succès si `NODE_ENV=development` et clés absentes. | 🔒 357bca5 |
| SEC-05 | **Critique** | `api/donate/verify-kkiapay.post.ts` | `transactionId` réutilisable pour plusieurs dons (statistiques gonflées) ; en cas d'erreur réseau, n'importe qui passe un don en `failed` ; simulation en dev. | 🔒 357bca5 |
| SEC-06 | **Critique** | `api/webhooks/stripe.post.ts` | Secret de repli `whsec_placeholder` : si la variable manque, le webhook est falsifiable. | 🔒 357bca5 |
| SEC-07 | **Critique** | `api/auth/forgot-password.post.ts`, `reset-password.post.ts` | Lien de reset construit avec le header `Host` (empoisonnement → vol de token) ; token stocké en clair ; email non normalisé ; le reset n'invalide pas les sessions ; bcrypt coût 10. | 🔒 c4c7ecc |
| SEC-08 | **Critique** | `api/admin/resources/index.post.ts`, `utils/email.ts` | **Fuite RGPD** : l'alerte « nouvelle ressource » envoie un seul email avec `to: [tous les utilisateurs]` (chacun voit toutes les adresses), comptes supprimés inclus, préférence `notif_email` ignorée. L'alerte événement utilise `bcc` mais Resend limite à 50 destinataires → échec silencieux au-delà. | 🔒 e368a8a, 252822b |
| SEC-09 | **Critique** | `docker-compose.yml`, `utils/s3.ts`, `utils/jwt.ts`, `scripts/seed-admin.ts`, `.env.example` | Secrets par défaut : mots de passe Postgres/Mongo/MinIO en dur, **Redis sans mot de passe**, ports BDD/Redis/MinIO/Mongo publiés sur `0.0.0.0`, repli `capali_minio_password`, admin seedé avec le mot de passe initial de l'ancien script (volontairement non recopié) **publié dans le dépôt**. | 🔒 c4c7ecc, e49aae2, 242356d (compose de production : phase 5) |
| SEC-10 | Haute | `api/user/profile.get.ts`, `api/admin/users/[id].get.ts` | Renvoient `passwordHash` et `resetPasswordToken` (l'admin voit les tokens de reset de tous → prise de contrôle de compte possible depuis une session admin ou une XSS admin). | 🔒 c3b7aca |
| SEC-11 | Haute | `api/messages/[id].post.ts`, `pages/dashboard/messages/[id].vue` | `mediaUrl` libre, rendu dans `<a :href>`/`<img :src>` → lien `javascript:` (XSS) ou tracking externe. | 🔒 2e68b5e |
| SEC-12 | Haute | `api/forum/**`, `models/*` | `$regex` construit avec l'entrée brute (ReDoS) ; ObjectId non validés (CastError → 500) ; tableau `reports` (avec `reporterId`) renvoyé publiquement (révèle qui a signalé) ; pas de longueur max ; contenu signalé toujours visible ; catégorie libre. | 🔒 b2b4e0f |
| SEC-13 | Haute | `api/mentorships/request.post.ts`, `api/mentors/*` | `mentorId` non vérifié (on peut viser un non-mentor, un mentor non validé/en pause, ou soi-même) ; message ≥ 100 non appliqué ; capacité non vérifiée ; mentors non validés listés publiquement. | 🔒 3886bf9 |
| SEC-14 | Haute | `api/admin/users/[id].patch.ts`, `utils/session.ts` | Suspension et retrait du rôle admin sans révocation des sessions (données de session figées) ; `deleteAllUserSessions` fait `KEYS session:*` (bloquant, O(n)). | 🔒 c3b7aca (index `user_sessions:<id>`) |
| SEC-15 | Haute | `utils/rateLimit.ts` | `X-Forwarded-For` accepté sans condition → rate-limit contourné en changeant l'en-tête (force brute illimitée sur la connexion). | 🔒 e49aae2 |
| SEC-16 | Haute | global | Pas de protection CSRF (seulement SameSite=Lax), aucun header de sécurité (CSP, HSTS, X-Frame-Options, nosniff, Referrer-Policy). | 🔒 7c13b3e |
| SEC-17 | Haute | `api/admin/resources/scrape.post.ts` | SSRF : toute URL (`http://localhost:9001`, `169.254.169.254`, réseau Docker), pas de limite de taille ni de contrôle des redirections. | 🔒 0e11e9e |
| SEC-18 | Haute | `pages/events/[id].vue`, `pages/resources/[id].vue` | Description d'événement injectée en `v-html` sans échappement ; contenu des ressources (HTML TipTap) non assaini côté serveur (et affiché en texte brut). | 🔒 0e11e9e |
| SEC-19 | Moyenne | `user/profile.patch.ts`, `newsletter/subscribe`, `donate/*`, `events/[id]/register`, `admin/{events,resources,galleries,users}` | Pas de validation Zod : 500 sur entrées invalides, `avatarUrl` arbitraire, `status` arbitraire côté admin, montants décimaux → erreur Stripe. | 🔒 b0cce68 (balayage complet) |
| SEC-20 | Moyenne | `newsletter/subscribe`, `events/[id]/register`, `donate/*` | Aucun rate-limit : envoi d'emails en masse vers des adresses arbitraires depuis notre domaine (réputation d'envoi, spam). | 🔒 252822b, 357bca5 |
| SEC-21 | Moyenne | `plugins/cron.ts` | Avec plusieurs instances, chaque instance envoie les rappels (doublons). | 🔒 3886bf9 |
| SEC-22 | Moyenne | dépendances | `npm audit` : 111 vulnérabilités (6 critiques, 69 hautes), quasi toutes corrigeables sans montée majeure. | 🔒 56f3875, 0189ea0 (reste : `tar`, outillage de build, risque accepté) |
| SEC-23 | Moyenne | `utils/email.ts` (emails HTML inline) | Variables (titre, lieu) interpolées sans échappement dans le HTML des emails. | 🔒 e368a8a |
| SEC-24 | Moyenne | `api/donate/verify.post.ts` | Non idempotent : chaque appel renvoie l'email de remerciement et l'alerte admin. | 🔒 357bca5 |
| SEC-25 | Basse | `api/messages/[id].get.ts` | Les admins lisent toutes les conversations privées (à mentionner dans la politique de confidentialité ou restreindre aux signalements). | 🔒 documenté dans la politique de confidentialité (modération) |
| SEC-26 | Basse | `api/mentors/recommended.get.ts` | Clé de cache construite avec l'identifiant de session brut. | 🔒 3886bf9 (cache supprimé) |

## 4. Bugs fonctionnels et de production

| ID | Sév. | Problème | Statut |
|---|---|---|---|
| BUG-01 | **Critique** | **Les emails à template plantent une fois buildés** : `@vue-email/compiler` compile les SFC à l'exécution, le code généré importe `@vue-email/components` (absent de `.output`) et est écrit dans `node_modules` (impossible avec un utilisateur non-root). Reproduit : `Error: Cannot find module '@vue-email/components'`. | 🔒 e368a8a |
| BUG-02 | **Critique** | `config.public.siteUrl` n'existe pas → les `success_url`/`cancel_url` Stripe (dons et billets) pointent vers `http://localhost:3000` en production. | 🔒 357bca5 |
| BUG-03 | **Critique** | `runtimeConfig` lit `process.env` au build : l'image Docker n'embarque aucune valeur, et les secrets ne peuvent pas être injectés au démarrage. | 🔒 f98b59f |
| BUG-04 | Haute | Webhook Stripe : ne traite pas les billets d'événements ; n'envoie pas d'email. | 🔒 357bca5 |
| BUG-05 | Haute | `admin/newsletter/send` est un mock. | 🔒 252822b |
| BUG-06 | Haute | KPI « posts signalés » (admin) et « membres actifs du forum » (dashboard) lus dans les tables Postgres inutilisées → toujours 0. | 🔒 c3b7aca, b2b4e0f |
| BUG-07 | Haute | Contenu des ressources affiché en HTML brut. | 🔒 edc932b, 454ef43 (HTML assaini ou texte brut selon le contenu) |
| BUG-08 | Moyenne | Rappels 48 h : ignorent les inscrits invités (jointure interne sur `users`), incluent les paiements en attente/échoués. | 🔒 3886bf9 |
| BUG-09 | Moyenne | Demandes de mentorat : expiration 7 j calendaires au lieu de 5 j ouvrables, jamais appliquée. | 🔒 bdb6446 (5 jours ouvrés) |
| BUG-10 | Moyenne | Seul le mentor peut clôturer la relation, sans motif. | 🔒 bdb6446 |
| BUG-11 | Moyenne | Suspension = `deleted_at` : impossible de distinguer un compte suspendu d'un compte effacé (RGPD). | 🔒 7c986c9, c3b7aca |
| BUG-12 | Moyenne | `MONGODB_URI` absent → les routes forum/messagerie attendent 10 s puis renvoient 500. | 🔒 b2b4e0f |
| BUG-13 | Moyenne | `wsPeers` : une seule socket par utilisateur (le 2ᵉ onglet « vole » les notifications), non partagé entre instances. | 🔒 2a4e25c (Redis pub/sub) |
| BUG-14 | Basse | `events.price_eur` commenté « centimes » mais traité en euros. | 🔒 7c986c9 (commentaire corrigé : euros entiers) |
| BUG-15 | Basse | `Dockerfile` : Node 20 (CI en 22), root, pas de healthcheck ; `/api/health` référencé par le runbook mais absent. | 🔒 `/api/health` (8538777) ; Dockerfile Node 22, non root, healthcheck |
| BUG-16 | Moyenne | *Trouvé pendant la PR.* Les pages en cache SWR (`/`, `/events`…) sont rendues sans cookie : un membre connecté y apparaissait déconnecté. | 🔒 c4c7ecc (`useAuth` revérifie la session après hydratation) |
| BUG-17 | Moyenne | *Trouvé pendant la PR.* `mentors/recommended` mis en cache sans les cookies : répondait toujours 401. | 🔒 3886bf9 |
| BUG-18 | Moyenne | *Trouvé pendant la PR.* Formulaires d'événements de l'admin : l'heure saisie était décalée (conversion UTC). | 🔒 0e11e9e |
| BUG-19 | Basse | *Trouvé pendant la PR.* L'image `minio/minio` n'est plus téléchargeable sur Docker Hub ni quay.io (seules les copies déjà en cache fonctionnent). | 🔒 SeaweedFS (S3) en développement, en test et en production |
| BUG-20 | Haute | *Trouvé pendant la PR.* Espace membre inutilisable sur mobile : barre latérale fixe de 260 px, 115 px restants pour le contenu à 375 px. | 🔒 f0c1fc6 (menu en tiroir) |
| BUG-21 | Moyenne | *Trouvé pendant la PR.* Supprimer un événement efface en cascade les billets payés (traces comptables). | 🔒 b0cce68 (suppression refusée, 409) |
| BUG-22 | Haute | *Trouvé pendant la PR.* Le menu et le pied de page n'étaient rendus que sur l'accueil : aucune navigation ni lien légal sur `/mentors`, `/resources`, `/forum`, `/events`, pages légales… ; les liens du menu étaient des ancres de l'accueil. | 🔒 ddeb044 |
| BUG-23 | Moyenne | *Trouvé pendant la PR.* Les sections de l'accueil étaient en `opacity: 0` dans le HTML serveur : page vide jusqu'à l'hydratation (réseau lent, sans JS) ; animations `box-shadow` infinies (repeint continu, blocage 2 s sur mobile). | 🔒 675e4d6 |
| BUG-24 | Basse | *Trouvé pendant la PR.* Chiffres de l'accueil écrits en dur (« 500+ membres actifs », « 50+ mentors validés », « 100+ ressources ») : à confirmer par l'association ou à brancher sur les compteurs réels. | à décider (contenu) |
| BUG-25 | Basse | *Trouvé pendant la PR.* Pas de changement de mot de passe depuis le profil : seul le parcours « Mot de passe oublié » le permet (le cahier des charges ne demande que celui-ci), et le script de création d'administrateur conseillait de « le changer dès la première connexion ». | Message corrigé ; changement depuis le profil : à faire (V1.1) |

## 5. Dette technique

| Sév. | Constat | Statut |
|---|---|---|
| Haute | Aucun test automatisé ; CI sans tests. | 🔒 149 tests unitaires + 66 tests d'API, CI (7349541) |
| Moyenne | Code mort : `utils/mail.ts`, `templates/email.ts`, `utils/jwt.ts`, `plugins/socket.io.ts`, `scripts/fix-urls.ts` ; fichiers racine `test_compiler.ts`, `test_email.cjs`, `test_vue_email.ts`, `generate_emails.{js,cjs}`, `audit.json`, scripts de board `*.sh`. | 🔒 1172526, e368a8a, c4c7ecc, 2a4e25c (reste `server/scripts/fix-urls.ts`, `update_branches.sh` : phase 3) |
| Moyenne | Dépendances inutilisées : `@auth/core`, `@auth/drizzle-adapter`, `h3-zod`, `mitt`, `socket.io`, `socket.io-client`, `engine.io`, `jsonwebtoken`, `@aws-sdk/s3-request-presigner`, `@vue-email/*` (après refonte). | 🔒 56f3875 |
| Moyenne | Format d'erreur et de réponse hétérogène (`message` vs `statusMessage`, `{ data }` vs tableau nu vs `{ success }`). | à harmoniser (erreurs) |
| Moyenne | Client Stripe instancié dans 4 fichiers avec des clés de repli ; vérification Kkiapay dupliquée. | 🔒 357bca5 (`server/utils/payments.ts`) |
| Basse | Nombreux `as any` sur les modèles Mongoose ; `console.*` dispersés au lieu d'un logger. | 🔒 b2b4e0f (modèles typés), e49aae2 (logger JSON) |
| Basse | Documentation : ADR-0004 (JWT) ne reflète pas l'implémentation (sessions Redis) ; README (Node 20, identifiants par défaut). | à corriger |
| Basse | i18n partielle ; SEO incomplet ; pas de skeletons. | 🔒 SEO et skeletons ; i18n : menu, pied de page et accueil traduits, le reste en français (cf. §7) |

## 6. Écarts d'architecture assumés (décisions)

| Sujet | Décision dans cette PR | Pourquoi |
|---|---|---|
| **MongoDB** pour forum et messagerie (le cahier l'écarte) | **Conservé**, durci (validation, timeouts, échappement). Migration vers PostgreSQL **non faite** : décision d'architecture à valider par le porteur du projet. | Fonctionnel, risque de migration de données ; les tables Postgres `forum_*` restent disponibles. |
| **Sessions Redis** au lieu de JWT access/refresh | Conservées et formalisées (ADR-0006) ; « Rester connecté » = session 30 j, sinon courte. | Révocation immédiate (suspension, reset), plus simple et plus sûr que des JWT ; compatible multi-instances. |
| Préfixe `/api/v1`, format `{ error, code }` | Hors périmètre (cf. §7). | Renommer 75 routes casserait tous les appels front sans bénéfice immédiat. |
| Files d'attente d'emails | Envoi par lots via l'API batch Resend (100/appel), sans nouvelle infrastructure. | Le cahier ne prévoit pas de broker ; Redis suffit pour les verrous. |

## 7. Hors périmètre de cette PR (à planifier)

Décisions à prendre par le porteur du projet ou chantiers distincts ; rien ici ne bloque la mise en production.

- **API** : préfixe `/api/v1` et format d'erreur `{ error, code }` du §7.1 (renommer 75 routes casserait le front sans
  bénéfice immédiat ; le format actuel expose déjà un code stable dans `data.code`).
- **OAuth Google** (Must Have V1) : nécessite un client OAuth créé par le porteur du projet ; la table `oauth_accounts`
  existe.
- **MongoDB → PostgreSQL** pour le forum et la messagerie (§6) : migration de données à planifier.
- **Éditeur riche des ressources** : remplacé par un champ texte en juillet (06345c8). Le composant `AdminRichEditor`
  (Tiptap) est conservé ; le contenu HTML est désormais assaini (DOMPurify) côté serveur et l'affichage gère les deux
  formats : il peut être réactivé sans risque XSS.
- **Notifications in-app** (cloche, badge, résumé hebdomadaire `notif_summary`) : table `notifications` prête.
- **Infrastructure** : réplication PostgreSQL, supervision (Uptime Kuma), suivi d'erreurs (Sentry), sauvegardes hors
  site (voir `docs/DEPLOYMENT.md`).
- **Contenus** : statistique « ressources les plus consultées » (compteur de vues), recadrage d'avatar côté client,
  épinglage/fermeture de sujets du forum, signalement d'un message privé.
- **Jours fériés** dans le délai de réponse des mentors (seuls les week-ends sont exclus).
- **Espace femmes, anglais complet** (V2).
- **SEC-25** : l'accès des administrateurs aux conversations est désormais annoncé dans la politique de
  confidentialité ; le restreindre aux conversations signalées supposerait un signalement des messages privés.

## 8. Plan de correction

Le détail, l'avancement et les vérifications de chaque phase sont suivis dans [`PRODUCTION_READINESS.md`](./PRODUCTION_READINESS.md).
