# Déployer CAP ALI sur un serveur (VPS)

Guide pas à pas, du serveur vierge au site en HTTPS avec sauvegardes. Compter une heure la première fois, hors
délai de propagation DNS et de vérification du domaine chez Resend.

Tout tourne dans Docker, décrit par [`docker-compose.prod.yml`](../docker-compose.prod.yml) :

```
Internet ──80/443──▶ Caddy (HTTPS automatique, compression)
                       │
                       ▼
                     app (Nuxt/Nitro, port 3000 interne)
                       │                         réseau interne, sans accès à Internet
        ┌──────────────┼──────────────┬──────────────┐
        ▼              ▼              ▼              ▼
   PostgreSQL        Redis         MongoDB      S3 (SeaweedFS)
   (données)       (sessions)   (forum, messages)  (fichiers)

   migrate : applique les migrations et crée le bucket avant chaque démarrage de l'application
   backup-postgres / backup-mongo / backup-files : sauvegardes quotidiennes dans ./backups
```

Seuls les ports 80 et 443 sont ouverts. Aucune base de données n'est joignable depuis l'extérieur.

---

## 0. Ce qu'il faut avant de commencer

| Élément | Détail |
|---|---|
| Un VPS | Ubuntu 24.04 LTS (ou Debian 12), **2 vCPU, 4 Go de RAM, 40 Go de disque SSD** au minimum. Le build de l'application se fait sur le serveur et demande environ 2 Go de RAM. |
| Un nom de domaine | Accès à sa zone DNS (chez le registraire ou l'hébergeur DNS). |
| Un compte [Resend](https://resend.com) | Envoi des emails (inscription, mot de passe oublié, notifications). |
| Facultatif : Stripe, Kkiapay | Dons et billets par carte (Stripe) ou Mobile Money (Kkiapay). Sans clés, ces paiements sont simplement désactivés. |
| Un gestionnaire de mots de passe | Pour conserver le fichier `.env` de production hors du serveur. |

Dans la suite, `capali.example.org` désigne votre domaine : remplacez-le partout.

---

## 1. Préparer le serveur

Connecté en SSH avec un utilisateur qui a `sudo` :

```bash
# Mises à jour, y compris de sécurité automatiques
sudo apt update && sudo apt -y upgrade
sudo apt -y install git unattended-upgrades
sudo dpkg-reconfigure -plow unattended-upgrades

# Pare-feu : SSH, HTTP, HTTPS (et HTTP/3)
sudo ufw allow OpenSSH
sudo ufw allow 80/tcp
sudo ufw allow 443/tcp
sudo ufw allow 443/udp
sudo ufw enable

# Docker Engine et le plugin Compose (script officiel de Docker)
curl -fsSL https://get.docker.com | sudo sh
sudo usermod -aG docker "$USER"     # puis se déconnecter / reconnecter
docker compose version              # doit afficher v2.x

# Journaux : 89 jours au plus (cahier des charges §8.4), y compris ceux des conteneurs (pilote journald)
sudo mkdir -p /etc/systemd/journald.conf.d
printf '[Journal]\nStorage=persistent\nMaxFileSec=1day\nMaxRetentionSec=89day\nSystemMaxUse=2G\n' \
  | sudo tee /etc/systemd/journald.conf.d/capali.conf
sudo systemctl restart systemd-journald
```

La même configuration est fournie dans `deploy/journald-capali.conf`. Elle s'applique à tout le journal du serveur
(système et conteneurs) : rien n'y reste plus de 89 jours. Vérification : `journalctl --disk-usage` et
`journalctl CONTAINER_NAME=capali-app-1 --since -1h` (noms des conteneurs : `docker compose ps`).

Serveur avec moins de 4 Go de RAM : ajoutez un fichier d'échange pour que le build ne manque pas de mémoire.

```bash
sudo fallocate -l 2G /swapfile && sudo chmod 600 /swapfile && sudo mkswap /swapfile && sudo swapon /swapfile
echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab
```

---

## 2. DNS

Chez votre fournisseur DNS, créez :

| Type | Nom | Valeur |
|---|---|---|
| A | `capali.example.org` | adresse IPv4 du serveur |
| AAAA | `capali.example.org` | adresse IPv6 du serveur (si elle existe) |

Vérifiez depuis votre ordinateur que le nom pointe bien sur le serveur **avant** de lancer la pile (sinon le
certificat HTTPS ne peut pas être obtenu) :

```bash
dig +short capali.example.org      # doit afficher l'IP du serveur
```

Variante avec `www` : ajoutez un enregistrement `www` (CNAME vers `capali.example.org`), puis décommentez le bloc
`www` dans [`deploy/Caddyfile`](../deploy/Caddyfile) pour rediriger `www` vers le domaine principal.

---

## 3. Récupérer le code

```bash
sudo mkdir -p /opt/capali && sudo chown "$USER": /opt/capali
git clone https://github.com/Hen17Ry/capali-platform.git /opt/capali
cd /opt/capali
git checkout main          # ou l'étiquette de la version à déployer, ex. : git checkout v1.0.0
```

---

## 4. Configurer `.env`

```bash
cd /opt/capali
cp deploy/production.env.example .env
chmod 600 .env

# Génère tous les secrets (hexadécimal : ils sont insérés dans des URL de connexion)
for v in NUXT_APP_SECRET POSTGRES_PASSWORD REDIS_PASSWORD MONGO_ROOT_PASSWORD S3_SECRET_KEY; do
  sed -i "s/^$v=A_REMPLIR/$v=$(openssl rand -hex 32)/" .env
done
sed -i "s/^S3_ACCESS_KEY=A_REMPLIR/S3_ACCESS_KEY=$(openssl rand -hex 10)/" .env

# Étiquette de l'image = commit déployé (sert au retour arrière)
sed -i "s/^APP_VERSION=.*/APP_VERSION=$(git rev-parse --short HEAD)/" .env

# Ce qu'il reste à remplir à la main :
grep -n '=A_REMPLIR' .env
```

Complétez avec un éditeur (`nano .env`) :

| Variable | Valeur |
|---|---|
| `DOMAIN` | `capali.example.org` (sans `https://`) |
| `ACME_EMAIL` | adresse qui recevra les avis Let's Encrypt |
| `NUXT_RESEND_API_KEY` | clé Resend (étape 8) |
| `NUXT_EMAIL_FROM` | ex. `CAP ALI <noreply@capali.example.org>` (domaine vérifié chez Resend) |
| `NUXT_ADMIN_NOTIFICATION_EMAIL` | adresse de l'équipe pour les alertes (nouveau mentor, signalement, don…) |
| Stripe, Kkiapay | étape 9 ; laisser vide pour désactiver |

**Copiez ensuite le contenu de `.env` dans votre gestionnaire de mots de passe.** Sans lui, il est impossible de
relancer le site sur un autre serveur à partir des sauvegardes.

L'application refuse de démarrer si une valeur obligatoire manque, reprend une valeur d'exemple, ou si l'URL n'est pas
en `https://` : le message d'erreur indique laquelle (`docker compose logs app`).

---

## 5. Lancer

```bash
cd /opt/capali
docker compose build          # 3 à 5 minutes
docker compose up -d
docker compose ps             # tous les services « running » ou « healthy » ; « migrate » : « exited (0) »
```

`COMPOSE_FILE=docker-compose.prod.yml` est défini dans `.env`, d'où l'absence de `-f`. Au démarrage :

1. PostgreSQL, Redis, MongoDB et le stockage S3 démarrent ;
2. `migrate` applique les migrations en attente et crée le bucket, puis s'arrête ;
3. l'application démarre (elle attend la réussite de `migrate`), puis Caddy.

Contrôle :

```bash
curl -s https://capali.example.org/api/health
# {"status":"ok","checks":{"database":"ok","redis":"ok","mongo":"ok"}}
```

---

## 6. HTTPS

Il n'y a rien à faire : au premier accès, Caddy obtient le certificat Let's Encrypt, puis le renouvelle seul. HTTP
redirige vers HTTPS et l'application envoie l'en-tête HSTS.

Si le site ne répond pas en HTTPS après quelques minutes :

```bash
docker compose logs caddy | grep -i -E "error|challenge" | tail
```

Causes habituelles : DNS pas encore propagé (étape 2), ports 80/443 fermés chez l'hébergeur (pare-feu du
fournisseur, en plus de `ufw`), ou `DOMAIN` mal saisi. Après correction : `docker compose up -d`.

---

## 7. Créer le premier administrateur

```bash
docker compose run --rm -e ADMIN_EMAIL=vous@capali.example.org migrate node ops/seed-admin.mjs
```

Un mot de passe aléatoire s'affiche **une seule fois** : enregistrez-le aussitôt dans votre gestionnaire de mots de
passe, puis connectez-vous sur `/auth/login`. Pour le choisir vous-même, ajoutez
`-e ADMIN_PASSWORD='…'` : 12 caractères minimum, 72 octets au plus, sans le nom du site ni l'adresse (une phrase de
plusieurs mots convient). Il n'y a pas encore de changement de mot de passe dans le profil : pour en changer,
utilisez « Mot de passe oublié » (une fois les emails configurés, étape 8). La commande ne fait rien si un
administrateur existe déjà.

