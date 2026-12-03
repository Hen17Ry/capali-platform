# Audit de la plateforme CAP ALI — décembre 2026

> Branche auditée : `origin/feature/email-module` @ `4d045a0` (= `develop` + 1 commit de correctifs CI).
> Références : `Cahier_Des_Charges_CAP_ALI.pdf` v1.0 (avril 2026), README, CONTRIBUTING, `docs/adr/*`, `docs/runbook.md`,
> plans et audits Antigravity (`analyse_capali`, `audit_capali_project`, `plan_admin_module`, `plan_event_registration`,
> `resources_implementation_plan`), lecture intégrale du code serveur (`server/**`) et ciblée du front (`app/**`).
>
> Ce document est la photographie **avant** la branche `chore/production-readiness`. La colonne « Statut » des tableaux
> est mise à jour au fil des corrections (voir aussi [`PRODUCTION_READINESS.md`](./PRODUCTION_READINESS.md)).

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

Statut : ✅ fait · 🟡 partiel / écart · ❌ manquant · 🔒 corrigé dans `chore/production-readiness`.

### 2.1 Authentification & compte (§4.1, Must Have V1)

| Exigence | État | Commentaire |
|---|---|---|
| Inscription email + mot de passe | ✅ | Zod, rate-limit, bcrypt 12 |
| Inscription OAuth Google | ❌ | `nuxt-auth-utils`, `@auth/*` installés mais non utilisés |
| Statut obligatoire (4 profils) | ✅ | |
| Email de confirmation obligatoire, accès limité sans | ❌ | `email_verified_at` jamais renseigné |
| Redirection vers formulaire mentor étendu | ✅ | Wizard 3 étapes |
| Connexion, messages explicites | ✅ | |
| « Rester connecté » (30 j) | 🟡 | Session fixe de 7 j |
| Reset mot de passe (lien 1 h) | 🟡 | Fonctionne mais 5 failles (cf. SEC-07) |
| Photo de profil (upload + recadrage) | 🟡 | Upload sans recadrage |
| Infos profil (pays, ville, domaine, bio 280) | 🟡 | `profile.patch` ne modifie que nom/avatar/ville + champs mentor/étudiant |
| Préférences de notification | ❌ | Colonnes `notif_email`/`notif_summary` présentes, ni API ni UI |
| Suppression de compte (double confirmation, RGPD) | ❌ | |
| Export JSON des données (RGPD) | ❌ | |

### 2.2 Mentorat (§4.2, module central)

| Exigence | État | Commentaire |
|---|---|---|
| Formulaire mentor (ville, heures, mode, langues, domaine, max 1–3) | ✅ | Enrichi (expériences, LinkedIn…) ; max accepté jusqu'à 10 |
| Validation admin avant visibilité | 🟡 | Validation existe mais `mentors/*` affichent aussi les profils non validés et en pause |
| Mise en pause par le mentor | 🟡 | Seulement côté admin |
| Liste filtrée ville / domaine / présentiel-distanciel | 🟡 | Recherche texte côté client uniquement |
| Message obligatoire ≥ 100 caractères | ❌ | Message par défaut injecté si vide |
| Une seule demande active à la fois | 🟡 | 2 demandes actives autorisées, pas de contrôle de doublon fiable |
| Délai de 5 jours ouvrables + annulation automatique | ❌ | Expiration à 7 jours calendaires, jamais appliquée |
| Capacité max du mentor | 🟡 | Vérifiée à l'acceptation seulement |
| Note de refus visible du mentoré | 🟡 | Stockée ; aucune vue « mes demandes » côté mentoré |
| Coordonnées échangées à l'acceptation | 🟡 | Remplacé par la messagerie interne |
| Clôture par chacune des parties avec motif | 🟡 | Mentor seulement, sans motif |
| Historique des relations clôturées | ❌ | |

### 2.3 Ressources (§4.3)

| Exigence | État | Commentaire |
|---|---|---|
| Thématiques, types, pays, niveau | ✅ | Enums Postgres |
| Recherche plein texte titre + contenu | 🟡 | `ILIKE` (pas de `tsvector`), acceptable au volume actuel |
| Filtres combinables, 20/page, tri date | ✅ | |
| Éditeur riche, upload d'images, aperçu, brouillon | ✅ | TipTap + import de lien social |
| Affichage du contenu riche | ❌ | **Le HTML s'affiche en texte brut** (`{{ resource.content }}`) |

