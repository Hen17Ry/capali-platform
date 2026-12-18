# Runbook d'exploitation — CAP ALI

Que faire au quotidien et en cas d'incident, sur le serveur décrit par [DEPLOYMENT.md](./DEPLOYMENT.md)
(installation, mises à jour, sauvegardes et retour arrière y sont détaillés).

Toutes les commandes se lancent dans `/opt/capali`. `.env` définit `COMPOSE_FILE=docker-compose.prod.yml`, d'où
l'absence de `-f`.

---

## Architecture

| Service | Rôle | Exposé | Données |
|---|---|---|---|
| `caddy` | HTTPS (Let's Encrypt), redirection HTTP, compression | 80, 443 | volume `caddy_data` (certificats) |
| `app` | Nuxt/Nitro : pages, API, tâches planifiées | non (3000 interne) | aucune (système de fichiers en lecture seule) |
| `migrate` | Migrations et bucket avant chaque démarrage, puis s'arrête | non | — |
| `postgres` | Comptes, mentorat, ressources, événements, dons, journal d'audit | non | volume `postgres_data` |
| `mongodb` | Forum et messagerie | non | volume `mongo_data` |
| `redis` | Sessions, limites de débit, verrous des tâches | non | volume `redis_data` (AOF) |
| `s3` | Fichiers déposés (SeaweedFS, API S3) | non | volume `s3_data` |
| `backup-*` | Sauvegardes quotidiennes | non | dossier `./backups` |

Les bases sont sur un réseau Docker interne sans accès à Internet ; seules l'application et `migrate` sortent vers
Resend, Stripe et Kkiapay.

Tâches planifiées (dans l'application, protégées par un verrou Redis : une seule instance les exécute) :
rappels d'événements (chaque heure, à la minute 0) et expiration des demandes de mentorat sans réponse (à la
minute 15). `NUXT_DISABLE_CRON=true` les coupe sur une instance.

---

## Surveillance

| Quoi | Comment | Alerte si |
|---|---|---|
| Disponibilité | Service externe (UptimeRobot, Better Stack…) sur `https://<domaine>/api/health` toutes les minutes | réponse ≠ 200 ou > 5 s |
| Dégradation | Même sonde : `"status": "degraded"` | MongoDB indisponible (forum, messagerie) |
| Sauvegardes | `docker compose logs --since 26h backup-postgres backup-mongo backup-files` | pas de ligne « sauvegarde écrite » |
| Disque | `df -h` (alerte de l'hébergeur si possible) | > 80 % |
| Erreurs | `docker compose logs --since 1h app \| grep '"level":"error"'` | erreurs répétées |
| Paiements | Administration → Paiements (compteurs « en attente » et « à examiner ») | tentative « à examiner », ou en attente depuis plus d'une heure |
| Emails | Administration → Emails (en attente, en échec, plus ancien en attente) | échecs, ou file bloquée depuis plus de 15 min |

Les journaux de l'application sont en JSON sur la sortie standard, recueillis par journald (pilote Docker `journald`) et
conservés 89 jours au plus (`deploy/journald-capali.conf`).
Ils ne contiennent ni mot de passe, ni jeton, ni cookie, ni secret, et les adresses email y sont masquées
(`a***@domaine`). Les journaux d'accès de Caddy (adresses IP, URL sans `token` ni `code`, cookies masqués) sont dans
le volume `caddy_logs` : un fichier par jour, supprimé après 89 jours.

```bash
docker compose exec caddy ls -l /var/log/caddy
docker compose exec caddy tail -n 20 /var/log/caddy/access.log
```

---

## Commandes courantes

```bash
docker compose ps                                   # état et santé de chaque service
docker compose logs -f --tail 200 app               # journaux de l'application
journalctl CONTAINER_NAME=capali-app-1 --since -1d  # même journal, conservé 89 jours (journald)
docker compose restart app                          # redémarrage simple
docker compose up -d                                # applique un changement de .env (recrée ce qui a changé)
curl -s https://<domaine>/api/health                # {"status":"ok","checks":{…}}

# Bases de données
docker compose exec postgres psql -U capali -d capali
docker compose exec mongodb sh -c 'mongosh -u "$MONGO_INITDB_ROOT_USERNAME" -p "$MONGO_INITDB_ROOT_PASSWORD" --authenticationDatabase admin capali_forum'
docker compose exec redis sh -c 'REDISCLI_AUTH="$REDIS_PASSWORD" redis-cli'

# Migrations appliquées
docker compose exec postgres psql -U capali -d capali -c \
  "SELECT id, to_timestamp(created_at / 1000) FROM drizzle.__drizzle_migrations ORDER BY created_at DESC LIMIT 5;"
```

### Comptes

| Besoin | Action |
|---|---|
| Suspendre, réactiver, supprimer un compte | Back-office `/admin/users` (les sessions sont coupées immédiatement) |
| Valider un mentor | Back-office `/admin/mentors` |
| Mot de passe perdu | « Mot de passe oublié » sur `/auth/login` |
| Plus aucun administrateur ne peut se connecter | Réinitialiser son mot de passe par « Mot de passe oublié » ; à défaut, `docker compose exec app node ops/admin-security.mjs rotate --email personne@exemple.org` (mot de passe temporaire affiché une fois), ou promouvoir un compte existant : `docker compose exec postgres psql -U capali -d capali -c "UPDATE users SET is_admin = true WHERE email = 'personne@exemple.org';"` |
| Inventaire des administrateurs et de leurs sessions | `docker compose exec app node ops/admin-security.mjs audit` |
| Mot de passe administrateur compromis, poste perdu | `docker compose exec app node ops/admin-security.mjs rotate --email …` (ou `--all-admins`) : nouveau mot de passe, sessions et WebSocket fermés. Procédure complète : [qa/ADMIN_SECURITY.md](./qa/ADMIN_SECURITY.md) |
| Vérifier qu'un mot de passe publié n'est plus utilisé | `docker compose exec app node ops/admin-security.mjs check-password` (saisie masquée ; code 3 = comptes concernés listés) |
| Fermer toutes les sessions d'un compte sans changer son mot de passe | `docker compose exec app node ops/admin-security.mjs revoke-sessions --email …` |
| Export RGPD d'un membre | Le membre le télécharge lui-même depuis son profil (bouton d'export, `/api/user/export`) |

---

## Incidents

### Le site ne répond plus (erreur 502 ou délai dépassé)

```bash
docker compose ps
docker compose logs --tail 100 app
```

- `app` redémarre en boucle avec « Configuration de production invalide » : le message liste les variables en
  cause ; corrigez `.env`, puis `docker compose up -d`.
- `app` ne démarre pas : regardez `docker compose logs migrate`. Une migration en échec bloque le démarrage (c'est
  voulu). Corrigez la cause, ou revenez à la version précédente ([DEPLOYMENT.md §12](./DEPLOYMENT.md)).
- `app` « unhealthy » : `docker compose exec app wget -qO- http://127.0.0.1:3000/api/health` indique quelle
  dépendance est `down`.

### `/api/health` renvoie 503

`checks.database` ou `checks.redis` vaut `down` :

```bash
docker compose ps postgres redis
docker compose logs --tail 50 postgres redis
docker compose restart postgres    # ou redis ; l'application se reconnecte seule
```

Si Redis a perdu ses données, les membres doivent simplement se reconnecter.

### Forum ou messagerie indisponibles (`"status": "degraded"`)

```bash
docker compose logs --tail 50 mongodb
docker compose restart mongodb
```

Le reste du site fonctionne pendant ce temps.

### Les emails ne partent pas

**Administration → Emails** : rappels d'événement, billets, reçus de dons, expirations de mentorat et alertes
passent par une file d'envoi. Un email n'y est « envoyé » qu'après l'accusé de réception de Resend ; une erreur
temporaire (réseau, limite de débit, panne de Resend) est retentée seule (1, 2, 4… minutes, 8 essais), une erreur
définitive (domaine non vérifié, clé refusée, adresse invalide) apparaît en échec avec sa cause.

```bash
docker compose logs --since 1h app | grep -E 'email\.(outbox|send_failed)'
```

Vérifiez dans Resend que le domaine est toujours « Verified » et que la clé n'a pas été révoquée. Une clé
remplacée se met dans `.env`, puis `docker compose up -d` ; ensuite « Renvoyer » sur chaque email en échec, ou
« Traiter la file maintenant ». Une clé d'idempotence accompagne chaque essai : un email déjà accepté par Resend
n'est pas envoyé deux fois. Les emails avec un lien personnel (confirmation d'adresse, mot de passe oublié) ne
passent pas par la file : le membre en redemande un.

