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

Les journaux de l'application sont en JSON sur la sortie standard, avec rotation Docker (10 Mo × 5 par service).
Ils ne contiennent ni mot de passe ni jeton ; les adresses IP n'y restent que le temps de la rotation.

---

## Commandes courantes

```bash
docker compose ps                                   # état et santé de chaque service
docker compose logs -f --tail 200 app               # journaux de l'application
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

```bash
docker compose logs --since 1h app | grep -i email
```

Vérifiez dans Resend que le domaine est toujours « Verified » et que la clé n'a pas été révoquée. Une clé
remplacée se met dans `.env`, puis `docker compose up -d`.

### Un paiement n'est pas confirmé

- **Stripe** : tableau de bord → Developers → Webhooks → l'endpoint `/api/webhooks/stripe`. Un échec `400` indique
  le plus souvent un `NUXT_STRIPE_WEBHOOK_SECRET` qui ne correspond pas à cet endpoint. Une fois corrigé, Stripe
  renvoie les événements en échec (ou « Resend » manuellement).
- **Kkiapay** : `docker compose logs app | grep -i kkiapay` ; la confirmation se fait en interrogeant l'API Kkiapay
  depuis le serveur, il faut donc que les trois clés soient celles du bon environnement (production ou bac à sable).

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

Les limites expirent seules (de quelques minutes à une heure). Elles sont comptées par adresse IP
(`ratelimit:<action>:ip:<ip>`, dont la connexion) et, pour certaines actions, par compte
(`ratelimit:<action>:key:<email ou identifiant>` : mot de passe oublié, messages, export…). Pour lever immédiatement
celles d'une adresse IP (motif `ratelimit:*:key:<email ou identifiant>` pour un compte) :

```bash
docker compose exec redis sh -c 'REDISCLI_AUTH="$REDIS_PASSWORD" redis-cli --scan --pattern "ratelimit:*:203.0.113.7" | xargs -r env REDISCLI_AUTH="$REDIS_PASSWORD" redis-cli DEL'
```

---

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