### 2.4 Forum (§4.4, Should Have V1.5)

| Exigence | État | Commentaire |
|---|---|---|
| Thématiques identiques aux ressources | 🟡 | Catégories libres différentes |
| Fil (titre + message), réponses | ✅ | Réponses à plat (pas d'imbrication à un niveau) |
| Mentions `@pseudo` | 🟡 | Email si le nom complet correspond exactement |
| Signalement → masquage immédiat | ❌ | Signalement stocké, contenu toujours visible |
| Épinglage / fermeture par l'admin | ❌ | Champs présents, aucune route |
| Recherche par mots-clés | 🟡 | Titre uniquement, regex non échappée |

### 2.5 Événements, notifications, messagerie, PWA (§4 récapitulatif)

| Exigence | État | Commentaire |
|---|---|---|
| Agenda France/Bénin/En ligne, inscription, archives | ✅ | + billets payants, jauge, galeries |
| Rappel email 48 h avant | 🟡 | Ignore les invités, inclut les inscriptions non payées, doublons multi-instances |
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
| Posts signalés en attente | ❌ | Compté dans Postgres alors que le forum est dans Mongo → toujours 0 |
| Recherche / profil / suspension / suppression d'utilisateur | 🟡 | Suspension = `deleted_at` (confondu avec l'effacement RGPD), sessions non révoquées |
| Validation mentors (valider / refuser / demander des compléments) | 🟡 | Pas de « demander des compléments » |
| Charge des mentors actifs | ❌ | |
| Newsletter | ❌ | `admin/newsletter/send` est un **mock** (`console.log`) |

### 2.7 Sécurité & RGPD (§8)

| Exigence | État |
|---|---|
| bcrypt coût 12 | 🟡 (reset en coût 10) |
| Cookies HttpOnly + Secure + SameSite | 🟡 (Lax) |
| Permissions centralisées dans des middlewares | 🟡 (admin oui, le reste route par route) |
| Un utilisateur n'accède qu'à ses données | 🟡 (cf. SEC-03, SEC-04, SEC-10) |
| HTTPS + headers HSTS / nosniff / X-Frame-Options / CSP | ❌ |
| Rate limiting Redis (5 connexions/min/IP) | 🟡 (contournable, SEC-15) |
| CSRF double-submit cookie | ❌ |
| Zod sur tous les inputs | 🟡 (~1/3 des routes) |
| DOMPurify sur le HTML | ❌ |
| Uploads 5 Mo, JPEG/PNG/WebP | ❌ (SVG, GIF, et tout type via `upload/file`) |
| Effacement (soft delete + anonymisation) | ❌ |
| Portabilité (export JSON) | ❌ |
| Consentement CGU non pré-coché | ❌ |
| Politique de confidentialité accessible partout | ✅ (footer) |

### 2.8 Exigences non fonctionnelles (§9) et architecture (§5)

