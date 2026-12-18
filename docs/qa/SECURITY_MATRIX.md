# Matrice de sécurité CAP ALI

État après la mission 4 (18 décembre 2026 ; mission 3 et contre-audit le 17). Chaque ligne indique où le contrôle est fait et quel test le prouve.
Les chemins de routes sont relatifs à `server/api/`.

## 1. Rôles réels

| Rôle | Définition dans le code |
|---|---|
| Visiteur | aucune session valide |
| Membre non confirmé | session valide, `emailVerifiedAt` vide |
| Membre confirmé | session valide, adresse confirmée (`requireUser(event, { verified: true })`) |
| Mentor | `users.status = 'mentor'` ; **visible et sollicitable** seulement si le profil est validé, non en pause, et le compte actif (`availableMentorConditions`) |
| Administrateur | `users.isAdmin = true`, relu en base à chaque requête |
| Compte suspendu ou supprimé | traité comme un visiteur : sessions et WebSocket fermés, connexion refusée |

Le compte est relu en base à chaque requête (`getAuthUser`) : suspension, suppression et retrait des droits
d'administration prennent effet immédiatement, WebSocket compris (CA-03).

## 2. Autorisations par domaine

Légende : ✅ autorisé · ❌ refusé · 👤 ses propres données seulement · ✉️ adresse confirmée exigée.