Les autres administrateurs se nomment ensuite depuis le back-office (`/admin/users`).

**Base de données reprise d'une installation antérieure** (restauration, ancien serveur) : l'ancien script
d'initialisation créait un administrateur avec un mot de passe publié dans le dépôt. Avant d'ouvrir le site, suivez
[docs/qa/ADMIN_SECURITY.md](./qa/ADMIN_SECURITY.md) §3 (contrôle) et §4 (rotation). Une base neuve n'est pas
concernée. Contrôle final dans tous les cas :

```bash
docker compose exec app node ops/admin-security.mjs audit
```

---

## 8. Emails : vérifier le domaine chez Resend

1. Dans Resend : **Domains → Add domain**, saisissez `capali.example.org` (ou un sous-domaine dédié,
   ex. `mail.capali.example.org`).
2. Resend affiche des enregistrements DNS : en général un **MX** et un **TXT SPF** sur le sous-domaine `send`, et un
   **TXT DKIM** `resend._domainkey`. Créez-les **tels quels** chez votre fournisseur DNS.
3. Recommandé : un enregistrement **TXT DMARC** `_dmarc` avec la valeur `v=DMARC1; p=none;` (à durcir plus tard).
4. Cliquez sur **Verify** ; la vérification prend de quelques minutes à quelques heures.
5. **API Keys → Create API key**, permission *Sending access* limitée à ce domaine. Reportez-la dans
   `NUXT_RESEND_API_KEY`, et réglez `NUXT_EMAIL_FROM` sur une adresse de ce domaine.
