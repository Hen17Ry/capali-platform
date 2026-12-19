# Sécurité des comptes administrateurs

Mission 3, point 1. Le mot de passe initial que créait l'ancien script d'initialisation (`scripts/seed-admin.ts`,
compte `admin@capali.org`) a été commité dans ce dépôt **public** : il est considéré comme **définitivement
compromis**. Il n'est recopié dans aucun fichier, commit, journal ni rapport. L'historique Git n'a pas été réécrit :
le dépôt étant public, ce mot de passe a pu être copié, et réécrire l'historique ne le rendrait pas secret.

## 1. Ce qui a été vérifié dans le dépôt

| Contrôle | Résultat | Preuve |
|---|---|---|
| Plus aucun script ne crée d'administrateur avec un mot de passe fixe | ✅ `seed-admin` exige `ADMIN_EMAIL` ; sans `ADMIN_PASSWORD`, il tire 18 octets aléatoires et les affiche une fois | `server/scripts/seed-admin.ts` |
| `ADMIN_PASSWORD` fourni à la main : mêmes règles que pour les membres | ✅ 12 caractères, 72 octets au plus, ni le nom du site (ce qui écarte l'ancien mot de passe sans l'écrire), ni l'adresse ; contrôle fait **avant** tout accès à la base | `tests/api/admin-security.test.ts` |
| Migrations SQL : aucune insertion d'utilisateur | ✅ `grep -i "insert into" server/db/migrations/*.sql` : aucune ligne `users` | — |
| Fixtures et données de test | ✅ mots de passe de test propres aux tests (`motdepasse123`, hachés au coût 4), jamais chargés en production | `tests/api/db.ts` |
| Configuration (`.env.example`, `deploy/production.env.example`, Compose) | ✅ aucun identifiant administrateur ; les secrets de production sont obligatoires (`:?`) | — |
| Documentation | ✅ le mot de passe n'apparaît plus dans aucun fichier suivi (`git grep` vide) ; il ne reste que dans l'historique | — |
| Comptes de démonstration jamais créés en production | ✅ `seed-demo` refuse `NODE_ENV=production` **et** toute base non locale (sauf `DEMO_SEED_ALLOW_REMOTE=yes`) ; il n'est pas dans l'image Docker ; ses comptes ne sont pas administrateurs et ont un mot de passe aléatoire ; `admin-security audit` les compte | `tests/api/admin-security.test.ts` |
| Aucun administrateur par défaut ne peut être créé en production | ✅ la seule voie de création est `seed-admin` (adresse obligatoire, mot de passe aléatoire ou conforme) ou la promotion depuis le back-office par un administrateur connecté | — |
| Secrets dans le dépôt et l'historique | Voir [DEPENDENCY_AUDIT.md](DEPENDENCY_AUDIT.md) §5 (Gitleaks relancé) | — |

## 2. Environnements neufs et anciens environnements

| Environnement | Exposé ? | Action |
|---|---|---|
| **Neuf** : base créée avec le code actuel (`seed-admin` ≥ `c4c7ecc`) | Non : aucun compte n'a jamais eu ce mot de passe | Aucune, hormis les contrôles de lancement (§7) |
| **Ancien** : toute base initialisée avec l'ancien script (avant `c4c7ecc`), y compris une copie restaurée d'une telle base, un poste de développement ou une éventuelle instance sur `capali.org` | **À considérer comme compromis** tant que le contrôle du §3 n'a pas été fait | §3, puis §4 et §5 si un compte correspond |

**Je n'ai accès à aucun ancien environnement** : ce risque n'est déclaré résolu que pour le code et les environnements
neufs. Les vérifications du §3 restent à faire par vous sur chaque environnement existant.

## 3. Contrôler un ancien environnement (à faire par vous)

Sur le serveur, dans le dossier du déploiement :

```bash
# 1. Inventaire : administrateurs, sessions ouvertes, comptes de démonstration
docker compose exec app node ops/admin-security.mjs audit

# 2. Le mot de passe publié est-il encore utilisé ? La saisie est masquée et n'est ni affichée ni journalisée.
#    Tapez l'ancien mot de passe (celui de l'ancien script, visible dans l'historique Git) puis Entrée.
docker compose exec app node ops/admin-security.mjs check-password
#    Pour contrôler aussi les comptes non administrateurs (plus lent : ~0,25 s par compte) :
docker compose exec app node ops/admin-security.mjs check-password --all-users
```