| Domaine (routes) | Visiteur | Non confirmé | Confirmé | Mentor | Admin | Preuve |
|---|---|---|---|---|---|---|
| Pages publiques : événements, ressources publiées, galeries, annuaire des mentors (`events`, `resources`, `galleries`, `mentors`) | ✅ | ✅ | ✅ | ✅ | ✅ | `regression`, `admin` (brouillons non publics) |
| Inscription, connexion, mot de passe oublié (`auth/*`) | ✅ limité | — | — | — | — | `auth` |
| Profil, tableau de bord, recommandations (`user/profile`, `user/dashboard-stats`, `mentors/recommended`) | ❌ | 👤 | 👤 | 👤 | 👤 | `regression`, `sec-items` SEC-10 |
| Export et suppression du compte (`user/export`, `user/delete-account`) | ❌ | 👤 (sans les données liées à l'adresse, CA-02) | 👤 | 👤 | 👤 (pas le dernier admin) | `account`, `counter-audit` CA-02 |
| Publier sur le forum (`forum/threads`, `forum/threads/[id]/posts`) | ❌ | ❌ ✉️ | ✅ | ✅ | ✅ | `forum` |
| Modifier, supprimer une discussion ou réponse | ❌ | 👤 | 👤 | 👤 | ✅ toutes | `forum`, `regression` |
| Signaler un contenu (`forum/report`) | ❌ | ❌ ✉️ (CA-05) | ✅ (pas son propre contenu) | ✅ | ✅ | `forum`, `counter-audit` CA-05 |
| Demander un mentor (`mentorships/request`) | ❌ | ❌ ✉️ | ✅ (mentor validé, disponible, pas soi-même ; une seule demande en attente ou mentorat accepté à la fois, PD-04) | ✅ | ✅ | `mentorship`, `sec-items` SEC-13 |
| Répondre à une demande (`mentorships/[id]/status`) | ❌ | ❌ | ❌ | 👤 accepter : profil validé (CA-09) ; refuser : toujours | ❌ sauf s'il est le mentor | `mentorship`, `counter-audit` CA-09 |
| Annuler sa demande (`mentorships/[id]/cancel`) | ❌ | 👤 | 👤 | 👤 | 👤 | `mentorship` |
| Messagerie (`messages/*`) | ❌ | 👤 participants d'une relation acceptée | 👤 | 👤 | lecture seule (modération, annoncée dans la politique de confidentialité) | `mentorship`, `regression` |
| WebSocket (`/ws`) | ❌ | 👤 | 👤 | 👤 | 👤 | `sec-items` SEC-03, `counter-audit` CA-03 |
| Envoyer une image : avatar (`upload/image?folder=avatars`) | ❌ | ❌ ✉️ (mission 4, PD-05) | ✅ (30 / 10 min, 60 / 24 h) | ✅ | ✅ tous dossiers | `uploads`, `storage`, `account-security`, `sec-items` SEC-01 |
| Envoyer une image en messagerie (`upload/image?folder=messages`) | ❌ | ❌ ✉️ | ✅ si relation de mentorat acceptée | ✅ idem | ✅ | `storage` |
| Avatar (`user/profile`) | ❌ | 👤 fichier qu'aucun autre compte n'utilise ; l'ancien est supprimé | 👤 | 👤 | 👤 | `storage` |
| Envoyer un document (`upload/file`) | ❌ | ❌ | ❌ | ❌ | ✅ | `sec-items` SEC-01 |
| Don, billet, vérification de paiement (`donate/*`, `events/[id]/register`, `events/[id]/verify`) | ✅ limité | ✅ | ✅ | ✅ | ✅ | `payments`, `payment-reconciliation`, `sec-items` SEC-04/05 |
| Modifier une inscription existante à un événement (`events/[id]/register`) | ❌ : réponse identique, information ou lien de reprise envoyé à l'adresse inscrite | ❌ idem | 👤 si compte lié ou même adresse confirmée | 👤 | 👤 | `event-registration` |
| Reprendre le paiement d'une inscription (`events/[id]/resume`) | lien à usage unique, 30 min, envoyé à l'adresse inscrite | | | | | `event-registration` |
| Webhook Stripe (`webhooks/stripe`) | signature Stripe obligatoire | | | | | `payments`, `payment-reconciliation` |
| Webhook Kkiapay (`webhooks/kkiapay`) | secret `x-kkiapay-secret` obligatoire ; transaction toujours revérifiée | | | | | `payment-reconciliation` |
| Newsletter : inscription, désinscription (`newsletter/subscribe`, `unsubscribe`) | ✅ limité / lien signé | | | | | `uploads` (newsletter), `sec-items` SEC-20 |
| Changer son mot de passe (`user/password`) | ❌ | 👤 mot de passe actuel exigé | 👤 | 👤 | 👤 | `account-security` |
| Notifications (`notifications/*`) | ❌ | 👤 | 👤 | 👤 | 👤 | `account-security` |
| Connexion Google (`auth/google/*`) | ✅ départ et retour (state, nonce, PKCE, cookie lié au navigateur) | association / dissociation : 👤 session identique au départ et au retour | 👤 | 👤 | 👤 | `google-auth` |
| Back-office (`admin/**`, 41 routes) | ❌ 401 | ❌ 403 | ❌ 403 | ❌ 403 | ✅ | `admin`, `counter-audit` CA-01, `unit/admin-routes` |

**Double barrière du back-office** : `server/middleware/admin.ts` (chemin décodé, insensible à la casse) **et**
`defineAdminHandler` dans chaque route. Un test unitaire échoue si une route de `server/api/admin` n'utilise pas
`defineAdminHandler`.

## 3. Contrôles transverses

| Contrôle | Mise en œuvre | Preuve |
|---|---|---|
| Sessions | Identifiant aléatoire 256 bits en cookie `HttpOnly`, `Secure` en https (imposé en production), `SameSite=Lax` (écart justifié : ADR-0006) ; nouvel identifiant à chaque connexion ; données dans Redis ; 24 h ou 30 jours glissants ; index par membre prolongé à chaque activité (CA-04) | `auth`, `session-cookies`, `counter-audit` CA-04 |
| Connexion | Limite par IP (IPv6 regroupée par /64), par compte et origine (5 échecs / 15 min), par compte toutes origines (10 échecs / h puis délai croissant jusqu'à 15 min, levé pour un appareil déjà connu) ; compteurs Redis partagés entre instances, expirants, sans adresse en clair ; message identique que le compte existe ou non | `auth-throttle`, `auth` |
| Mots de passe | 12 caractères au moins, phrases de passe acceptées, 72 octets au plus (troncature bcrypt), ni le nom du site ni l'adresse ; mots de passe compromis refusés (Have I Been Pwned, k-anonymat, rembourrage ; service indisponible : accepté et journalisé) ; comptes existants inchangés | `admin-security`, `unit/password-policy` |
| Comptes administrateurs | Aucun compte ni mot de passe par défaut ; ancien mot de passe publié écarté ; outil `ops/admin-security.mjs` (audit, contrôle, rotation, révocation) | `admin-security` ([ADMIN_SECURITY.md](ADMIN_SECURITY.md)) |
| Révocation | Déconnexion (cette session et ses WebSocket), mot de passe changé ou réinitialisé (toutes les autres), suspension, retrait des droits, suppression (toutes) | `auth`, `admin`, `counter-audit` CA-03 |
| CSRF | Cookie `capali_csrf` + en-tête `x-csrf-token` + contrôle de l'Origin sur toute écriture `/api`, chemin décodé (CA-01) ; exemptions : webhooks signés, désinscription en un clic | `auth`, `counter-audit` CA-01 |
| En-têtes | CSP à nonce par réponse (production), HSTS, `frame-ancestors 'none'`, X-Frame-Options, nosniff, Referrer-Policy, Permissions-Policy, COOP | `sec-items` SEC-16 ; vérification sur le build de production |
| Limites de débit | Par IP (adresse ajoutée par Caddy uniquement) et par clé métier (email, membre) | `auth`, `sec-items` SEC-20, `regression` |
| Entrées | Zod sur toutes les routes d'écriture ; aucune réponse 500 sur corps invalide | `sec-items` SEC-19 |
| Fichiers | Type réel (octets magiques), JPEG/PNG/WebP ≤ 5 Mo, dossiers autorisés, quota quotidien, servis avec CSP `sandbox` et `nosniff` ; fichiers orphelins : `ops/storage-gc.mjs` (simulation, corbeille réversible) | `uploads`, `storage`, `unit/upload` |
| SSRF | Récupération de page admin : http(s), ports 80/443, adresses publiques uniquement (après résolution DNS), redirections contrôlées, taille plafonnée ; page imbriquée sur plus de 512 niveaux refusée avant analyse (déni de service) | `unit/safeFetch`, `unit/page-metadata`, `sec-items` SEC-17 |
| HTML | DOMPurify à l'écriture et à l'affichage des ressources ; reste du contenu en texte | `unit/sanitize`, `admin` |
| Paiements | Montant et devise fixés et revérifiés par le serveur (prix de l'inscription, CA-10) ; référence interne unique par tentative (`partnerId` Kkiapay) ; transaction unique tous usages confondus ; webhooks authentifiés ; rien n'est confirmé sur la foi du navigateur ; rapprochement planifié ; remboursements Stripe constatés ; paiements de test interdits en production (CA-08) | `payments`, `payment-reconciliation`, `sec-items` SEC-04/05, `counter-audit` CA-08/CA-10 ([PAYMENT_RECONCILIATION.md](PAYMENT_RECONCILIATION.md)) |
| Journaux | Mots de passe, jetons, cookies, secrets et signatures masqués quelle que soit la clé ; adresses email masquées ; paramètres SQL retirés des erreurs ; jetons des liens dans le fragment `#` (absents des journaux d'accès) ; Caddy : `token`/`code` retirés des URL et du Referer, cookies masqués, rotation quotidienne, 89 jours ; pas de `x-powered-by` ni `Server` | `log-confidentiality`, `unit/logger` |
| Emails | Envois importants en file durable (idempotence, nouveaux essais, plafond, diagnostic) ; jamais de lien personnel dans la file | `email-outbox`, `unit/email-outbox` |
| Inscription | Réponse identique que l'adresse soit nouvelle ou déjà inscrite (PD-02) ; avis au titulaire au plus 1 fois par 15 min ; aucun mot de passe existant modifié ; pas de session ouverte à l'inscription | `auth` |
| Connexion Google | `state` à usage unique lié au navigateur, `nonce`, PKCE S256, jeton vérifié (signature JWKS, émetteur, audience, expiration, `azp`), adresse vérifiée exigée, identité = `sub` (jamais l'adresse) ; désactivée sans identifiants ; refus au démarrage d'une configuration incomplète | `google-auth`, `unit/google-auth` |
| Journal d'audit | Actions sensibles des admins et des comptes (décisions, suspensions, suppressions, rôle, mot de passe, Google) ; sans contenu privé ; 365 jours | `admin` |
| Notifications | Lien interne uniquement (`/…`, pas de `//`), paramètres sans donnée privée ; préférences respectées ; comptes suspendus ou supprimés exclus ; 180 jours | `account-security`, `forum`, `email-outbox` |
| Configuration | Démarrage refusé en production si secret manquant, valeur publique connue, URL non https, Redis sans mot de passe, services de test, paiements fictifs | `unit/config` |
| Secrets | Aucun secret dans le dépôt ni dans l'image (Gitleaks : 125 commits, faux positifs uniquement) ; mot de passe admin historique : vérification des anciens environnements à faire (P0-OPS, [ADMIN_SECURITY.md](ADMIN_SECURITY.md)) | Gitleaks, Trivy |

## 4. Correspondance OWASP

| Référentiel | Risques couverts | Points ouverts |
|---|---|---|
| OWASP Top 10 2021 — A01 Contrôle d'accès | Double barrière admin (CA-01), propriété des ressources, WebSocket | — |
| A02 Cryptographie | bcrypt 12, jetons hachés, HMAC signés, HSTS | — |
| A03 Injection | Drizzle paramétré, Zod, `$regex` neutralisé, DOMPurify, emails échappés | — |
| A04 Conception | Paiements revérifiés côté serveur, rapprochement automatique, webhook Kkiapay | Limite Kkiapay (pas de recherche de transaction) : [PAYMENT_RECONCILIATION.md](PAYMENT_RECONCILIATION.md) §8 |
| A05 Configuration | Validation de production, en-têtes, image sans npm, `x-powered-by` et `Server` retirés | — |
| A06 Composants vulnérables | npm audit, OSV, Trivy ; `css-what` 8.1 (override) | `tar` 7 (outillage de build, absent de l'image) : décision |
| A07 Authentification | Limites par IP et par compte, réponses identiques, mots de passe compromis refusés, sessions révoquées et renouvelées | Énumération par l'inscription (P3-7, décision) |
| A08 Intégrité | Webhook signé, transactions à usage unique | — |
| A09 Journalisation | Journaux JSON sans secret, événements de sécurité, journal financier, rétention de 89 jours (Caddy) | Journaux Docker de l'application : rotation par taille (sans données sensibles) |
| A10 SSRF | `safeFetch` | — |
| OWASP API Top 10 2023 — API1 BOLA, API3 BOPLA | Propriété vérifiée, champs publics choisis (pas d'email ni de capacité des mentors) | — |
| API2 Authentification, API4 Ressources | Sessions, limites de débit, tailles maximales | — |
| API5 Fonctions par rôle | Double barrière admin, rôle mentor revérifié (CA-09) | — |
| API6 Flux métier sensibles | Signalement réservé aux adresses confirmées (CA-05), dons et billets limités | — |