6. `docker compose up -d` (recrée l'application avec la nouvelle configuration ; `restart` ne relit pas `.env`).

Test : créez un compte sur le site. L'email de vérification doit arriver, et les erreurs d'envoi éventuelles sont
dans `docker compose logs app | grep email`.

---

## 9. Paiements

### Stripe (carte bancaire)

1. Tableau de bord Stripe, en mode **Live** : **Developers → API keys**, copiez la clé secrète (`sk_live_…`) dans
   `NUXT_STRIPE_SECRET_KEY`. Une clé restreinte suffit (écriture sur *Checkout Sessions*).
2. **Developers → Webhooks → Add endpoint** :
   - URL : `https://capali.example.org/api/webhooks/stripe`
   - événements : `checkout.session.completed`, `checkout.session.async_payment_succeeded`,
     `checkout.session.expired`, `checkout.session.async_payment_failed`, et pour les remboursements
     `charge.refunded`, `charge.refund.updated`, `refund.created`, `refund.updated`, `refund.failed`
3. Copiez le **Signing secret** (`whsec_…`) dans `NUXT_STRIPE_WEBHOOK_SECRET` (obligatoire quand Stripe est activé :
   sans lui l'application refuse de démarrer).
4. `docker compose up -d`, puis depuis Stripe **Send test webhook** : la réponse doit être `200`.

Un don ou un billet n'est confirmé qu'après vérification de la session auprès de Stripe (webhook signé, ou
rapprochement automatique toutes les 2 minutes si un webhook se perd). Les remboursements s'émettent depuis le
tableau de bord Stripe : l'application les constate (don remboursé, billet annulé et place libérée si le
remboursement est total). Détails : [qa/PAYMENT_RECONCILIATION.md](./qa/PAYMENT_RECONCILIATION.md).

En production, l'application refuse de démarrer avec une clé de test (`sk_test_…`) ou le bac à sable Kkiapay :
une carte de test validerait un vrai billet. Pour une préproduction qui doit utiliser les modes test, ajoutez
`NUXT_ALLOW_TEST_PAYMENTS=true` (jamais sur le site public).

### Kkiapay (Mobile Money)

1. Tableau de bord Kkiapay : récupérez la clé publique, la clé secrète et la clé privée de **production**.
2. Renseignez `NUXT_PUBLIC_KKIAPAY_PUBLIC_KEY`, `NUXT_KKIAPAY_SECRET_KEY`, `NUXT_KKIAPAY_PRIVATE_KEY` (les trois ou
   aucune) et laissez `NUXT_PUBLIC_KKIAPAY_SANDBOX=false`.
3. Si Kkiapay demande le domaine autorisé du widget, indiquez `capali.example.org`.
4. **Webhook (obligatoire)** : tableau de bord Kkiapay → **Webhook** : URL
   `https://capali.example.org/api/webhooks/kkiapay`, et un secret long et aléatoire
   (`openssl rand -hex 32`), copié aussi dans `NUXT_KKIAPAY_WEBHOOK_SECRET`. Sans ce secret, l'application refuse de
   démarrer quand les clés Kkiapay sont renseignées.
5. `docker compose up -d`.

Le webhook ne fait que signaler une transaction : le serveur la vérifie toujours (statut, montant, référence
`PAY-…`) auprès de l'API Kkiapay, et chaque transaction ne sert qu'une fois. Ainsi un paiement est confirmé même si
le membre ferme la page juste après avoir payé. Kkiapay ne permet pas de rechercher une transaction : le seul cas
qui demande une intervention est décrit dans [qa/PAYMENT_RECONCILIATION.md](./qa/PAYMENT_RECONCILIATION.md) §8.

---

## 10. Sauvegardes

Trois services tournent en permanence et écrivent chaque jour à `BACKUP_HOUR` (3 h UTC par défaut) dans
`/opt/capali/backups` :

| Dossier | Contenu | Conservation |
|---|---|---|
| `backups/postgres/` | `pg_dump` complet (comptes, mentorat, ressources, événements, dons…) | 30 jours (`BACKUP_RETENTION_DAYS`) |
| `backups/mongo/` | `mongodump` (forum, messagerie) | 30 jours |
| `backups/files/` | archive des fichiers déposés (avatars, images, documents) | 7 jours (`FILES_BACKUP_RETENTION_DAYS`) |

Les fichiers ne sont lisibles que par root (ils contiennent des données personnelles). Suivi :
`docker compose logs backup-postgres backup-mongo backup-files`.

Sauvegarde immédiate (avant une mise à jour, par exemple) :

```bash
docker compose run --rm backup-postgres --now
docker compose run --rm backup-mongo --now
```

### Copie hors du serveur (indispensable)

Une sauvegarde restée sur le serveur ne protège pas de sa perte. Copiez `backups/` ailleurs au moins une fois par
semaine, par exemple depuis un autre ordinateur :

```bash
rsync -a --rsync-path="sudo rsync" utilisateur@capali.example.org:/opt/capali/backups/ ./capali-backups/
```

ou, sur le serveur, avec [rclone](https://rclone.org) vers un stockage objet (tâche `cron` de root).

### Restaurer

Testez une restauration au moins une fois par trimestre. Remplacez les noms de fichiers par ceux voulus
(`sudo ls backups/postgres`).

```bash
cd /opt/capali
docker compose stop app

# PostgreSQL : remplace le contenu actuel de la base
docker compose run --rm --entrypoint sh backup-postgres -c \
  'pg_restore --clean --if-exists --no-owner -d "$PGDATABASE" /backups/postgres/capali-postgres-AAAAMMJJ-HHMMSS.dump'

# MongoDB : remplace les collections sauvegardées
docker compose run --rm --entrypoint sh backup-mongo -c \
  'mongorestore --uri="$MONGO_URI" --gzip --drop --archive=/backups/mongo/capali-mongo-AAAAMMJJ-HHMMSS.archive.gz'

# Fichiers déposés : le volume du stockage est recréé vide, puis rempli depuis l'archive
docker compose rm -sf s3 backup-files
docker volume rm capali_s3_data
docker compose run --rm --entrypoint sh -v capali_s3_data:/restore backup-files -c \
  'tar -C /restore -xzf /backups/files/capali-files-AAAAMMJJ-HHMMSS.tar.gz'

docker compose up -d
```

Sur un **nouveau serveur** : étapes 1 à 4 avec le `.env` sauvegardé, copie du dossier `backups/` dans
`/opt/capali/backups`, `docker compose up -d`, puis la restauration ci-dessus.

---

## 11. Mettre à jour

```bash
cd /opt/capali
docker compose run --rm backup-postgres --now     # point de retour
docker compose run --rm backup-mongo --now
docker compose run --rm backup-files --now

git fetch --tags
git checkout v1.1.0                                # ou : git pull (branche main)
sed -i "s/^APP_VERSION=.*/APP_VERSION=$(git rev-parse --short HEAD)/" .env

docker compose build
docker compose pull caddy postgres redis mongodb s3   # correctifs des images officielles
docker compose up -d                               # migrations appliquées automatiquement par « migrate »
docker compose ps
curl -s https://capali.example.org/api/health
docker compose logs --since 5m app | grep -i error
```

**Mise à jour vers la version issue de la PR #89 (mission 3)** : avant `docker compose up -d`, si Kkiapay est
activé, ajoutez `NUXT_KKIAPAY_WEBHOOK_SECRET` et configurez le webhook (§9) : sans lui l'application refuse de
démarrer. Ajoutez les évènements de remboursement à l'endpoint Stripe (§9). Les migrations 0020 (paiements) et 0021
(file d'envoi des emails) s'appliquent seules ; le stockage passe de SeaweedFS 4.55 à 4.58 (même version majeure,
d'où la sauvegarde des fichiers juste avant). Si la base vient d'une installation antérieure, contrôlez les comptes
administrateurs (§7).

**Mise à jour vers la version de la mission 4** : la migration 0022 (journal d'audit, notifications, connexion
Google, langue) s'applique seule, sans perte de données. Avant `docker compose up -d` :
1. Journaux : appliquez la configuration journald du §1 (les conteneurs passent du pilote `json-file` à `journald`).
2. `.env` : renseignez si possible `NUXT_PUBLIC_LEGAL_PUBLICATION_DIRECTOR`, `NUXT_PUBLIC_LEGAL_HOST_NAME`,
   `NUXT_PUBLIC_LEGAL_HOST_ADDRESS`, `NUXT_PUBLIC_LEGAL_HOST_URL` (mentions légales) et les adresses
   `NUXT_PUBLIC_CONTACT_EMAIL` / `NUXT_PUBLIC_PRIVACY_EMAIL`. Vides, la page des mentions légales l'indique « à
   compléter » et le démarrage l'écrit dans les journaux (`config.legal_incomplete`).
3. Connexion Google (facultative) : `NUXT_GOOGLE_CLIENT_ID` et `NUXT_GOOGLE_CLIENT_SECRET`
   ([qa/GOOGLE_OAUTH.md](./qa/GOOGLE_OAUTH.md)). Sans eux, le bouton Google n'apparaît pas.

L'interruption se limite au redémarrage du conteneur (quelques secondes). Les images des versions précédentes
restent sur le serveur ; faites le ménage de temps en temps avec `docker image prune`, en gardant la précédente.

---

## 12. Revenir à la version précédente

```bash
cd /opt/capali
docker image ls capali-app                         # étiquettes disponibles (commits)
git checkout <commit-précédent>
sed -i "s/^APP_VERSION=.*/APP_VERSION=<commit-précédent>/" .env
docker compose up -d --no-build
```

Les migrations de base de données ne s'annulent pas automatiquement. La plupart ajoutent des tables ou des colonnes
que l'ancienne version ignore : le retour du code suffit. Si une migration a modifié ou supprimé des données,
restaurez la sauvegarde faite avant la mise à jour (section 10), **après** être revenu au code précédent.

---

## 13. Exploitation courante

| Besoin | Commande |
|---|---|
| État des services | `docker compose ps` |
| Journaux de l'application | `docker compose logs -f --tail 200 app` |
| Redémarrer l'application | `docker compose restart app` |
| Appliquer un changement de `.env` | `docker compose up -d` |
| Console PostgreSQL | `docker compose exec postgres psql -U capali -d capali` |
| Place disque | `df -h` et `sudo du -sh /opt/capali/backups /var/lib/docker` |

Surveillance : configurez un service de disponibilité externe (UptimeRobot, Better Stack…) sur
`https://capali.example.org/api/health`. La sonde renvoie 503 si PostgreSQL ou Redis ne répondent plus, et
`"status": "degraded"` si seul MongoDB (forum, messagerie) est indisponible.

Les journaux des conteneurs vont dans journald (pilote Docker `journald`) et sont supprimés au bout de 89 jours
(§1, `deploy/journald-capali.conf`, plafond de 2 Go) ; ils ne contiennent ni jeton, ni mot de passe, ni cookie, et les
adresses email y sont masquées. `docker compose logs` continue de les afficher. Les journaux d'accès de Caddy sont écrits dans le volume
`caddy_logs` : un fichier par jour, supprimé au bout de 89 jours (cahier des charges : 90 jours au plus), sans
jeton dans les URL ni cookie.

| Outil d'exploitation (dans le conteneur `app`) | Usage |
|---|---|
| `node ops/admin-security.mjs audit` | Comptes administrateurs, comptes de démonstration ([qa/ADMIN_SECURITY.md](./qa/ADMIN_SECURITY.md)) |
| `node ops/storage-gc.mjs scan` | Fichiers déposés que plus rien ne référence (simulation ; mise à la corbeille réversible avec `quarantine --expect <n>`) |
| Administration → Paiements | Suivi et vérification des paiements, rapprochement manuel |
| Administration → Emails | File d'envoi : échecs, nouveaux essais, renvoi |

Opérations détaillées et incidents : [runbook.md](./runbook.md).

---

## Annexe : stockage S3 externe

Le stockage interne (SeaweedFS) suffit pour une association. Pour utiliser plutôt un service S3 géré (Scaleway,
OVH, Backblaze B2…) : créez un bucket et une clé d'accès, puis dans `.env` :

```bash
NUXT_S3_ENDPOINT=https://s3.fr-par.scw.cloud     # point d'accès du fournisseur
NUXT_S3_REGION=fr-par
NUXT_S3_BUCKET=nom-du-bucket
S3_ACCESS_KEY=clé-du-fournisseur
S3_SECRET_KEY=secret-du-fournisseur
```

Les objets sont envoyés en lecture publique (`public-read`) et servis par l'application sous `/s3/…`. Le fournisseur
doit donc accepter cette ACL ; sinon, indiquez dans `NUXT_S3_PUBLIC_URL` l'adresse publique du bucket. Le service
`s3` local reste démarré mais inutilisé, et la sauvegarde des fichiers est alors à la charge du fournisseur.