### La connexion Google échoue

Le bouton n'apparaît pas : `NUXT_GOOGLE_CLIENT_ID` ou `NUXT_GOOGLE_CLIENT_SECRET` manque (fonction désactivée,
comportement voulu). Le bouton apparaît mais le retour échoue :

```bash
docker compose logs --since 1h app | grep -E 'auth\.google_'
```

| Événement | Cause probable | Action |
|---|---|---|
| `auth.google_denied` | Le membre a refusé l'accès chez Google | Aucune |
| `auth.google_state_rejected` | Lien de retour expiré (plus de 10 min), rejoué, ou ouvert dans un autre navigateur | Recommencer depuis la page de connexion |
| `auth.google_exchange_failed` | Secret erroné ou révoqué, URI de redirection absente du client OAuth, horloge du serveur décalée | Vérifier le client OAuth et `<NUXT_PUBLIC_APP_URL>/api/auth/google/callback` dans Google Cloud ([qa/GOOGLE_OAUTH.md](./qa/GOOGLE_OAUTH.md)) ; `timedatectl` |

Un membre dont l'adresse Google correspond à un compte existant n'est pas connecté automatiquement (protection
voulue) : il se connecte avec son mot de passe puis associe Google depuis son profil.

### Un paiement n'est pas confirmé

