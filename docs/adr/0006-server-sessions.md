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

## Alternatives considérées

| Alternative | Avantages | Inconvénients |
| ----------- | --------- | ------------- |
| **Sessions Redis** ✅ | Révocation immédiate, cookie minuscule, logique simple à relire | Une lecture Redis par requête authentifiée ; Redis devient indispensable |
| JWT accès + renouvellement (ADR-0004) | Vérification sans état partagé | Révocation différée, rotation des jetons délicate, secret de signature critique |
| Service d'authentification externe | Peu de code | Coût, dépendance, données des membres hors de l'association |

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
