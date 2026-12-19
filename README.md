# 🎓 CAP ALI — Plateforme Numérique Communautaire

**Tracer le chemin de l'avenir**

Plateforme web communautaire pour accompagner les jeunes Béninois et Africains francophones dans leur parcours d'études et d'installation en France : mentorat, ressources, forums, événements.

---

## 🏗️ Stack Technique

| Composant         | Technologie                                                    |
| ----------------- | -------------------------------------------------------------- |
| Framework         | Nuxt 4 + Nitro (full-stack, SSR)                               |
| Base de données   | PostgreSQL 16 + Drizzle ORM                                    |
| Forum, messagerie | MongoDB 7 (Mongoose)                                           |
| Sessions, limites | Redis 7                                                        |
| Stockage fichiers | S3 compatible (SeaweedFS en local et en production, ou S3 géré) |
| Authentification  | Sessions serveur dans Redis, cookie HttpOnly ([ADR-0006](./docs/adr/0006-server-sessions.md)) ; connexion Google facultative ([ADR-0008](./docs/adr/0008-google-openid-connect.md)) |
| Email             | Resend                                                         |
| Paiements         | Stripe (carte), Kkiapay (Mobile Money)                         |
| Validation        | Zod                                                            |
| Tests             | Vitest : unitaires et tests d'API sur le build de production   |
| Production        | Docker Compose + Caddy (HTTPS automatique)                     |
| CI                | GitHub Actions                                                 |
| Qualité           | ESLint, TypeScript strict                                      |
| i18n              | @nuxtjs/i18n : français (`/`) et anglais (`/en`) ; emails et textes juridiques en français ([rapport](./docs/qa/I18N_REPORT.md)) |

---

## 🚀 Installation locale (5 commandes)

### Prérequis

