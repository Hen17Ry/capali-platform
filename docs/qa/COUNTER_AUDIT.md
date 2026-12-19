# Contre-audit de la branche `chore/production-readiness` — décembre 2026

Contrôle indépendant du travail de la PR #89 (audit `docs/AUDIT.md`, corrections SEC-01 à SEC-26), mené comme si
un autre ingénieur l'avait livré : chaque correction a été retestée sur la pile locale, jamais acceptée parce qu'un
document ou un commit l'affirmait.

**Résultat principal.** Une correction annoncée était inefficace et laissait le back-office **entièrement ouvert, en
lecture et en écriture, sans compte** (CA-01, critique). Elle est corrigée, avec une seconde barrière dans chaque route.
Au total : 26 failles revérifiées (20 confirmées, 3 partielles, 1 inefficace, 2 risques résiduels),
11 nouveaux constats corrigés, 1 constat ouvert (P1, Kkiapay), et des décisions à prendre (voir
[RELEASE_BLOCKERS.md](RELEASE_BLOCKERS.md)).

## 1. Méthode et environnement

| Élément | Valeur |
|---|---|
| Branche, base | `chore/production-readiness` ; base commune avec `develop` : `6f826ea` (aucun conflit, `git merge-tree`) |
| Pile de test | `docker-compose.test.yml` : PostgreSQL 16, Redis 7, MongoDB 7, SeaweedFS (S3) ; ports 25432, 26379, 27117, 29000 |
| Serveur testé | build de production `.output` (et non `nuxt dev`), `NODE_ENV=test` ; vérifications CSP et en-têtes avec `NODE_ENV=production` |
| Paiements | faux service local (`tests/api/payment-mock.ts`) pour Stripe et Kkiapay ; **aucune transaction réelle** |
| Périmètre des essais | uniquement la pile locale ; aucun service externe sondé |
| Outils | Vitest 5, Gitleaks 8.30.1, OSV-Scanner (image officielle), Trivy 0.76.2, npm audit |

Pour chaque constat : preuve reproductible (test qui échoue avant la correction), cause racine, correction, test de
non-régression, commit dédié. Les mentions **vérifié**, **lu dans le code** et **non vérifié** distinguent ce qui a
été exécuté de ce qui a seulement été lu.

## 2. Préparation

- **Six fichiers modifiés localement** (`useScrollReveal.ts`, `mentorTopics.ts`, `migrate.ts`, `seed-admin.ts`,
  `seed-demo.ts`, `displayLabels.test.ts`) : chaque fichier est identique octet pour octet à Prettier appliqué à la
  version du commit précédent, et la sortie minifiée par esbuild est identique (empreintes md5). Formatage seul,
  commit `6658f91`. **Vérifié.**
