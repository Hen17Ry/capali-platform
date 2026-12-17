# Points bloquants avant la mise en production

État au 17 décembre 2026, après le contre-audit. Priorités :
**P0** à résoudre avant toute mise en production · **P1** à résoudre avant l'ouverture au public, ou à couvrir par une
mesure acceptée · **P2** à traiter rapidement après le lancement, ou décision à prendre · **P3** à planifier.

Statuts : **Corrigé** (vérifié par test) · **Ouvert** · **Décision** (choix qui vous revient) · **Non vérifiable**
(hors de portée du dépôt).

## P0

| # | Sujet | Fichier | Cause | Impact | Statut | Recommandation |
|---|---|---|---|---|---|---|
| P0-1 | Back-office ouvert sans compte (CA-01) | `server/middleware/admin.ts`, `00.security.ts`, `server/api/admin/**` | Garde appliquée à l'URL brute, routeur sur le chemin décodé | Lecture des données personnelles et modification du site sans compte | **Corrigé** `68ba8ff` | Aucune ; un test empêche une nouvelle route admin sans contrôle |
| P0-OPS | Mot de passe administrateur publié | historique git (`3199be8` … `c4c7ecc`) | Mot de passe initial de l'ancien script (volontairement non recopié) du script d'initialisation commité dans un dépôt public | Prise de contrôle du back-office de tout environnement initialisé avec ce script avant `c4c7ecc` (y compris une éventuelle instance sur `capali.org`) | **Non vérifiable** depuis le dépôt | Avant la mise en production : vérifier chaque environnement existant ; s'il a servi, changer le mot de passe de tous les administrateurs et fermer leurs sessions. Une base neuve initialisée avec `npm run db:seed` actuel n'est pas concernée |

## P1

| # | Sujet | Fichier | Cause | Impact | Statut | Recommandation |
|---|---|---|---|---|---|---|
| P1-1 | Données d'un tiers dans l'export RGPD (CA-02) | `server/utils/account.ts` | Rattachement par adresse non confirmée | Nom, téléphone, dons d'une autre personne | **Corrigé** `7f6087a` | — |
| P1-2 | Paiement Mobile Money sans rapprochement (CA-11) | `server/utils/payments.ts`, `app/pages/donate/success.vue`, `app/pages/events/[id].vue` | Validation déclenchée uniquement par le navigateur ; champ `data` de la transaction non vérifié | Personne débitée sans billet ni don confirmé si la page se ferme après le paiement ; réutilisation (unique) d'une transaction d'un tiers dont l'identifiant fuit | **Ouvert — décision** | Au choix : (a) webhook Kkiapay ou tâche de rapprochement des inscriptions `pending`, avec contrôle du champ `data` ; (b) lancer avec une procédure manuelle quotidienne (tableau de bord Kkiapay vs inscriptions en attente) documentée dans le runbook ; (c) lancer sans Mobile Money |
| P1-3 | Vulnérabilités critiques et hautes de l'image (CA-12) | `Dockerfile` | npm embarqué dans `node:22-alpine` | Surface d'attaque inutile dans le conteneur | **Corrigé** `d32d969` | Relancer Trivy à chaque montée de version de l'image de base |
| P1-4 | `main` en retard (96 alertes npm, dont 8 critiques) | `package-lock.json` de `main` | `develop` jamais fusionnée dans `main` | Si `main` est déployée : `mongodb`, `mongoose`, `vite`… vulnérables | **Non vérifiable** (déploiements inconnus) | Fusionner `develop` dans `main` après la PR #89 ; ne déployer que depuis cette branche ou ses descendantes |

## P2