Commencez par **Administration → Paiements** : chaque tentative (référence `PAY-…`) y figure avec son état et son
historique (webhook reçu, vérifications, transitions). Le rapprochement automatique tourne toutes les 2 minutes ;
« Vérifier » interroge le prestataire tout de suite (il ne permet pas de déclarer un paiement réussi).

- **En attente** : le prestataire n'a pas encore conclu, ou il était injoignable ; la revérification est planifiée.
- **À examiner** : montant ou devise inattendus, double paiement : décision humaine (remboursement depuis le
  tableau de bord du prestataire).
- **Expiré** sans transaction : paiement abandonné, ou cas Kkiapay non récupérable automatiquement
  ([qa/PAYMENT_RECONCILIATION.md](./qa/PAYMENT_RECONCILIATION.md) §8) : retrouvez la transaction dans le tableau de
  bord Kkiapay (date, champ partenaire `PAY-…`) et faites-la vérifier.
- **Stripe** : tableau de bord → Developers → Webhooks → l'endpoint `/api/webhooks/stripe`. Un échec `400` indique
  le plus souvent un `NUXT_STRIPE_WEBHOOK_SECRET` qui ne correspond pas à cet endpoint.
- **Kkiapay** : `docker compose logs app | grep -E 'kkiapay|payment\.'` ; un `401` sur `/api/webhooks/kkiapay`
  signale un `NUXT_KKIAPAY_WEBHOOK_SECRET` différent de celui du tableau de bord Kkiapay. Les trois clés doivent
  être celles du bon environnement (production ou bac à sable).

### Le certificat HTTPS ne se renouvelle pas

```bash
docker compose logs caddy | grep -i -E "error|renew" | tail
```

