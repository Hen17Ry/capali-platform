# Image de production CAP ALI (utilisée par docker-compose.prod.yml).
#   docker build -t capali-app .
# Aucune variable n'est figée au build : la configuration (NUXT_*) est lue au démarrage du conteneur.

# ─── Build ──────────────────────────────────────────────────────────────────
FROM node:22-alpine AS builder

WORKDIR /app

COPY package.json package-lock.json ./
# --ignore-scripts : le postinstall (nuxt prepare) a besoin des sources, le build le refait.
RUN npm ci --ignore-scripts

COPY . .
RUN npm run build \
 && npm run build:ops

# ─── Exécution ──────────────────────────────────────────────────────────────
FROM node:22-alpine

ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=3000 \
    NUXT_TELEMETRY_DISABLED=1

WORKDIR /app

# Le client npm (avec corepack et yarn) fourni par l'image node ne sert pas à l'exécution (`node …` uniquement) ;
# retiré, il emporte ses propres dépendances vulnérables (tar, cross-spawn, brace-expansion… signalées par Trivy).
# Mises à jour de sécurité des paquets Alpine (busybox…).
RUN apk upgrade --no-cache \
 && rm -rf /usr/local/lib/node_modules/npm /usr/local/lib/node_modules/corepack /opt/yarn-v* \
      /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack /usr/local/bin/yarn /usr/local/bin/yarnpkg

# Application autonome (dépendances incluses), outils d'exploitation (migrations, premier administrateur)
# et migrations SQL. Les fichiers appartiennent à root : l'application ne peut pas les modifier.
COPY --from=builder /app/.output ./.output
COPY --from=builder /app/.output-ops ./ops
COPY --from=builder /app/server/db/migrations ./db/migrations

# Utilisateur non privilégié fourni par l'image node.
USER node

EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 \
  CMD wget -q -O /dev/null http://127.0.0.1:3000/api/health || exit 1

CMD ["node", ".output/server/index.mjs"]
