# Connexion avec Google (OpenID Connect)

Cahier des charges §4.1 (Must Have V1) : « L'utilisateur s'inscrit via email + mot de passe ou via OAuth Google ».
Implémentation : mission 4, commit `8ee1be7`. Aucun identifiant n'est fourni par le dépôt : la fonction reste
**désactivée** tant que le client OAuth n'est pas configuré (bouton masqué, routes en 404).

## 1. Fonctionnement

| Étape | Route | Contrôles |
|---|---|---|
| Disponibilité | `GET /api/auth/providers` | `{ google: true }` seulement si `NUXT_GOOGLE_CLIENT_ID` et `NUXT_GOOGLE_CLIENT_SECRET` sont tous deux définis |
| Départ | `POST /api/auth/google/start` (`mode` : `login` ou `link`) | Jeton CSRF exigé ; `state` aléatoire à usage unique (Redis, 10 min) lié au navigateur par un cookie HttpOnly ; `nonce` ; PKCE S256 ; `prompt=select_account` ; portée `openid email profile` ; chemin de retour interne uniquement |
| Retour | `GET /api/auth/google/callback` | `state` consommé une fois et vérifié contre le cookie ; échange du code avec le `code_verifier` ; jeton d'identité vérifié avec `jose` : signature (clés JWKS de Google), émetteur, audience, expiration, `nonce`, `azp` ; adresse vérifiée par Google exigée |
| Identité | — | Identifiant stable : `sub` de Google (table `oauth_accounts`, index uniques fournisseur + compte et membre + fournisseur). **Jamais** l'adresse email : un compte existant à la même adresse n'est pas associé automatiquement |
| Première connexion | `GET /api/auth/google/pending`, `POST /api/auth/google/complete` | Formulaire court (statut obligatoire, CGU) avant toute création ; compte créé sans mot de passe, adresse déjà vérifiée |
| Association depuis le profil | `POST /api/auth/google/start` (`mode: link`, session obligatoire) | La session doit être la même au départ et au retour ; un compte Google déjà associé à un autre membre est refusé ; entrée d'audit, email de sécurité et notification |
| Dissociation | `POST /api/auth/google/unlink` | Refusée si le compte n'a pas de mot de passe (le membre perdrait l'accès) |

Aucun jeton d'accès ni de rafraîchissement Google n'est conservé. La session créée est la session serveur habituelle
(Redis, cookie HttpOnly, Secure, `SameSite=Lax`, ADR-0006) : le retour depuis `accounts.google.com` est une navigation
de premier niveau, que `Lax` autorise et que `Strict` aurait bloquée.

Cas d'erreur, tous ramenés sur une page claire (connexion ou profil) avec un message traduit : consentement refusé,
erreur du fournisseur, `state` inconnu / expiré / rejoué / venu d'un autre navigateur, jeton invalide, adresse non
vérifiée, compte suspendu ou supprimé, compte Google déjà associé ailleurs, session fermée pendant l'association.

## 2. Configurer Google Cloud (à faire par l'association)

1. [console.cloud.google.com](https://console.cloud.google.com/) → créer un projet (ex. « CAP ALI »).
2. **API et services → Écran de consentement OAuth** : type « Externe », nom de l'application, adresse d'assistance,
   logo facultatif, domaine autorisé (`capali.org`), liens vers `/politique-confidentialite` et
   `/conditions-utilisation`. Portées : `openid`, `email`, `profile` (aucune portée sensible : pas de vérification
   Google requise). Publier l'application (« En production ») une fois les tests faits.
3. **Identifiants → Créer des identifiants → ID client OAuth** : type « Application Web ».
   - Origines JavaScript autorisées : inutiles (le flux est entièrement côté serveur).
   - **URI de redirection autorisés** : `<NUXT_PUBLIC_APP_URL>/api/auth/google/callback`, une ligne par environnement :
     - production : `https://capali.org/api/auth/google/callback` (adapter au domaine réel) ;
     - préproduction : `https://<domaine de préproduction>/api/auth/google/callback` ;
     - développement : `http://localhost:3000/api/auth/google/callback`.
4. Reporter l'ID client et le code secret dans le `.env` du serveur :
   ```
   NUXT_GOOGLE_CLIENT_ID=<identifiant>.apps.googleusercontent.com
   NUXT_GOOGLE_CLIENT_SECRET=<secret>
   ```
   Puis `docker compose up -d`. Le secret ne doit jamais être commité ni envoyé par email.

En production, l'application refuse de démarrer avec un seul des deux identifiants, ou avec une adresse de
découverte modifiée (`NUXT_GOOGLE_DISCOVERY_URL` sert uniquement aux tests).

## 3. Vérifier après configuration

1. Page de connexion : le bouton « Continuer avec Google » apparaît (FR et EN).
2. Nouvelle adresse Google : formulaire de fin d'inscription, puis espace membre ; dans Administration → Utilisateurs,
   le compte apparaît vérifié.
3. Adresse déjà inscrite par mot de passe : Google ne connecte **pas** ce compte ; message invitant à se connecter
   puis à associer Google depuis le profil.
4. Profil → Comptes associés : associer puis dissocier (avec un mot de passe défini).
5. Refuser le consentement chez Google : retour sur la page de connexion avec un message.

## 4. Tests

- `tests/api/google-auth.test.ts` (22 tests, faux fournisseur OpenID local dans `tests/api/payment-mock.ts`) :
  URL d'autorisation complète, CSRF, inscription, adresse non vérifiée, pas d'association automatique, consentement
  refusé, erreur du fournisseur, comptes suspendu et supprimé, clé de signature inconnue, audience d'un autre client,
  émetteur inconnu, jeton expiré, `nonce` rejoué, PKCE, `state` à usage
  unique et lié au navigateur, redirection interne, association / double association / dissociation, compte déjà
  associé ailleurs, session fermée, dissociation sans mot de passe.
- `tests/unit/google-auth.test.ts` : chemins de retour, configuration.

Non testé ici (dépendance externe) : un parcours réel avec un compte Google, à faire en préproduction (§3).
