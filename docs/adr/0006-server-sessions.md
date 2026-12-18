# ADR-0006 : Sessions serveur dans Redis pour l'authentification

**Date** : 2026-12-17
**Statut** : Accepté (remplace [ADR-0004](./0004-jwt-oauth-auth.md))

## Contexte

L'ADR-0004 prévoyait des JWT (accès 15 min, renouvellement 30 jours) et une connexion Google. Le code livré a pris
un autre chemin : des sessions serveur stockées dans Redis, et uniquement la connexion par email et mot de passe. Le
module JWT (`utils/jwt.ts`) n'était plus appelé et a été supprimé lors de la mise en production (voir `AUDIT.md`).
Cet ADR enregistre la décision effectivement en place, pour que la documentation corresponde au code.

Contraintes inchangées : cahier des charges §4.1 (« Rester connecté » 30 jours) et §8.1 (bcrypt, CSRF, cookies
sécurisés), plusieurs instances possibles, équipe bénévole.

## Décision

- **Session serveur** : identifiant aléatoire de 256 bits dans le cookie `capali_session` (HttpOnly, Secure en
  production, SameSite=Lax) ; les données de session sont dans Redis (`session:<id>`), indexées par utilisateur
  (`user_sessions:<userId>`) pour pouvoir toutes les révoquer.
- **Durée** : 24 h glissantes, ou 30 jours glissants avec « Rester connecté ».
- **Révocation immédiate** à la déconnexion, à la réinitialisation du mot de passe, à la suspension et à la
  suppression du compte.
- **Mots de passe** : bcrypt (`utils/password.ts`).
- **CSRF** : double cookie et contrôle de l'origine sur toutes les requêtes qui modifient des données
  (`server/middleware/00.security.ts`).
- **Connexion Google** (« Must Have V1 » du cahier des charges) : pas encore implémentée, faute de client OAuth créé
  par le porteur du projet (voir `AUDIT.md` §7 ; la table `oauth_accounts` existe). Elle s'ajoutera par-dessus ces
  sessions, sans les remplacer.

## Écart au cahier des charges : SameSite=Lax au lieu de Strict (P2-10)

**Décision provisoire** (mission 3, §11, 2026-12-18) : le cahier des charges demande `SameSite=Strict` ; le cookie de
session reste en `Lax`, sous réserve que les protections complémentaires ci-dessous soient en place et testées.
La décision peut être revue à tout moment (elle tient en une ligne : `server/utils/session.ts`).

**Pourquoi pas Strict.** Avec `Strict`, le navigateur n'envoie pas le cookie lors d'une navigation venue d'un autre
site : un membre qui ouvre un lien d'un email (rappel d'événement, réponse du forum, demande de mentorat), d'une
messagerie ou d'un réseau social arrive déconnecté, alors qu'il l'est encore dans l'onglet d'à côté. Un retour
depuis Stripe Checkout (`success_url`) arriverait lui aussi sans session. Et la future connexion Google
(redirection GET depuis `accounts.google.com` vers notre callback) a besoin que les cookies de la tentative
(`state`, session) accompagnent cette navigation : c'est le cas avec `Lax`, pas avec `Strict`.

**Ce que Lax laisse passer, et ce qui le couvre.** `Lax` joint le cookie aux seules navigations de premier niveau
en GET venues d'un autre site ; jamais aux POST/PUT/PATCH/DELETE intersites, aux iframes, aux images ni aux
requêtes `fetch`. Protections vérifiées (tests entre parenthèses) :

| Exigence | Mise en œuvre | Vérification |
| -------- | ------------- | ------------ |
| HttpOnly | cookie illisible par le JavaScript | `auth.test.ts` (« rester connecté ») |
| Secure | dès que l'URL publique est en https ; la production refuse de démarrer avec une URL publique http | `auth.test.ts`, `tests/unit/config.test.ts` |
| CSRF | double cookie (`capali_csrf` + en-tête `x-csrf-token`, comparaison à temps constant) et contrôle de `Origin` sur toute requête qui modifie des données | `session-cookies.test.ts`, `auth.test.ts`, `counter-audit.test.ts` |
| Aucune modification par GET | revue des routes GET (mission 3) : aucune n'écrit avec la seule session ; les liens d'email qui agissent (`verify-email`, désinscription) s'appuient sur un jeton signé ou à usage unique, pas sur le cookie | revue de code, `log-confidentiality.test.ts` |
| Origine du WebSocket | `/ws` refuse une origine étrangère même avec un cookie valide | `sec-items.test.ts` |
| Rotation de session | nouvel identifiant aléatoire à chaque connexion, l'ancien est supprimé ; un identifiant imposé par un tiers n'est jamais adopté | `session-cookies.test.ts` |
| Révocation | déconnexion, réinitialisation du mot de passe, suspension, suppression du compte, `ops/admin-security.mjs revoke-sessions` | `session-cookies.test.ts`, `admin-security.test.ts`, `account.test.ts` |
| Clickjacking | `X-Frame-Options: DENY` et `frame-ancestors 'none'` | `sec-items.test.ts` |

**Connexion Google (à venir).** Le callback OAuth sera une route GET : elle devra vérifier le paramètre `state`
(lié à un cookie à courte durée de vie, `SameSite=Lax`) et le PKCE, créer une **nouvelle** session (rotation) et ne
rien modifier d'autre sur la seule foi du cookie de session.

**Ce qui ferait revoir la décision.** Une route GET qui modifierait des données, un sous-domaine non maîtrisé du
domaine principal (`Lax` et `Strict` le considèrent tous deux « même site »), ou une exigence contractuelle ferme
du porteur du projet.

## Alternatives considérées

| Alternative | Avantages | Inconvénients |
| ----------- | --------- | ------------- |
| **Sessions Redis** ✅ | Révocation immédiate, cookie minuscule, logique simple à relire | Une lecture Redis par requête authentifiée ; Redis devient indispensable |
| JWT accès + renouvellement (ADR-0004) | Vérification sans état partagé | Révocation différée, rotation des jetons délicate, secret de signature critique |
| Service d'authentification externe | Peu de code | Coût, dépendance, données des membres hors de l'association |
| Cookie `SameSite=Strict` (cahier des charges) | Aucun cookie sur une navigation intersite | Arrivées par email ou réseau social déconnectées, retour de paiement sans session, connexion Google impossible sans cookie supplémentaire |

## Conséquences

### Positives
- Suspendre un membre ou réinitialiser un mot de passe coupe ses sessions sur-le-champ.
- Plusieurs instances de l'application peuvent tourner derrière le proxy : la session est dans Redis, pas en mémoire.
- Aucun secret de signature de jeton à faire tourner.

### Négatives
- Redis est sur le chemin de chaque requête authentifiée : s'il tombe, plus personne n'est connecté
  (la sonde `/api/health` le signale par un 503).

### Risques
- Perte des sessions si Redis perd ses données : Redis tourne avec persistance AOF (`--appendonly yes`) en
  production, et une perte se limite à devoir se reconnecter.