Le DNS doit toujours pointer sur le serveur et le port 80 rester ouvert (défi HTTP de Let's Encrypt).

### Disque plein

```bash
df -h
sudo du -sh /opt/capali/backups/* /var/lib/docker
docker image prune          # images inutilisées (gardez la version précédente pour le retour arrière)
```

Réduisez au besoin `FILES_BACKUP_RETENTION_DAYS` ou `BACKUP_RETENTION_DAYS` dans `.env` (puis `docker compose up -d`),
après avoir copié les sauvegardes hors du serveur.

### Un membre est bloqué par la limite de tentatives

Connexion : au-delà de 10 échecs en une heure sur un même compte, depuis n'importe quelles adresses, le compte
n'accepte plus de mot de passe que depuis un appareil où il s'est déjà connecté (cookie `capali_device`), pendant
30 s puis un délai qui double (15 min au plus). Le message ne dit pas si le compte existe. Une réinitialisation du
mot de passe lève ce blocage ; sinon il expire seul (clés `login:*`, sans adresse email en clair).

Les autres limites expirent seules (de quelques minutes à une heure). Elles sont comptées par adresse IP
(`ratelimit:<action>:ip:<ip>`, dont la connexion) et, pour certaines actions, par compte
(`ratelimit:<action>:key:<email ou identifiant>` : mot de passe oublié, messages, export…). Pour lever immédiatement
celles d'une adresse IP (motif `ratelimit:*:key:<email ou identifiant>` pour un compte) :

```bash
docker compose exec redis sh -c 'REDISCLI_AUTH="$REDIS_PASSWORD" redis-cli --scan --pattern "ratelimit:*:203.0.113.7" | xargs -r env REDISCLI_AUTH="$REDIS_PASSWORD" redis-cli DEL'
```

---

### Stockage : fichiers que plus rien n'utilise

Les fichiers déposés puis jamais utilisés (avatar abandonné, image de message non envoyée…) restent dans le
stockage. Nettoyage prudent, à faire par exemple une fois par trimestre :

```bash
docker compose exec app node ops/storage-gc.mjs scan --list           # simulation : rien n'est modifié
docker compose exec app node ops/storage-gc.mjs quarantine --expect 12  # le nombre annoncé par la simulation
docker compose exec app node ops/storage-gc.mjs restore --day 2027-01-15  # en cas d'erreur
docker compose exec app node ops/storage-gc.mjs purge-trash --older-than-days 90 --expect 12
```

Un fichier est gardé s'il est cité n'importe où dans PostgreSQL ou MongoDB, s'il a moins de 30 jours, ou si une
base est injoignable. « quarantine » déplace les fichiers dans `trash/<date>/` (restaurables) ; seul
« purge-trash » supprime, et seulement des corbeilles d'au moins 30 jours. Faites une sauvegarde des fichiers
juste avant.

## Changer un secret

Après chaque changement : copie à jour de `.env` dans le gestionnaire de mots de passe.

| Secret | Procédure | Effet |
|---|---|---|
| `NUXT_APP_SECRET` | Nouvelle valeur (`openssl rand -hex 32`), `docker compose up -d` | Les liens de vérification d'email et de désinscription déjà envoyés ne fonctionnent plus ; les sessions restent valides |
| `REDIS_PASSWORD` | Nouvelle valeur, `docker compose up -d` | Aucun (relu à chaque démarrage) |
| `S3_ACCESS_KEY` / `S3_SECRET_KEY` | Nouvelles valeurs, `docker compose up -d` | Aucun (relus à chaque démarrage, fichiers conservés) |
| `POSTGRES_PASSWORD` | D'abord dans la base : `docker compose exec postgres psql -U capali -d capali -c "ALTER USER capali PASSWORD '<nouveau>';"`, puis `.env`, puis `docker compose up -d` | Changer seulement `.env` ne suffit pas : la valeur ne sert qu'à la création de la base |
| `MONGO_ROOT_PASSWORD` | D'abord dans MongoDB : `db.getSiblingDB('admin').changeUserPassword('capali', '<nouveau>')` (console ci-dessus), puis `.env`, puis `docker compose up -d` | Idem : la valeur ne sert qu'à l'initialisation |
| Clés Resend, Stripe, Kkiapay | Nouvelle clé dans le tableau de bord du service, `.env`, `docker compose up -d`, puis révocation de l'ancienne | Aucun si fait dans cet ordre |

---

## Monter en charge

Une instance suffit pour la taille actuelle de l'association : commencez par un serveur plus grand. Plusieurs
instances de `app` restent possibles, car sessions, limites de débit et verrous des tâches sont dans Redis et les
fichiers dans S3 ; il faut alors déclarer la répartition dans `deploy/Caddyfile` (upstreams dynamiques
`dynamic a app 3000`) avant `docker compose up -d --scale app=2`.

---

## Contacts

| Rôle | Contact | Quand |
|---|---|---|
| Responsable technique | À définir | Incident, mise à jour, secret compromis |
| Bureau de l'association | À définir | Décision produit, communication aux membres |
| Hébergeur | À définir | Panne du serveur ou du réseau |

> Dernière mise à jour : décembre 2026 (mise en production Docker Compose + Caddy).
