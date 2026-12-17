# Matrice de sécurité CAP ALI

État après le contre-audit (décembre 2026). Chaque ligne indique où le contrôle est fait et quel test le prouve.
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
| Demander un mentor (`mentorships/request`) | ❌ | ❌ ✉️ | ✅ (mentor disponible, pas soi-même, 2 au plus) | ✅ | ✅ | `mentorship`, `sec-items` SEC-13 |
| Répondre à une demande (`mentorships/[id]/status`) | ❌ | ❌ | ❌ | 👤 accepter : profil validé (CA-09) ; refuser : toujours | ❌ sauf s'il est le mentor | `mentorship`, `counter-audit` CA-09 |
| Annuler sa demande (`mentorships/[id]/cancel`) | ❌ | 👤 | 👤 | 👤 | 👤 | `mentorship` |
| Messagerie (`messages/*`) | ❌ | 👤 participants d'une relation acceptée | 👤 | 👤 | lecture seule (modération, annoncée dans la politique de confidentialité) | `mentorship`, `regression` |
| WebSocket (`/ws`) | ❌ | 👤 | 👤 | 👤 | 👤 | `sec-items` SEC-03, `counter-audit` CA-03 |
| Envoyer une image (`upload/image`, dossiers `avatars`, `messages`) | ❌ | ✅ (30 / 10 min) | ✅ | ✅ | ✅ tous dossiers | `uploads`, `sec-items` SEC-01 |
| Envoyer un document (`upload/file`) | ❌ | ❌ | ❌ | ❌ | ✅ | `sec-items` SEC-01 |
| Don, billet, vérification de paiement (`donate/*`, `events/[id]/register`, `events/[id]/verify`) | ✅ limité | ✅ | ✅ | ✅ | ✅ | `payments`, `sec-items` SEC-04/05 |
| Webhook Stripe (`webhooks/stripe`) | signature Stripe obligatoire | | | | | `payments` |
| Newsletter : inscription, désinscription (`newsletter/subscribe`, `unsubscribe`) | ✅ limité / lien signé | | | | | `uploads` (newsletter), `sec-items` SEC-20 |
| Back-office (`admin/**`, 30 routes) | ❌ 401 | ❌ 403 | ❌ 403 | ❌ 403 | ✅ | `admin`, `counter-audit` CA-01, `unit/admin-routes` |

**Double barrière du back-office** : `server/middleware/admin.ts` (chemin décodé, insensible à la casse) **et**
`defineAdminHandler` dans chaque route. Un test unitaire échoue si une route de `server/api/admin` n'utilise pas
`defineAdminHandler`.

## 3. Contrôles transverses

| Contrôle | Mise en œuvre | Preuve |
|---|---|---|
| Sessions | Identifiant aléatoire 256 bits en cookie `HttpOnly`, `Secure` en https, `SameSite=Lax` ; données dans Redis ; 24 h ou 30 jours glissants ; index par membre prolongé à chaque activité (CA-04) | `auth`, `counter-audit` CA-04 |
| Révocation | Déconnexion (cette session et ses WebSocket), mot de passe changé ou réinitialisé (toutes les autres), suspension, retrait des droits, suppression (toutes) | `auth`, `admin`, `counter-audit` CA-03 |
| CSRF | Cookie `capali_csrf` + en-tête `x-csrf-token` + contrôle de l'Origin sur toute écriture `/api`, chemin décodé (CA-01) ; exemptions : webhooks signés, désinscription en un clic | `auth`, `counter-audit` CA-01 |
| En-têtes | CSP à nonce par réponse (production), HSTS, `frame-ancestors 'none'`, X-Frame-Options, nosniff, Referrer-Policy, Permissions-Policy, COOP | `sec-items` SEC-16 ; vérification sur le build de production |
| Limites de débit | Par IP (adresse ajoutée par Caddy uniquement) et par clé métier (email, membre) | `auth`, `sec-items` SEC-20, `regression` |
| Entrées | Zod sur toutes les routes d'écriture ; aucune réponse 500 sur corps invalide | `sec-items` SEC-19 |
| Fichiers | Type réel (octets magiques), JPEG/PNG/WebP ≤ 5 Mo, dossiers autorisés, servis avec CSP `sandbox` et `nosniff` | `uploads`, `unit/upload` |
| SSRF | Récupération de page admin : http(s), ports 80/443, adresses publiques uniquement (après résolution DNS), redirections contrôlées, taille plafonnée | `unit/safeFetch`, `sec-items` SEC-17 |
| HTML | DOMPurify à l'écriture et à l'affichage des ressources ; reste du contenu en texte | `unit/sanitize`, `admin` |
| Paiements | Montant et devise fixés et revérifiés par le serveur (prix de l'inscription, CA-10) ; session Stripe liée à l'inscription ; transaction unique tous usages confondus ; webhook signé ; paiements de test interdits en production (CA-08) | `payments`, `sec-items` SEC-04/05, `counter-audit` CA-08/CA-10 |
| Configuration | Démarrage refusé en production si secret manquant, valeur publique connue, URL non https, Redis sans mot de passe, services de test, paiements fictifs | `unit/config` |
| Secrets | Aucun secret dans le dépôt ni dans l'image ; mot de passe admin historique à changer (P0-OPS) | Gitleaks, Trivy |

## 4. Correspondance OWASP

| Référentiel | Risques couverts | Points ouverts |
|---|---|---|
| OWASP Top 10 2021 — A01 Contrôle d'accès | Double barrière admin (CA-01), propriété des ressources, WebSocket | — |
| A02 Cryptographie | bcrypt 12, jetons hachés, HMAC signés, HSTS | — |
| A03 Injection | Drizzle paramétré, Zod, `$regex` neutralisé, DOMPurify, emails échappés | — |
| A04 Conception | Paiements revérifiés côté serveur | CA-11 (rapprochement Kkiapay) |
| A05 Configuration | Validation de production, en-têtes, image sans npm | `x-powered-by` (P3) |
| A06 Composants vulnérables | npm audit, OSV, Trivy | `tar` (build seulement), `css-what` (modéré) : décisions |
| A07 Authentification | Limite par IP, réponses identiques, sessions révoquées | Pas de limite par compte, pas de contrôle des mots de passe compromis (P2/P3) |
| A08 Intégrité | Webhook signé, transactions à usage unique | — |
| A09 Journalisation | Journaux JSON, événements de sécurité | Rétention par taille, pas par âge (P3) |
| A10 SSRF | `safeFetch` | — |
| OWASP API Top 10 2023 — API1 BOLA, API3 BOPLA | Propriété vérifiée, champs publics choisis (pas d'email ni de capacité des mentors) | — |
| API2 Authentification, API4 Ressources | Sessions, limites de débit, tailles maximales | — |
| API5 Fonctions par rôle | Double barrière admin, rôle mentor revérifié (CA-09) | — |
| API6 Flux métier sensibles | Signalement réservé aux adresses confirmées (CA-05), dons et billets limités | — |