| Exigence | État |
|---|---|
| Mobile-first 375 px, WCAG 2.1 AA, skeletons | 🟡 / 🟡 / ❌ |
| Bundle JS initial < 200 Ko gzip, < 2 s en 3G | à mesurer |
| i18n en place | 🟡 (~100 clés, la plupart des pages en dur) |
| SEO (meta, sitemap, robots, OG) | 🟡 (15/46 pages avec meta, pas de sitemap) |
| Nginx (SSL, LB), Docker prod, instances stateless | 🟡 (Dockerfile root/Node 20, WebSocket et cron non stateless) |
| Sauvegardes, monitoring (Uptime Kuma, Sentry), endpoint `/api/health` | 🟡 (runbook seulement, `/api/health` n'existe pas) |
| Préfixe `/api/v1`, format d'erreur `{ error, code }`, JWT Bearer | 🟡 écarts assumés (cf. §6) |

---

## 3. Failles de sécurité

| ID | Sév. | Où | Problème | Statut |
|---|---|---|---|---|
| SEC-01 | **Critique** | `api/upload/image.post.ts`, `file.post.ts`, `utils/s3.ts` | Aucune authentification. `file` accepte **n'importe quel type** (HTML, SVG, JS) jusqu'à 20 Mo, `image` accepte SVG/GIF, le type vient du client, `?folder=` est libre, objets `public-read` servis sur le même domaine via `/s3/**` → XSS stockée, hébergement de phishing sous `capali.org`, remplissage du stockage. | à corriger |
| SEC-02 | **Critique** | `server/middleware/admin.ts`, `nuxt.config.ts` (vite `allowedHosts`/HMR `capali.org`) | Bypass admin si `import.meta.dev` et pas de session. La config Vite suggère que `nuxt dev` a été exposé sur `capali.org` : dans ce cas **tout le back-office est ouvert à tout le monde**. | à corriger |
| SEC-03 | **Critique** | `server/routes/ws.ts`, `plugins/socket.io.ts`, `composables/useWebsocket.ts` | Le `userId` est lu dans la query string : n'importe qui (même non connecté) s'abonne aux messages privés de n'importe quel utilisateur. socket.io : même faille, et plugin inutilisé. | à corriger |
| SEC-04 | **Critique** | `api/events/[id]/verify.post.ts` | La session Stripe n'est pas liée à l'inscription (`client_reference_id`, montant, événement, devise non vérifiés) : **n'importe quel paiement réussi (ex. un don de 1 €) valide n'importe quel billet**. Kkiapay : montant non vérifié, `transactionId` réutilisable. Simulation de succès si `NODE_ENV=development` et clés absentes. | à corriger |
| SEC-05 | **Critique** | `api/donate/verify-kkiapay.post.ts` | `transactionId` réutilisable pour plusieurs dons (statistiques gonflées) ; en cas d'erreur réseau, n'importe qui passe un don en `failed` ; simulation en dev. | à corriger |
| SEC-06 | **Critique** | `api/webhooks/stripe.post.ts` | Secret de repli `whsec_placeholder` : si la variable manque, le webhook est falsifiable. | à corriger |
| SEC-07 | **Critique** | `api/auth/forgot-password.post.ts`, `reset-password.post.ts` | Lien de reset construit avec le header `Host` (empoisonnement → vol de token) ; token stocké en clair ; email non normalisé ; le reset n'invalide pas les sessions ; bcrypt coût 10. | à corriger |
| SEC-08 | **Critique** | `api/admin/resources/index.post.ts`, `utils/email.ts` | **Fuite RGPD** : l'alerte « nouvelle ressource » envoie un seul email avec `to: [tous les utilisateurs]` (chacun voit toutes les adresses), comptes supprimés inclus, préférence `notif_email` ignorée. L'alerte événement utilise `bcc` mais Resend limite à 50 destinataires → échec silencieux au-delà. | à corriger |
| SEC-09 | **Critique** | `docker-compose.yml`, `utils/s3.ts`, `utils/jwt.ts`, `scripts/seed-admin.ts`, `.env.example` | Secrets par défaut : mots de passe Postgres/Mongo/MinIO en dur, **Redis sans mot de passe**, ports BDD/Redis/MinIO/Mongo publiés sur `0.0.0.0`, repli `capali_minio_password`, admin seedé avec le mot de passe `CapAli@2026` **publié dans le dépôt**. | à corriger |
| SEC-10 | Haute | `api/user/profile.get.ts`, `api/admin/users/[id].get.ts` | Renvoient `passwordHash` et `resetPasswordToken` (l'admin voit les tokens de reset de tous → prise de contrôle de compte possible depuis une session admin ou une XSS admin). | à corriger |
| SEC-11 | Haute | `api/messages/[id].post.ts`, `pages/dashboard/messages/[id].vue` | `mediaUrl` libre, rendu dans `<a :href>`/`<img :src>` → lien `javascript:` (XSS) ou tracking externe. | à corriger |
| SEC-12 | Haute | `api/forum/**`, `models/*` | `$regex` construit avec l'entrée brute (ReDoS) ; ObjectId non validés (CastError → 500) ; tableau `reports` (avec `reporterId`) renvoyé publiquement (révèle qui a signalé) ; pas de longueur max ; contenu signalé toujours visible ; catégorie libre. | à corriger |
| SEC-13 | Haute | `api/mentorships/request.post.ts`, `api/mentors/*` | `mentorId` non vérifié (on peut viser un non-mentor, un mentor non validé/en pause, ou soi-même) ; message ≥ 100 non appliqué ; capacité non vérifiée ; mentors non validés listés publiquement. | à corriger |
| SEC-14 | Haute | `api/admin/users/[id].patch.ts`, `utils/session.ts` | Suspension et retrait du rôle admin sans révocation des sessions (données de session figées) ; `deleteAllUserSessions` fait `KEYS session:*` (bloquant, O(n)). | à corriger |
| SEC-15 | Haute | `utils/rateLimit.ts` | `X-Forwarded-For` accepté sans condition → rate-limit contourné en changeant l'en-tête (force brute illimitée sur la connexion). | à corriger |
| SEC-16 | Haute | global | Pas de protection CSRF (seulement SameSite=Lax), aucun header de sécurité (CSP, HSTS, X-Frame-Options, nosniff, Referrer-Policy). | à corriger |
| SEC-17 | Haute | `api/admin/resources/scrape.post.ts` | SSRF : toute URL (`http://localhost:9001`, `169.254.169.254`, réseau Docker), pas de limite de taille ni de contrôle des redirections. | à corriger |
| SEC-18 | Haute | `pages/events/[id].vue`, `pages/resources/[id].vue` | Description d'événement injectée en `v-html` sans échappement ; contenu des ressources (HTML TipTap) non assaini côté serveur (et affiché en texte brut). | à corriger |
| SEC-19 | Moyenne | `user/profile.patch.ts`, `newsletter/subscribe`, `donate/*`, `events/[id]/register`, `admin/{events,resources,galleries,users}` | Pas de validation Zod : 500 sur entrées invalides, `avatarUrl` arbitraire, `status` arbitraire côté admin, montants décimaux → erreur Stripe. | à corriger |
| SEC-20 | Moyenne | `newsletter/subscribe`, `events/[id]/register`, `donate/*` | Aucun rate-limit : envoi d'emails en masse vers des adresses arbitraires depuis notre domaine (réputation d'envoi, spam). | à corriger |
| SEC-21 | Moyenne | `plugins/cron.ts` | Avec plusieurs instances, chaque instance envoie les rappels (doublons). | à corriger |
| SEC-22 | Moyenne | dépendances | `npm audit` : 111 vulnérabilités (6 critiques, 69 hautes), quasi toutes corrigeables sans montée majeure. | à corriger |
| SEC-23 | Moyenne | `utils/email.ts` (emails HTML inline) | Variables (titre, lieu) interpolées sans échappement dans le HTML des emails. | à corriger |
| SEC-24 | Moyenne | `api/donate/verify.post.ts` | Non idempotent : chaque appel renvoie l'email de remerciement et l'alerte admin. | à corriger |
| SEC-25 | Basse | `api/messages/[id].get.ts` | Les admins lisent toutes les conversations privées (à mentionner dans la politique de confidentialité ou restreindre aux signalements). | à documenter |
| SEC-26 | Basse | `api/mentors/recommended.get.ts` | Clé de cache construite avec l'identifiant de session brut. | à corriger |

## 4. Bugs fonctionnels et de production

| ID | Sév. | Problème | Statut |
|---|---|---|---|
| BUG-01 | **Critique** | **Les emails à template plantent une fois buildés** : `@vue-email/compiler` compile les SFC à l'exécution, le code généré importe `@vue-email/components` (absent de `.output`) et est écrit dans `node_modules` (impossible avec un utilisateur non-root). Reproduit : `Error: Cannot find module '@vue-email/components'`. | à corriger |
| BUG-02 | **Critique** | `config.public.siteUrl` n'existe pas → les `success_url`/`cancel_url` Stripe (dons et billets) pointent vers `http://localhost:3000` en production. | à corriger |
| BUG-03 | **Critique** | `runtimeConfig` lit `process.env` au build : l'image Docker n'embarque aucune valeur, et les secrets ne peuvent pas être injectés au démarrage. | à corriger |
| BUG-04 | Haute | Webhook Stripe : ne traite pas les billets d'événements ; n'envoie pas d'email. | à corriger |
| BUG-05 | Haute | `admin/newsletter/send` est un mock. | à corriger |
| BUG-06 | Haute | KPI « posts signalés » (admin) et « membres actifs du forum » (dashboard) lus dans les tables Postgres inutilisées → toujours 0. | à corriger |
| BUG-07 | Haute | Contenu des ressources affiché en HTML brut. | à corriger |
| BUG-08 | Moyenne | Rappels 48 h : ignorent les inscrits invités (jointure interne sur `users`), incluent les paiements en attente/échoués. | à corriger |
| BUG-09 | Moyenne | Demandes de mentorat : expiration 7 j calendaires au lieu de 5 j ouvrables, jamais appliquée. | à corriger |
| BUG-10 | Moyenne | Seul le mentor peut clôturer la relation, sans motif. | à corriger |
| BUG-11 | Moyenne | Suspension = `deleted_at` : impossible de distinguer un compte suspendu d'un compte effacé (RGPD). | à corriger |
| BUG-12 | Moyenne | `MONGODB_URI` absent → les routes forum/messagerie attendent 10 s puis renvoient 500. | à corriger |
| BUG-13 | Moyenne | `wsPeers` : une seule socket par utilisateur (le 2ᵉ onglet « vole » les notifications), non partagé entre instances. | à corriger |
| BUG-14 | Basse | `events.price_eur` commenté « centimes » mais traité en euros. | à corriger |
| BUG-15 | Basse | `Dockerfile` : Node 20 (CI en 22), root, pas de healthcheck ; `/api/health` référencé par le runbook mais absent. | à corriger |

## 5. Dette technique

| Sév. | Constat | Statut |
|---|---|---|
| Haute | Aucun test automatisé ; CI sans tests. | à corriger |
| Moyenne | Code mort : `utils/mail.ts`, `templates/email.ts`, `utils/jwt.ts`, `plugins/socket.io.ts`, `scripts/fix-urls.ts` ; fichiers racine `test_compiler.ts`, `test_email.cjs`, `test_vue_email.ts`, `generate_emails.{js,cjs}`, `audit.json`, scripts de board `*.sh`. | à corriger |
| Moyenne | Dépendances inutilisées : `@auth/core`, `@auth/drizzle-adapter`, `h3-zod`, `mitt`, `socket.io`, `socket.io-client`, `engine.io`, `jsonwebtoken`, `@aws-sdk/s3-request-presigner`, `@vue-email/*` (après refonte). | à corriger |
| Moyenne | Format d'erreur et de réponse hétérogène (`message` vs `statusMessage`, `{ data }` vs tableau nu vs `{ success }`). | à harmoniser (erreurs) |
| Moyenne | Client Stripe instancié dans 4 fichiers avec des clés de repli ; vérification Kkiapay dupliquée. | à corriger |
| Basse | Nombreux `as any` sur les modèles Mongoose ; `console.*` dispersés au lieu d'un logger. | à améliorer |
| Basse | Documentation : ADR-0004 (JWT) ne reflète pas l'implémentation (sessions Redis) ; README (Node 20, identifiants par défaut). | à corriger |
| Basse | i18n partielle ; SEO incomplet ; pas de skeletons. | phase UI |

## 6. Écarts d'architecture assumés (décisions)

| Sujet | Décision dans cette PR | Pourquoi |
|---|---|---|
| **MongoDB** pour forum et messagerie (le cahier l'écarte) | **Conservé**, durci (validation, timeouts, échappement). Migration vers PostgreSQL **non faite** : décision d'architecture à valider par le porteur du projet. | Fonctionnel, risque de migration de données ; les tables Postgres `forum_*` restent disponibles. |
| **Sessions Redis** au lieu de JWT access/refresh | Conservées et formalisées (ADR-0006) ; « Rester connecté » = session 30 j, sinon courte. | Révocation immédiate (suspension, reset), plus simple et plus sûr que des JWT ; compatible multi-instances. |
| Préfixe `/api/v1`, format `{ error, code }` | Hors périmètre (cf. §7). | Renommer 75 routes casserait tous les appels front sans bénéfice immédiat. |
| Files d'attente d'emails | Envoi par lots via l'API batch Resend (100/appel), sans nouvelle infrastructure. | Le cahier ne prévoit pas de broker ; Redis suffit pour les verrous. |

## 7. Hors périmètre de cette PR (à planifier)

- Préfixe `/api/v1` et format d'erreur `{ error, code }` du §7.1.
- Notifications in-app (cloche, badge, résumé hebdo) — table `notifications` prête.
- OAuth Google (Must Have V1) : nécessite la création d'un client OAuth Google par le porteur du projet.
- Migration du forum/messagerie vers PostgreSQL (décision §6).
- Réplication PostgreSQL primary/replica, Uptime Kuma, Sentry (infrastructure).
- Espace femmes, anglais complet (V2).
- Statistique « ressources les plus consultées » (nécessite un compteur de vues).
- Recadrage d'avatar côté client.

## 8. Plan de correction

Le détail, l'avancement et les vérifications de chaque phase sont suivis dans [`PRODUCTION_READINESS.md`](./PRODUCTION_READINESS.md).