Code de sortie `0` : aucun compte ne l'utilise. Code `3` : les comptes listés l'utilisent encore → §4 immédiatement.

N'utilisez pas `echo … |` ni de variable d'environnement pour transmettre le mot de passe : il resterait dans
l'historique du shell ou dans la liste des processus.

Contrôles complémentaires sur un ancien environnement, même si aucun compte ne correspond :

- `audit` : tout administrateur inconnu, ou à l'adresse non confirmée, doit être expliqué ou rétrogradé
  (back-office `/admin/users`).
- Back-office : relire les dernières modifications sensibles (événements, ressources, contenus, mentors validés,
  rôles administrateur) faites pendant la période d'exposition.
- Journaux d'accès Caddy (90 jours) : connexions réussies à `/api/auth/login` suivies d'appels `/api/admin/…`
  depuis des adresses inhabituelles.

## 4. Rotation des mots de passe administrateurs

```bash
docker compose exec app node ops/admin-security.mjs rotate --email admin@exemple.org
docker compose exec app node ops/admin-security.mjs rotate --all-admins
```

Pour chaque compte : nouveau mot de passe aléatoire (affiché **une seule fois**), liens de réinitialisation en cours
annulés, toutes les sessions fermées, WebSocket ouverts coupés. Transmettez le mot de passe temporaire par un canal
sûr (en personne, gestionnaire de mots de passe partagé) ; l'administrateur le remplace ensuite par son propre mot
de passe via « Mot de passe oublié » (les nouvelles règles s'appliquent : 12 caractères, pas de mot de passe déjà
publié dans une fuite).

Sans accès au serveur mais avec un administrateur connecté : « Mot de passe oublié » change le mot de passe et ferme
toutes les sessions du compte ; la suspension depuis `/admin/users` coupe immédiatement les sessions d'un autre compte.

## 5. Révocation des sessions

```bash
docker compose exec app node ops/admin-security.mjs revoke-sessions --email admin@exemple.org
docker compose exec app node ops/admin-security.mjs revoke-sessions --all-admins
```

Les sessions sont dans Redis (`session:<id>`, index `user_sessions:<id>`) ; l'outil supprime aussi les sessions
ouvertes avant l'index par utilisateur (parcours complet des clés) et demande à l'application de fermer les
WebSocket. Effet immédiat, vérifié par test (`tests/api/admin-security.test.ts`).

Révocation de **toutes** les sessions de tous les comptes (compromission large) : changer `REDIS_PASSWORD` ne suffit
pas ; videz les clés de session :

```bash
docker compose exec redis sh -c 'redis-cli -a "$REDIS_PASSWORD" --no-auth-warning --scan --pattern "session:*" | xargs -r redis-cli -a "$REDIS_PASSWORD" --no-auth-warning del'
```

## 6. En cas de compromission d'un compte administrateur

1. `rotate --email <compte>` (mot de passe et sessions), ou suspension depuis le back-office si l'accès serveur manque.
2. `audit` : rétrograder tout administrateur inconnu.
3. Si le serveur lui-même est en cause : changer **tous** les secrets (`docs/runbook.md`, « Changer un secret »),
   `NUXT_APP_SECRET` compris (il signe les liens de désinscription).
4. Relire les actions récentes du back-office et les journaux d'accès (§3).
5. Si des données personnelles ont pu être consultées : notification à la CNIL sous 72 heures (RGPD art. 33) et,
   selon le risque, aux personnes concernées (art. 34).

## 7. Actions de sécurité avant le lancement

- [ ] Base de production **neuve** (pas de restauration d'une ancienne base), ou §3 fait et concluant.
- [ ] Premier administrateur créé avec `seed-admin` (mot de passe aléatoire conservé dans un gestionnaire).
- [ ] `admin-security audit` : administrateurs attendus uniquement, adresses confirmées, aucun compte de démonstration.
- [ ] `check-password` lancé avec l'ancien mot de passe : code 0.
- [ ] Chaque administrateur a remplacé le mot de passe temporaire par le sien.
- [ ] Emails configurés (étape 8 du déploiement) : sans eux, « Mot de passe oublié » ne fonctionne pas.
