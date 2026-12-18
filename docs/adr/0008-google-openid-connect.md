# ADR-0008 : Connexion Google par OpenID Connect côté serveur

**Date** : 2026-12-18
**Statut** : Accepté

## Contexte

Le cahier des charges (§4.1, Must Have V1) prévoit l'inscription et la connexion « via email + mot de passe ou via
OAuth Google ». L'ADR-0004 (JWT + OAuth) a été remplacé par l'ADR-0006 (sessions serveur Redis) ; les paquets
`nuxt-auth-utils` et `@auth/*` étaient installés mais inutilisés. Il fallait ajouter Google sans affaiblir les
protections existantes (sessions révocables, CSRF, `SameSite=Lax`, journaux sans secret) ni créer de prise de
contrôle de compte par l'adresse email.

## Décision

1. **Flux « code d'autorisation » OpenID Connect, entièrement côté serveur**, avec `state` (usage unique, stocké dans
   Redis 10 minutes, lié au navigateur par un cookie HttpOnly), `nonce` et PKCE S256. Le jeton d'identité est vérifié
   avec `jose` (clés JWKS de Google, émetteur, audience, expiration, `nonce`, `azp`). Aucun jeton Google conservé.
2. **Identité = `sub` de Google** (table `oauth_accounts`, migration 0022). L'adresse email ne sert jamais à rattacher
   un compte : un compte existant à la même adresse doit se connecter puis associer Google depuis son profil.
3. **Session = session serveur habituelle** (ADR-0006) : même cookie, même révocation. Le retour de Google est une
   navigation de premier niveau, compatible avec `SameSite=Lax`.
4. **Fonction désactivée sans identifiants** (`NUXT_GOOGLE_CLIENT_ID` et `NUXT_GOOGLE_CLIENT_SECRET`) ; en production,
   une configuration incomplète ou une adresse de découverte modifiée empêche le démarrage.
5. **Code maison plutôt qu'une bibliothèque d'authentification** : ~300 lignes (`server/utils/googleAuth.ts`) plus
   `jose` pour la vérification des signatures.

## Alternatives considérées

| Alternative | Avantages | Inconvénients |
| ----------- | --------- | ------------- |
| `nuxt-auth-utils` (`defineOAuthGoogleEventHandler`) | Déjà installé, peu de code | Sa propre session scellée en cookie, en double avec les sessions Redis ; pas de `nonce` ; rattachement par email à la charge de l'application |
| Auth.js (`@auth/core`) | Nombreux fournisseurs | Modèle de session et d'adaptateur différent ; dépendance lourde pour un seul fournisseur |
| Bibliothèque `openid-client` | Implémentation certifiée | Utile surtout pour plusieurs fournisseurs ; `jose` suffit pour la vérification |
| **OpenID Connect côté serveur + `jose` (retenu)** | Une seule session, contrôle complet (state lié au navigateur, pas d'association par email), testable contre un faux fournisseur | Code à maintenir (couvert par 18 tests d'API) |

## Conséquences

### Positives
- Exigence Must Have couverte sans nouveau mécanisme de session.
- Pas de prise de contrôle par une adresse email identique ; dissociation refusée si le membre perdait l'accès.
- Testé de bout en bout contre un faux fournisseur OpenID local (`tests/api/google-auth.test.ts`).

### Négatives
- Un vrai parcours Google n'est vérifiable qu'avec un client OAuth configuré (préproduction).
- Ajouter un autre fournisseur demanderait de généraliser `googleAuth.ts`.

Procédure de configuration : [docs/qa/GOOGLE_OAUTH.md](../qa/GOOGLE_OAUTH.md).
