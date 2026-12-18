# Points bloquants avant la mise en production

État au 18 décembre 2026, après la mission 3 (contre-audit le 17). Priorités :
**P0** à résoudre avant toute mise en production · **P1** à résoudre avant l'ouverture au public, ou à couvrir par une
mesure acceptée · **P2** à traiter rapidement après le lancement, ou décision à prendre · **P3** à planifier.

Statuts : **Corrigé** (vérifié par test) · **Ouvert** · **Décision** (choix qui vous revient) · **Non vérifiable**
(hors de portée du dépôt : environnements ou comptes auxquels nous n'avons pas accès).

## P0

| # | Sujet | Fichier | Cause | Impact | Statut | Recommandation |
|---|---|---|---|---|---|---|
| P0-1 | Back-office ouvert sans compte (CA-01) | `server/middleware/admin.ts`, `00.security.ts`, `server/api/admin/**` | Garde appliquée à l'URL brute, routeur sur le chemin décodé | Lecture des données personnelles et modification du site sans compte | **Corrigé** `68ba8ff` | Aucune ; un test empêche une nouvelle route admin sans contrôle |
| P0-OPS | Mot de passe administrateur publié | historique git (`3199be8` … `c4c7ecc`) ; `server/scripts/seed-admin.ts`, `admin-security.ts`, `server/utils/passwordPolicy.ts` | Mot de passe de l'ancien script d'initialisation commité dans un dépôt public (volontairement non recopié) | Prise de contrôle du back-office de tout environnement initialisé avec cet ancien script | **Corrigé dans le dépôt** `930636c`, `11ee870` : aucun compte ni mot de passe par défaut, aucun compte de démonstration en production, mot de passe publié refusé partout, outil d'audit, de contrôle, de rotation et de révocation des sessions. **Non vérifiable** pour les environnements existants | **Vous** : sur chaque environnement initialisé avant `c4c7ecc` (y compris une éventuelle instance sur `capali.org`), suivre [ADMIN_SECURITY.md](ADMIN_SECURITY.md) §3–§4. Une base neuve n'est pas concernée |

## P1

| # | Sujet | Fichier | Cause | Impact | Statut | Recommandation |
|---|---|---|---|---|---|---|
| P1-1 | Données d'un tiers dans l'export RGPD (CA-02) | `server/utils/account.ts` | Rattachement par adresse non confirmée | Nom, téléphone, dons d'une autre personne | **Corrigé** `7f6087a` | — |
| P1-2 | Paiement Mobile Money sans rapprochement (CA-11) | `server/utils/kkiapay.ts`, `paymentAttempts.ts`, `paymentReconciliation.ts`, `server/api/webhooks/kkiapay.post.ts`, migration `0020` | Validation déclenchée par le navigateur seulement | Personne débitée sans billet ni don confirmé | **Corrigé** `eef6f78` : webhook authentifié, référence unique par tentative (`partnerId`), vérification serveur, rapprochement toutes les 2 min, journal financier, suivi admin ; 15 scénarios testés | **Vous** : configurer le webhook dans le tableau de bord Kkiapay et `NUXT_KKIAPAY_WEBHOOK_SECRET` ; essai de bout en bout en bac à sable. Limite connue (Kkiapay sans recherche de transaction) : [PAYMENT_RECONCILIATION.md](PAYMENT_RECONCILIATION.md) §8 |
| P1-3 | Vulnérabilités critiques et hautes de l'image (CA-12) | `Dockerfile` | npm embarqué dans `node:22-alpine` | Surface d'attaque inutile | **Corrigé** `d32d969` ; image de la mission 3 : aucune vulnérabilité | Relancer Trivy à chaque montée de version de l'image de base |
| P1-4 | `main` en retard (96 alertes npm, dont 8 critiques) | `package-lock.json` de `main` | `develop` jamais fusionnée dans `main` | Si `main` est déployée : `mongodb`, `mongoose`, `vite`… vulnérables | **Non vérifiable** (déploiements inconnus) | Fusionner `develop` dans `main` après la PR #89 ; ne déployer que depuis cette branche ou ses descendantes |

## P2

| # | Sujet | Fichier | Statut | Recommandation |
|---|---|---|---|---|
| P2-1 | WebSocket après révocation (CA-03) | `server/utils/session.ts`, `realtime.ts` | **Corrigé** `2540d8a` | — |
| P2-2 | Index des sessions expiré (CA-04) | `server/utils/session.ts` | **Corrigé** `67ae1bf` | — |
| P2-3 | Signalement par comptes jetables (CA-05) | `server/api/forum/report.post.ts` | **Corrigé** `9a4ac36` | — |
| P2-4 | Paiements fictifs en production (CA-08) | `server/utils/config.ts` | **Corrigé** `de8d332` | En préproduction seulement : `NUXT_ALLOW_TEST_PAYMENTS=true` |
| P2-5 | Mentor non validé qui accepte (CA-09) | `server/api/mentorships/[id]/status.patch.ts` | **Corrigé** `0e6204b` | — |
| P2-6 | Billet payé mais refusé (CA-10) | `server/utils/payments.ts`, migration `0019` | **Corrigé** `28a63c5` | — |
| P2-7 | Force brute répartie sur un compte | `server/utils/loginThrottle.ts`, `rateLimit.ts`, `login.post.ts` | **Corrigé** `d977771` : compteurs Redis partagés par compte et origine, par compte (10 échecs / h puis délai croissant jusqu'à 15 min, sans bloquer un appareil déjà connu), IPv6 regroupée par /64, message identique que le compte existe ou non | — |
| P2-8 | `tar` 7 (haute, outillage de build) | `package-lock.json` | **Décision** : `tar` 8 essayé, incompatible avec `@mapbox/node-pre-gyp` 2.0.3 (installation des modules natifs cassée) ; absent de l'image et de `.output` | Valider le risque résiduel (recommandé) ; revoir à la sortie d'un `node-pre-gyp` compatible. [DEPENDENCY_AUDIT.md](DEPENDENCY_AUDIT.md) §4 |
| P2-9 | Écart au cahier des charges : une demande active à la fois | `server/utils/mentorship.ts` | **Décision** | Confirmer la règle produit (1 ou 2 mentors simultanés) |
| P2-10 | Écart au cahier des charges : cookie `SameSite=Strict` | `server/utils/session.ts`, ADR-0006 | **Décision** : `Lax` conservé provisoirement ; écart, protections et conditions de réexamen écrits dans l'ADR-0006 (`d5b1653`), protections testées (`session-cookies`) | Valider l'écart, ou passer en `Strict` (reconnexion après tout lien externe : emails, retour de Stripe, futur OAuth) |
| P2-11 | Forum : épingler et fermer une discussion | `server/api/forum/**` | **Ouvert** (hors mission, §12) | À planifier |
| P2-12 | Images tierces avec vulnérabilités hautes (amont) | `docker-compose.prod.yml` | **Ouvert, suivi** : SeaweedFS et Alpine mis à jour (`7c600a8`) ; restent Caddy (exposé, dernière image publiée), PostgreSQL (`gosu`), Redis 7, MongoDB 7 (outils) | `docker compose pull` à chaque mise à jour ; Redis 8 / MongoDB 8 : versions majeures à décider, non imposées. [DEPENDENCY_AUDIT.md](DEPENDENCY_AUDIT.md) §2 bis |

## P3

| # | Sujet | Fichier | Statut | Recommandation |
|---|---|---|---|---|
| P3-1 | Images de messagerie conservées après suppression (CA-06) | `server/utils/account.ts` | **Corrigé** `d788575`, `0059635` | — |
| P3-2 | Newsletter vers adresses non confirmées (CA-07) | `server/utils/newsletter.ts` | **Corrigé** `2c37dbb` | — |
| P3-3 | `css-what` modéré dans `.output` | `package.json` (`overrides`) | **Corrigé** `725694d` (8.1.0, comportement vérifié identique) ; page trop imbriquée refusée avant analyse `f9056f0` | — |
| P3-4 | Journaux : rétention de 90 jours ; jetons dans les URL journalisées | `deploy/Caddyfile`, `server/utils/logger.ts`, `docker-compose.prod.yml` | **Corrigé** `ef64ffc` pour Caddy (fichier quotidien, 89 jours, `token`/`code` retirés, cookies masqués) et pour l'application (aucun secret, jeton ni cookie ; emails masqués ; jetons des liens dans le fragment `#`). **Reste** : journaux Docker de l'application tournés par taille (5 × 10 Mo), sans date limite | Si la règle des 90 jours doit couvrir aussi ces journaux techniques : pilote `journald` avec rétention de 89 jours sur le serveur, ou expédition vers un service de journaux. **Décision** |
| P3-5 | En-tête `x-powered-by: Nuxt` | `nuxt.config.ts`, `deploy/Caddyfile` | **Corrigé** `ef64ffc` (`x-powered-by` et `Server` retirés, vérifié derrière Caddy) | — |
| P3-6 | Mots de passe | `server/utils/passwordPolicy.ts`, `pwnedPasswords.ts` | **Corrigé** `930636c` : 12 caractères minimum, 72 octets maximum, mots de passe compromis refusés (k-anonymat), à l'inscription, à la réinitialisation et pour les administrateurs ; comptes existants inchangés (aucune réinitialisation massive) | — |
| P3-7 | Inscription : 409 pour une adresse déjà utilisée (énumération) | `server/api/auth/register.post.ts` | **Décision** (limité à 5 / 10 min / IP ; « mot de passe oublié » répond déjà de façon identique) | (A) garder le 409 (recommandé pour le lancement, ergonomie) ; (B) réponse identique et email au titulaire, au prix de la connexion automatique après inscription |
| P3-8 | Inscription invité écrasable par qui connaît l'adresse | `server/api/events/[id]/register.post.ts`, `resume.post.ts`, `server/utils/eventRegistration.ts` | **Corrigé** `d69cf7f` : une inscription existante n'est modifiée que par son titulaire ; sinon réponse identique et lien de reprise à usage unique (30 min) envoyé à l'adresse inscrite | — |
| P3-9 | Remboursement Stripe non répercuté | `server/api/webhooks/stripe.post.ts`, `server/utils/payments.ts` | **Corrigé** `eef6f78` : remboursements total et partiel, échec de remboursement, doublons et désordre ; place libérée si remboursement total ; aucun remboursement émis par l'application | Ajouter les évènements de remboursement à l'endpoint Stripe ([DEPLOYMENT.md](../DEPLOYMENT.md) §9) |
| P3-10 | Envois d'images par des comptes non confirmés ; fichiers orphelins | `server/api/upload/image.post.ts`, `server/scripts/storage-gc.ts` | **Corrigé** `703b3ff` : messagerie réservée aux adresses confirmées en relation de mentorat, quota quotidien, avatar d'autrui refusé, ancien avatar supprimé ; outil de nettoyage prudent (simulation, corbeille réversible, aucune suppression pendant la mission) | Avatars toujours permis aux comptes non confirmés (quota) : **décision** à confirmer |
| P3-11 | Emails importants sans nouvel essai | `server/utils/emailOutbox.ts`, `server/plugins/cron.ts` | **Corrigé** `9a0f562`, `adf1891` : file durable, idempotence Resend, nouveaux essais, suivi admin | — |
| P3-12 | Conversations : 2 requêtes par relation ; fil plafonné à 500 messages ; compteur de vues gonflable | `server/api/messages/*`, `server/api/forum/threads/[id].get.ts` | **Ouvert** | Agrégation MongoDB, pagination, compteur par visiteur |
| P3-13 | Actions GitHub sur Node 20 | `.github/workflows/ci.yml` | **Corrigé** `8f38ab7` (`checkout@v7` sans identifiants conservés, `setup-node@v7`) | — |
| P3-14 | Couverture du serveur pendant les tests d'API non mesurée | `vitest.api.config.ts` | **Ouvert** | `NODE_V8_COVERAGE` et cartes de sources |

## Vérifications qui vous reviennent (aucun accès depuis le dépôt)

1. Anciens environnements : mot de passe administrateur publié ([ADMIN_SECURITY.md](ADMIN_SECURITY.md) §3–§4).
2. Kkiapay : webhook et secret dans le tableau de bord ; paiement de bout en bout en bac à sable, page fermée juste
   après le paiement.
3. Stripe : évènements de remboursement ajoutés à l'endpoint ; un remboursement en mode test.
4. Resend : domaine vérifié ; un email reçu depuis la préproduction.
5. Historique des modifications de la description de la PR #89 : supprimer la révision qui citait le mot de passe.