| # | Sujet | Fichier | Cause | Impact | Statut | Recommandation |
|---|---|---|---|---|---|---|
| P2-1 | WebSocket après révocation (CA-03) | `server/utils/session.ts`, `realtime.ts` | Fermeture limitée à deux cas | Messages privés reçus après déconnexion ou suspension | **Corrigé** `2540d8a` | — |
| P2-2 | Index des sessions expiré (CA-04) | `server/utils/session.ts` | Durée de vie fixée à la connexion | Session non fermée par une réinitialisation | **Corrigé** `67ae1bf` | — |
| P2-3 | Signalement par comptes jetables (CA-05) | `server/api/forum/report.post.ts` | Adresse non confirmée acceptée | Masquage massif du forum | **Corrigé** `9a4ac36` | — |
| P2-4 | Paiements fictifs en production (CA-08) | `server/utils/config.ts` | Clé de test ou bac à sable acceptés | Billets et dons validés sans argent | **Corrigé** `de8d332` | En préproduction seulement : `NUXT_ALLOW_TEST_PAYMENTS=true` |
| P2-5 | Mentor non validé qui accepte (CA-09) | `server/api/mentorships/[id]/status.patch.ts` | Validation non revérifiée | Relation avec un mentor écarté par l'équipe | **Corrigé** `0e6204b` | — |
| P2-6 | Billet payé mais refusé (CA-10) | `server/utils/payments.ts`, migration `0019` | Prix courant au lieu du prix annoncé | Paiement encaissé sans billet | **Corrigé** `28a63c5` | Appliquer la migration 0019 au déploiement (service `migrate`) |
| P2-7 | Force brute répartie sur un compte | `server/api/auth/login.post.ts`, `server/utils/rateLimit.ts` | Limite par adresse IP seulement ; une adresse IPv6 compte pour un client | Essais de mots de passe illimités sur un compte depuis beaucoup d'adresses | **Ouvert** | Limite supplémentaire par compte (avec délai progressif plutôt que blocage), regroupement IPv6 par /64 |
| P2-8 | `tar` (haute, outillage de build) | `package-lock.json` | `@mapbox/node-pre-gyp` 2.0.3 exige `tar` 7 | Aucun en production (absent de l'image) | **Décision** | Accepter avec suivi (recommandé), ou forcer `tar` 8 par `overrides` et revalider le build |
| P2-9 | Écart au cahier des charges : une demande active à la fois | `server/utils/mentorship.ts` | Règle existante conservée : 2 mentors simultanés | Écart fonctionnel | **Décision** | Confirmer la règle produit (1 ou 2) |
| P2-10 | Écart au cahier des charges : cookie `SameSite=Strict` | `server/utils/session.ts`, ADR-0006 | `Lax` retenu par l'ADR-0006 (sans justification écrite) ; avec `Strict`, toute personne arrivant par un lien externe (email, réseau social) apparaîtrait déconnectée | Protection CSRF assurée par ailleurs (jeton + Origin) | **Décision** | Valider l'écart (recommandé) ou passer en `Strict` en acceptant une reconnexion après un lien externe |
| P2-11 | Forum : épingler et fermer une discussion | `server/api/forum/**`, `app/pages/admin` | Fonction du cahier des charges non développée | Modération limitée à la suppression | **Ouvert** | À planifier (nouvelle fonctionnalité, hors de cette mission) |

## P3

| # | Sujet | Fichier | Statut | Recommandation |
|---|---|---|---|---|
| P3-1 | Images de messagerie conservées après suppression (CA-06) | `server/utils/account.ts` | **Corrigé** `d788575`, `0059635` | — |
| P3-2 | Newsletter vers adresses non confirmées (CA-07) | `server/utils/newsletter.ts` | **Corrigé** `2c37dbb` | — |
| P3-3 | `css-what` modéré dans `.output` | `cheerio` | **Décision** | Accepter (sélecteurs constants) et suivre la sortie d'un `cheerio` compatible avec `css-what` 8.1 |
| P3-4 | Journaux : rotation par taille et non par âge (cahier des charges : 90 jours maximum) ; jetons de réinitialisation visibles dans les URL journalisées par Caddy | `docker-compose.prod.yml`, `deploy/Caddyfile` | **Ouvert** | Rotation quotidienne ou expédition vers un service avec rétention de 90 jours ; filtrer `token=` des journaux |
| P3-5 | En-tête `x-powered-by: Nuxt` | `nuxt.config.ts` | **Ouvert** | Le retirer (information inutile pour un attaquant) |
| P3-6 | Mots de passe : 8 caractères minimum, pas de contrôle des mots de passe compromis, troncature bcrypt à 72 octets | `server/utils/http.ts`, `password.ts` | **Ouvert** | Longueur 10–12, contrôle « Have I Been Pwned » par k-anonymat, maximum 72 octets |
| P3-7 | Inscription : 409 pour une adresse déjà utilisée | `server/api/auth/register.post.ts` | **Ouvert** (limité à 5 / 10 min / IP) | Réponse identique et email au titulaire, si l'énumération devient un enjeu |
| P3-8 | Inscription invité écrasable par qui connaît l'adresse | `server/api/events/[id]/register.post.ts` | **Ouvert** | Lier la reprise d'une inscription en attente à un jeton envoyé par email |
| P3-9 | Remboursement Stripe non répercuté | `server/api/webhooks/stripe.post.ts` | **Ouvert** | Traiter `charge.refunded` (billet et don remboursés) |
| P3-10 | Envois d'images par des comptes non confirmés, fichiers orphelins jamais supprimés | `server/utils/upload.ts`, `s3.ts` | **Ouvert** | Exiger une adresse confirmée pour la messagerie ; tâche de nettoyage des fichiers non référencés |
| P3-11 | Rappel 48 h sans nouvel essai si l'envoi échoue | `server/plugins/cron.ts` | **Ouvert** | Poser le marqueur après un envoi réussi |
| P3-12 | Conversations : 2 requêtes par relation ; fil plafonné à 500 messages ; compteur de vues gonflable | `server/api/messages/*`, `server/api/forum/threads/[id].get.ts` | **Ouvert** | Agrégation MongoDB, pagination, compteur par visiteur |
| P3-13 | Actions GitHub sur Node 20 (avertissement de dépréciation) | `.github/workflows/ci.yml` | **Ouvert** | Passer à `actions/checkout` et `actions/setup-node` compatibles Node 24 |
| P3-14 | Couverture du serveur pendant les tests d'API non mesurée | `vitest.api.config.ts` | **Ouvert** | `NODE_V8_COVERAGE` et cartes de sources |