- [Node.js](https://nodejs.org/) >= 22
- [Docker](https://www.docker.com/) et Docker Compose
- [Git](https://git-scm.com/)

### Mise en route

```bash
# 1. Cloner le dépôt
git clone https://github.com/Hen17Ry/capali-platform.git && cd capali-platform

# 2. Copier la config d'environnement
cp .env.example .env

# 3. Démarrer les services (PostgreSQL, Redis, MongoDB, stockage S3), accessibles uniquement en local
docker compose up -d

# 4. Installer les dépendances et préparer Nuxt
npm install

# 5. Lancer les migrations puis démarrer le serveur de développement
npm run db:migrate && npm run dev
```

L'application est disponible sur **http://localhost:3000**.

### Services complémentaires

| Service            | URL                     | Identifiants par défaut             |
| ------------------ | ----------------------- | ----------------------------------- |
| Application        | http://localhost:3000    | —                                   |
| Drizzle Studio     | `npm run db:studio`     | —                                   |
| Stockage S3        | http://localhost:9000    | `NUXT_S3_ACCESS_KEY` / `NUXT_S3_SECRET_KEY` (.env) |
| PostgreSQL         | `localhost:5433`        | `capali` / `capali_password`        |
| Redis              | `localhost:6379`        | mot de passe `REDIS_PASSWORD` (.env) |
| MongoDB            | `localhost:27018`       | `capali` / `capali_password`        |

Ces identifiants sont publics et réservés au développement : le serveur refuse de démarrer en production
s'il les retrouve. Pour lancer aussi l'application dans un conteneur : `docker compose --profile app up`.

Données de travail :

```bash
npm run db:seed        # premier administrateur (ADMIN_EMAIL=… ; mot de passe affiché une fois)
npm run db:seed:demo   # mentors, ressources, événements et sujets de forum fictifs (refusé en production)
```

### Tests

```bash
npm run lint && npm run typecheck                    # qualité
npm test                                             # tests unitaires
docker compose -f docker-compose.test.yml up -d --wait
npm run build && npm run test:api                    # tests d'API sur le build de production
```

---

## 📁 Structure du Projet

```
capali-platform/
├── app/                        # Client (Vue 3) : pages, composants, layouts, composables, utils
├── i18n/locales/               # Traductions (fr, en)
├── server/                     # Serveur (Nitro)
│   ├── api/                    # Routes API REST (auth, user, mentors, mentorships, messages, forum,
│   │                           #   resources, events, donate, payments, webhooks, admin…)
│   ├── routes/                 # /s3/** (fichiers), sitemap.xml, robots.txt
│   ├── db/                     # Drizzle : schema/ et migrations/ (générées par drizzle-kit)
│   ├── models/                 # Modèles MongoDB (forum, messagerie)
│   ├── middleware/ plugins/    # Sécurité, CSRF, contrôle de configuration au démarrage, tâches planifiées
│   ├── scripts/                # migrate, seed-admin, seed-demo
│   └── utils/                  # Sessions, emails, paiements, stockage, validation…
├── tests/                      # Vitest : unit/ et api/
├── deploy/                     # Production : Caddyfile, sauvegardes, modèle de .env
├── docs/                       # Déploiement, runbook, audit, interface, ADR
├── docker-compose.yml          # Services de développement (ports sur 127.0.0.1)
├── docker-compose.test.yml     # Services des tests d'API et de la CI
├── docker-compose.prod.yml     # Pile de production
└── Dockerfile                  # Image de production (Node 22, utilisateur non root)
```

---

## 🛠️ Scripts disponibles

| Commande               | Description                                              |
| ---------------------- | -------------------------------------------------------- |
| `npm run dev`          | Serveur de développement                                 |
| `npm run build`        | Build de production (`.output/`)                         |
| `npm run lint`         | ESLint                                                   |
| `npm run typecheck`    | Vérification TypeScript (application et tests)           |
| `npm test`             | Tests unitaires                                          |
| `npm run test:api`     | Tests d'API sur le build (pile `docker-compose.test.yml`) |
| `npm run db:generate`  | Générer une migration à partir des changements de schéma (ne jamais modifier une migration existante) |
| `npm run db:migrate`   | Appliquer les migrations                                 |
| `npm run db:studio`    | Drizzle Studio                                           |
| `npm run db:seed`      | Créer le premier administrateur                          |
| `npm run db:seed:demo` | Données de démonstration (développement uniquement)      |
| `npm run build:ops`    | Outils autonomes de l'image Docker (migrations, administrateur) |

---

## 🚢 Mise en production

Un VPS avec Docker suffit : voir **[docs/DEPLOYMENT.md](./docs/DEPLOYMENT.md)** (DNS, `.env`, HTTPS, premier
administrateur, Resend, Stripe, Kkiapay, sauvegardes, mises à jour, retour arrière).

---

## 🔀 Workflow Git

- **Branches** : `main` (production), `develop` (intégration), `feature/nom-feature`
- **Commits** : format [Conventional Commits](https://www.conventionalcommits.org/) (`feat:`, `fix:`, `chore:`, `docs:`, etc.)
- **Pull Requests** : vers `develop` puis `main`, minimum une review approuvée
- **Versioning** : [Semantic Versioning](https://semver.org/) (MAJOR.MINOR.PATCH)

Voir [CONTRIBUTING.md](./CONTRIBUTING.md) pour le guide complet de contribution.

---

## 📖 Documentation

- **[CONTRIBUTING.md](./CONTRIBUTING.md)** — Guide pour les contributeurs bénévoles
- **[docs/DEPLOYMENT.md](./docs/DEPLOYMENT.md)** — Déploiement pas à pas sur un VPS
- **[docs/runbook.md](./docs/runbook.md)** — Exploitation et incidents
- **[docs/AUDIT.md](./docs/AUDIT.md)** — Audit de sécurité et de conformité, état des corrections
- **[docs/qa/](./docs/qa/README.md)** — Contre-audit et finalisation : matrice de sécurité, tests, dépendances, points bloquants, traçabilité du cahier des charges, décisions produit, parcours, connexion Google, traduction
- **[docs/UI.md](./docs/UI.md)** — Principes d'interface et mesures
- **[docs/adr/](./docs/adr/)** — Architecture Decision Records
- **[Cahier des Charges](./Cahier_Des_Charges_CAP_ALI.pdf)** — Spécifications fonctionnelles complètes

---

## 📄 Licence

Ce projet est sous licence [MIT](./LICENSE).

---

> **CAP ALI** — *Parce que personne ne devrait affronter seul les défis d'un nouveau pays.*