- **Secrets dans l'historique** : Gitleaks sur les 93 commits (`git log --all`) et sur le dossier de travail.
  5 détections dans l'historique, toutes des faux positifs (jeton de test, chaîne `sk_test_placeholder`).
  Dans le dossier : le `.env` local (ignoré par git, jamais commité, exclu de l'image) contient une clé Stripe de
  test ; c'est attendu. Aucune clé `sk_live`, `pk_live`, `re_`, `whsec_`, `AKIA` ni clé privée. **Vérifié.**
  En revanche, le mot de passe administrateur initial **initial de l'ancien script (volontairement non recopié) figure dans l'historique public**
  (commits `3199be8` à `c4c7ecc`) : voir P0-OPS dans RELEASE_BLOCKERS.
- **Différences `develop` → branche** : 72 commits au moment de l'analyse (dont 17 de cette mission), 342 fichiers. Les 3 commits de `develop` absents de la branche sont
  des fusions sans contenu propre (PR #80 à #82, déjà dans la base commune). Fusion sans conflit. **Vérifié.**

## 3. Contre-audit des 26 failles

Statuts : **Confirmée** (corrigée, vérifiée par essai) · **Partielle** (une partie du problème subsistait) ·
**Inefficace** (la faille restait exploitable) · **Risque résiduel** (corrigée dans le code, risque hors code).

| Faille | Statut | Vérification (positive et négative) | Tests |
|---|---|---|---|
| SEC-01 Uploads | Confirmée | Visiteur refusé ; SVG même annoncé PNG → 415 ; HTML déguisé → 415 ; dossiers `../avatars`, `avatars/../covers`, `constructor`, vide → 400 ; documents réservés aux admins → 403 ; > 5 Mo refusé avant lecture ; fichiers servis avec `nosniff`, CSP `sandbox`, `attachment` hors images. Résiduel P3 : comptes non confirmés autorisés (avatars, messagerie), fichiers orphelins jamais nettoyés | `uploads`, `sec-items` SEC-01, `unit/upload` |
| SEC-02 Accès admin | **Inefficace → corrigée** | Le contournement en développement était bien retiré, mais `/api/%61dmin/…` et `/%61pi/admin/…` donnaient l'accès sans compte (CA-01). Corrigé par `68ba8ff` | `counter-audit` CA-01, `unit/admin-routes`, `unit/security` |
| SEC-03 WebSocket | Confirmée | Connexion sans session (même avec `?userId=`) refusée ; connexion depuis une autre origine refusée (cross-site WebSocket hijacking) ; session valide acceptée. Partie révocation : CA-03 | `sec-items` SEC-03, `counter-audit` CA-03 |
| SEC-04 Billets payés | Confirmée | Session Stripe d'un don refusée pour un billet ; montant Kkiapay inférieur refusé ; transaction déjà utilisée pour un don → 409 ; prix fixé par le serveur. Anomalie fonctionnelle trouvée sur le prix : CA-10. Risque ouvert : CA-11 | `payments`, `sec-items` SEC-04, `counter-audit` CA-10 |
| SEC-05 Dons Kkiapay | Confirmée | Transaction réutilisée → 409 ; transaction inconnue de Kkiapay : le don reste `pending` (un tiers ne peut plus le faire échouer) ; plus de simulation en développement | `payments`, `sec-items` SEC-05 |
| SEC-06 Webhook Stripe | Confirmée | Signature invalide refusée ; sans secret : 503 (lu dans le code) ; la production refuse de démarrer sans `whsec_…` et refuse les valeurs `*_placeholder` | `payments`, `unit/config` |
| SEC-07 Mot de passe oublié | **Partielle → corrigée** | Lien construit avec `NUXT_PUBLIC_APP_URL` (pas l'en-tête Host), jeton stocké haché, usage unique, 1 h, email normalisé, bcrypt 12, sessions fermées. Mais les **WebSocket restaient ouverts** après la réinitialisation (CA-03) et l'index des sessions pouvait avoir expiré (CA-04) | `auth`, `counter-audit` CA-03, CA-04 |
| SEC-08 Emails groupés | Confirmée | Un email par destinataire, lots de 100 maximum, échecs comptés ; destinataires : adresse confirmée, notifications acceptées, comptes ni supprimés ni suspendus | `unit/email` ; requête lue dans `alerts.ts` |
| SEC-09 Secrets par défaut | Risque résiduel | Compose de production : chaque secret est obligatoire (`:?`), seul Caddy publie des ports ; compose de développement : valeurs par défaut locales, ports liés à `127.0.0.1` ; démarrage refusé en production avec une valeur publique connue. **Le mot de passe initial de l'ancien script (volontairement non recopié) reste dans l'historique public** : tout environnement initialisé avant `c4c7ecc` doit le changer | `unit/config` ; Gitleaks |
| SEC-10 Hash et jetons exposés | Confirmée | Profil, connexion, fiche admin et export sans `passwordHash` ni jeton | `admin`, `auth`, `account`, `sec-items` SEC-10 |
| SEC-11 Image de message | Confirmée | `javascript:`, URL externe, `//hôte`, `../`, autre dossier → 400 | `mentorship`, `sec-items` SEC-11 |
| SEC-12 Forum | Confirmée | Recherche neutralisée, identifiants validés, signalements privés, contenu signalé masqué, longueurs maximales. Constat voisin : CA-05 | `forum`, `counter-audit` CA-05 |
| SEC-13 Demandes de mentorat | Confirmée | Mentor non validé ou en pause refusé ; demande à soi-même → 400 ; membre non mentor refusé ; message ≥ 100 caractères ; capacité respectée en concurrence. Constat voisin : CA-09 | `mentorship`, `sec-items` SEC-13, `counter-audit` CA-09 |
| SEC-14 Révocation des sessions | **Partielle → corrigée** | Suspension et retrait des droits fermaient les sessions HTTP, mais pas les WebSocket ; la suspension depuis la modération du forum contournait la fonction commune ; l'index des sessions expirait au bout de 30 jours (CA-03, CA-04) | `admin`, `counter-audit` CA-03, CA-04 |
| SEC-15 X-Forwarded-For | Confirmée | En-tête ignoré sans proxy de confiance ; derrière Caddy (`NUXT_TRUST_PROXY_HOPS=1`), seule l'adresse ajoutée par Caddy compte. Limite P2 : pas de limite par compte, une adresse IPv6 par client | `unit/auth-helpers`, `auth` |
| SEC-16 CSRF et en-têtes | **Partielle → corrigée** | Double cookie + Origin vérifiés ; mais `/%61pi/…` échappait au contrôle CSRF (CA-01). En production : CSP avec nonce **différent à chaque réponse** (y compris sur les pages en cache `swr`), `frame-ancestors 'none'`, HSTS, nosniff, X-Frame-Options, Referrer-Policy, Permissions-Policy | `auth`, `sec-items` SEC-16, `counter-audit` CA-01 ; CSP vérifiée sur le build `NODE_ENV=production` |
| SEC-17 SSRF | Confirmée | `127.0.0.1`, `localhost`, `169.254.169.254`, `[::1]`, `postgres:5432`, `file://` refusés ; résolution DNS vers une adresse interne refusée ; ports autres que 80/443 refusés | `unit/safeFetch`, `sec-items` SEC-17 |
| SEC-18 HTML injecté | Confirmée | Ressources assainies à l'écriture et à l'affichage (DOMPurify) ; description d'événement affichée en texte (plus de `v-html`) | `admin`, `unit/sanitize` |
| SEC-19 Validation des entrées | Confirmée | 29 routes d'écriture × 6 corps invalides (tableau, texte, nombre, `null`, objets `$gt`, types faux) : aucune réponse 500 | `sec-items` SEC-19 |
| SEC-20 Limites de débit | Confirmée | Newsletter, inscription, connexion, dons, paiements, forum, mentorat, envois, export : limites présentes ; newsletter vérifiée (6ᵉ envoi → 429) | `auth`, `sec-items` SEC-20 |
| SEC-21 Rappels en double | Confirmée | Verrou Redis par tâche et marqueur `NX` par événement. Limite P3 : le marqueur est posé avant l'envoi (pas de nouvel essai si l'envoi échoue) | lu dans `cron.ts`, `redis.ts` |
| SEC-22 Dépendances | Risque résiduel | Nouveaux avis publiés depuis l'audit : voir [DEPENDENCY_AUDIT.md](DEPENDENCY_AUDIT.md). Image de production : 1 critique et 34 hautes, toutes dans le npm embarqué → retiré (`d32d969`) | Trivy, OSV, npm audit |
| SEC-23 Échappement des emails | Confirmée | Valeurs interpolées échappées, liens dangereux neutralisés | `unit/email` |
| SEC-24 Don idempotent | Confirmée | Deuxième validation sans nouvel email | `payments` |
| SEC-25 Lecture des conversations | Confirmée | Accès en lecture seule annoncé dans la politique de confidentialité (« Modération ») | lu dans `politique-confidentialite.vue` |
| SEC-26 Clé de cache | Confirmée | Cache supprimé de `mentors/recommended` | lu dans le code, `regression` |

## 4. Nouveaux constats

Gravité : impact × facilité d'exploitation. Tous sont prouvés par un test qui échouait avant la correction.

### CA-01 · Back-office ouvert sans compte via un chemin encodé — Critique, corrigé

- **Preuve** : `GET /api/%61dmin/stats` → 200 sans session. Membres, dons, abonnés, conversations, mentors lus sans
  compte ; `PATCH /api/%61dmin/events/<id>` a modifié un titre et `PATCH /api/%61dmin/mentors/<id>` a validé un mentor
  (base de test). `POST /%61pi/auth/login` sans jeton CSRF → 401 au lieu de 403 (contrôle CSRF et taille du corps
  sautés).
- **Cause** : les middlewares comparaient `getRequestURL(event).pathname`, l'URL brute non décodée, alors que le
  routeur h3 sert le chemin décodé (`event.path`). `/api/%61dmin` ne commence pas par `/api/admin`, mais le routeur le
  sert comme tel. Les routes d'administration ne vérifiaient pas elles-mêmes les droits.
- **Correction** (`68ba8ff`) : `routedPathname(event)` (chemin du routeur) dans `admin.ts` et `00.security.ts`,
  comparaison insensible à la casse ; **chaque route d'administration vérifie les droits elle-même**
  (`defineAdminHandler`), et un test unitaire échoue si une nouvelle route l'oublie.
- **Variantes essayées** : `/api//admin`, `/API/admin`, `%2F`, `%2561`, `/./`, `../`, `;x`, barre finale, `\` : toutes
  refusées après correction (et avant pour la plupart).

### CA-02 · Export RGPD des données d'un tiers — Élevée, corrigé

- **Preuve** : créer un compte avec l'adresse d'une donatrice, sans la confirmer, puis `GET /api/user/export` :
  ses dons, ses inscriptions (nom, téléphone, profession) et son abonnement sont renvoyés. Supprimer ce compte
  désabonnait aussi la vraie titulaire de l'adresse.
- **Cause** : rattachement par adresse email sans preuve de possession.
- **Correction** (`7f6087a`) : ces données ne sont exportées, et l'abonnement supprimé, que si l'adresse est confirmée.

### CA-03 · WebSocket ouverts après révocation des sessions — Moyenne, corrigé

- **Preuve** : après une réinitialisation du mot de passe, une déconnexion ou une suspension depuis la modération, le
  WebSocket déjà ouvert restait connecté et continuait de recevoir les messages privés.
- **Cause** : `disconnectUser` n'était appelé qu'à la suspension depuis la fiche membre et à la suppression du compte.
- **Correction** (`2540d8a`) : `deleteSession` et `deleteAllUserSessions` ferment les WebSocket concernés sur toutes
  les instances (une session, ou toutes sauf la session courante) ; la modération suspend via `setUserSuspended`.

### CA-04 · Index des sessions expiré au bout de 30 jours — Moyenne, corrigé

- **Preuve** : index `user_sessions:<id>` ramené à 5 s (comme après 30 jours d'activité), puis réinitialisation du mot
  de passe : la session restée ouverte n'était pas fermée.
- **Cause** : durée de vie de l'index fixée à la connexion seulement, alors que la session glisse à chaque activité.
- **Correction** (`67ae1bf`) : `refreshSession` réinscrit la session dans l'index et prolonge l'index.

### CA-05 · Signalement par des comptes non confirmés — Moyenne, corrigé

- **Preuve** : un compte jetable non confirmé signale une discussion, qui est aussitôt masquée.
- **Correction** (`9a4ac36`) : signaler exige une adresse confirmée, comme publier.

### CA-06 · Images de messagerie conservées après suppression du compte — Basse (RGPD), corrigé

- **Preuve** : après suppression du compte, l'image envoyée restait servie par `/s3/messages/…`.
- **Correction** (`d788575`, complétée par `0059635`) : les images envoyées sont supprimées du stockage, sauf celles
  qu'un autre membre a reprises (sinon un correspondant pourrait faire effacer l'image de l'autre).

### CA-07 · Newsletter envoyée à des adresses non confirmées — Basse, corrigé

- **Correction** (`2c37dbb`) : l'audience « membres » exige une adresse confirmée.

### CA-08 · Paiements fictifs acceptés en production — Moyenne, corrigé

- **Preuve** (test unitaire) : une configuration de production avec `sk_test_…` ou `NUXT_PUBLIC_KKIAPAY_SANDBOX=true`
  démarrait ; une carte de test ou une transaction du bac à sable aurait validé un vrai billet.
- **Correction** (`de8d332`) : démarrage refusé, sauf déclaration explicite `NUXT_ALLOW_TEST_PAYMENTS=true`
  (préproduction, journalisée en avertissement). Documenté dans `DEPLOYMENT.md` et `.env.example`.

### CA-09 · Mentor dont la validation a été retirée — Moyenne, corrigé

- **Preuve** : l'équipe retire la validation d'un mentor ; il accepte quand même une demande en attente. Sans profil,
  aucune limite de capacité ne s'appliquait.
- **Correction** (`0e6204b`) : accepter exige un profil validé ; refuser reste possible.

### CA-10 · Billet payé mais refusé si le prix change pendant le paiement — Moyenne (fonctionnelle), corrigé

- **Preuve** : inscription à 15 €, l'équipe passe le prix à 20 €, la personne paie 15 € : paiement encaissé, billet
  refusé (Stripe et Kkiapay).
- **Cause** : comparaison avec le prix courant de l'événement.
- **Correction** (`28a63c5`) : le prix est enregistré sur l'inscription (`event_attendees.amount_due_eur`, migration
  `0019` générée par drizzle-kit) et sert à la vérification ; les anciennes inscriptions gardent le prix courant.

### CA-11 · Paiement Mobile Money sans rapprochement côté serveur — P1, corrigé en mission 3 (`eef6f78`)

- **Constat** (lu dans le code, non exploité) : la validation Kkiapay dépend du navigateur, qui appelle
  `/verify-kkiapay` après le widget. Si la page est fermée ou le réseau coupé après le paiement, la transaction est
  encaissée et l'inscription ou le don reste `pending` ; aucun webhook ni tâche ne rattrape ce cas. Le serveur ne
  vérifie pas non plus que la transaction porte l'identifiant de l'inscription (`data` du widget) : une transaction
  réussie d'un tiers, si son identifiant fuit, peut valider une autre inscription (une seule fois).
- **Recommandation** : webhook Kkiapay signé, ou tâche de rapprochement des inscriptions `pending` ; vérifier le
  champ `data` de la transaction. À défaut pour le lancement : procédure manuelle dans le runbook (comparer le tableau
  de bord Kkiapay et les inscriptions en attente). **Décision demandée.**
- **Suite (mission 3)** : webhook Kkiapay authentifié, référence unique par tentative transmise comme `partnerId`
  (remplace le champ `data`), vérification par le serveur, rapprochement planifié, journal financier ; voir
  [PAYMENT_RECONCILIATION.md](PAYMENT_RECONCILIATION.md).

### CA-12 · Vulnérabilités du npm embarqué dans l'image — Moyenne, corrigé

- **Preuve** : Trivy, 1 critique et 34 hautes dans `/usr/local/lib/node_modules/npm` (dont son propre `tar@7.5.22`).
- **Correction** (`d32d969`) : npm, npx, corepack et yarn retirés de l'image d'exécution (inutiles : `node …`),
  paquets Alpine mis à jour. Trivy : plus aucune vulnérabilité critique ou haute.

## 5. Anomalies de tests corrigées

- Test bcrypt (coût 12) intermittent : délai de 5 s dépassé sous la couverture ou sur une machine chargée.
  Délai explicite de 30 s (`5dafada`).
- 14 routes n'étaient appelées par aucun test d'API (annuaire des mentors, réponses du forum, conversations…).
  Toutes le sont désormais (`853b840`, `4dc1476`). Détail dans [TEST_COVERAGE.md](TEST_COVERAGE.md).

## 6. Régressions fonctionnelles (cahier des charges)

| Exigence | État | Preuve |
|---|---|---|
| Confirmation de l'email, accès limité avant confirmation | Conforme | `auth`, `forum`, `mentorship`, `counter-audit` CA-05 |
| « Rester connecté » 30 jours, lien de réinitialisation 1 h | Conforme | `auth` |
| Bio 280 caractères | Conforme | lu dans `profile.patch.ts` |
| Suppression avec double confirmation, anonymisation | Conforme | `account` |
| Mentor : validation, pause, capacité | Conforme | `mentorship`, `regression` |
| Message de demande ≥ 100 caractères, expiration 5 jours ouvrés, refus avec note, clôture avec motif | Conforme | `mentorship` |
| **Une seule demande active à la fois** | **Écart** : 2 mentors simultanés (règle reprise de l'existant, notée dans AUDIT §2.2) | `mentorship` « limite un mentoré à 2 mentors » — décision |
| Ressources : recherche, 20 par page | Conforme (recherche par sous-chaîne, pas plein texte) | lu dans `resources/index.get.ts` |
| Forum : signalement masque aussitôt | Conforme | `forum` |
| **Forum : épingler, fermer une discussion (admin)** | **Absent** | lu dans le code — fonctionnalité à planifier (pas de nouvelle fonctionnalité dans cette mission) |
| Rappel 48 h avant un événement | Conforme (verrou, marqueur) | lu dans `cron.ts` |
| bcrypt 12, 5 connexions/min/IP, CSRF double cookie, images 5 Mo, DOMPurify | Conforme | `unit/auth-helpers`, `auth`, `uploads`, `unit/sanitize` |
| **Cookie de session SameSite=Strict** | **Écart** : `Lax` (ADR-0006, sans justification écrite ; `Strict` déconnecterait les arrivées par lien externe) | décision |
| Journaux d'accès conservés 90 jours maximum | Partiel : rotation par taille (5 × 10 Mo par service), pas par âge | `docker-compose.prod.yml` |

Aucune fonctionnalité existante n'a été supprimée.

## 7. Qualité du code

Corrigé quand le problème était avéré (constats CA). Relevé sans correction (disproportionné ou décision produit) :

| Sujet | Constat | Priorité |
|---|---|---|
| Erreurs silencieuses | Les `catch` vides relus sont volontaires (jeton illisible → `null`, santé dégradée, expiration best effort) | — |
| N+1 | `messages/conversations` : 2 requêtes MongoDB par relation (quelques relations par membre) | P3 |
| Limites | Fil de messages plafonné à 500 messages ; compteur de vues du forum gonflable | P3 |
| Cohérence PostgreSQL / Mongo / Redis | Suppression de compte : anonymisation PostgreSQL et MongoDB, sessions Redis supprimées ; vérifié par `account` | — |
| Valeurs par défaut | Saines en production (démarrage refusé sinon) ; `x-powered-by: Nuxt` envoyé | P3 |
| Migrations | 0019 ajoute une colonne nullable, sans réécriture de table ni verrou long | — |
| Mots de passe | 8 caractères minimum, pas de contrôle des mots de passe compromis ; bcrypt tronque au-delà de 72 octets (maximum 128 caractères) | P3 |
| Énumération | L'inscription répond 409 pour une adresse déjà utilisée (limité à 5 / 10 min / IP) | P3 |
| Inscriptions invité | Une personne connaissant l'adresse d'une autre peut écraser son inscription en attente de paiement | P3 |
| Remboursements | Un remboursement fait dans Stripe ne met pas à jour le billet ou le don | P3 |

## 8. Validation finale (17 décembre 2026)

| Contrôle | Résultat |
|---|---|
| `npm run lint`, `npm run typecheck`, `npm run build` | OK |
| Tests unitaires | 201 / 201 |
| Tests d'API (build de production, services réels) | 136 / 136 |
| `npm audit`, OSV, Trivy | Voir [DEPENDENCY_AUDIT.md](DEPENDENCY_AUDIT.md) : aucune vulnérabilité critique ou haute dans l'image |
| Gitleaks (historique, commits de la mission, dossier) | Faux positifs uniquement ; mot de passe historique : P0-OPS |
| Image `docker build` | OK, sans npm |
| Pile de production locale (`docker-compose.prod.yml`, projet isolé, secrets aléatoires) | 9 services démarrés et sains ; migrations 0000 à 0019 appliquées ; santé `ok` via Caddy en HTTPS ; HTTP redirigé (308) ; `/api/%61dmin/stats` → 401 ; CSP, HSTS, X-Frame-Options présents ; clé Stripe de test refusée au démarrage ; `ops/seed-admin.mjs` fonctionne sans npm. Pile supprimée ensuite |
| Fusion avec `develop` | Sans conflit (`git merge-tree`) |

## 9. Ce qui n'a pas été vérifié

- Comportement réel de Stripe et Kkiapay (faux services locaux uniquement) ; format exact du champ `data` Kkiapay.
- Caddy en conditions réelles (certificat, en-têtes `X-Forwarded-For` derrière un éventuel CDN) : configuration lue.
- Restauration complète d'une sauvegarde (procédure relue dans `DEPLOYMENT.md`, non rejouée dans cette mission).
- État des environnements existants (`capali.org`) : aucun accès, aucun essai.

## 10. Suites données (mission 3, 18 décembre 2026)

La mission 3 a traité les points ouverts de ce contre-audit sans changer l'architecture. Statuts à jour :
[RELEASE_BLOCKERS.md](RELEASE_BLOCKERS.md).

| Point | Suite | Commit |
|---|---|---|
| Mot de passe administrateur publié (P0-OPS) | Retiré des documents ; refusé par tous les outils ; outil `admin-security` (audit, contrôle, rotation, révocation) ; aucun compte par défaut ni de démonstration en production. Anciens environnements : à vérifier par vous ([ADMIN_SECURITY.md](ADMIN_SECURITY.md)) | `11ee870`, `930636c` |
| CA-11 Kkiapay (P1-2), remboursements Stripe (P3-9) | Rapprochement côté serveur, webhook, suivi admin ; remboursements constatés, jamais émis | `eef6f78` |
| Journaux (P3-4, P3-5) | Secrets et jetons masqués, jetons des liens dans le fragment, Caddy 89 jours, `x-powered-by` retiré | `ef64ffc` |
| Force brute répartie (P2-7) | Limites par compte partagées entre instances, IPv6 /64 | `d977771` |
| Inscriptions invité (P3-8) | Reprise par lien à usage unique envoyé au titulaire | `d69cf7f` |
| `css-what` (P3-3), `semver` 6 | 8.1.0 et 6.3.2 ; `tar` 8 incompatible (décision) | `725694d` |
| Analyse HTML (trouvé en route) | Déni de service par page très imbriquée : refus au-delà de 512 niveaux | `f9056f0` |
| Actions GitHub (P3-13) | `checkout@v7`, `setup-node@v7` | `8f38ab7` |
| Fichiers (P3-10) | Règles d'envoi, avatars, outil de nettoyage prudent | `703b3ff` |
| Emails (P3-11) | File durable avec nouveaux essais et idempotence | `9a0f562` |
| `SameSite` (P2-10) | Écart documenté dans l'ADR-0006, protections testées | `d5b1653` |
| Images tierces | SeaweedFS 4.58, Alpine 3.25 | `7c600a8` |
| Mots de passe (P3-6) | 12 caractères, 72 octets, mots de passe compromis refusés | `930636c` |

### Validation finale de la mission 3

| Contrôle | Résultat |
|---|---|
| `npm run lint`, `npm run typecheck`, `npm run build` | OK (le typecheck des tests a révélé une erreur de type dans `session-cookies.test.ts`, corrigée `0a7c894`) |
| CI de la PR #89 | Un premier passage a révélé une course dans la file d'envoi (échéance à la microseconde côté PostgreSQL contre une réservation à la milliseconde côté application : envoi immédiat parfois reporté à la tâche suivante) ; corrigée `adf1891` avec un test unitaire qui échouait avant |
| Tests unitaires | 239 / 239 |
| Tests d'API (build de production, services réels, simulateurs de paiement et d'email) | 215 / 215, dont 27 de rapprochement des paiements |
| `npm audit` | 1 haute (`tar`, build seulement), 17 modérées, 1 basse ; aucune critique |
| Trivy, image `capali-app` | Aucune vulnérabilité ; 1 faux positif de secret (`sk_test_placeholder`, valeur refusée en production) |
| Gitleaks (125 commits, dossier) | Faux positifs uniquement ; mot de passe publié : aucun ajout dans la mission |
| Pile de production locale (projet isolé, secrets aléatoires, image `capali-app:mission3`) | 9 services sains ; 22 migrations (0000 à 0021) ; santé `ok` via Caddy ; HTTP → HTTPS (308) ; pas d'en-tête `Server` ni `x-powered-by` ; `/api/%61dmin/stats` → 401 ; webhook Kkiapay sans secret → 503 ; premier administrateur (mot de passe aléatoire), `admin-security audit` ; connexion, envoi d'un avatar ; `storage-gc scan` ; trois sauvegardes `--now` ; après arrêt et redémarrage : session, avatar et fichier conservés ; journaux Caddy sans `token`, `code` ni cookie ; tâche de rapprochement exécutée (tentative abandonnée expirée) |
