import { defineConfig } from 'vitest/config'
import { alias } from './vitest.config'

/**
 * Tests d'API : le build de production (.output) tourne contre la pile docker-compose.test.yml.
 *   docker compose -f docker-compose.test.yml up -d --wait
 *   npm run build && npm run test:api
 * Les paiements passent par un faux service Stripe/Kkiapay local (tests/api/payment-mock.ts).
 */
export default defineConfig({
  resolve: { alias },
  test: {
    environment: 'node',
    include: ['tests/api/**/*.test.ts'],
    globalSetup: ['tests/api/global-setup.ts'],
    setupFiles: ['tests/api/setup-file.ts'],
    // Une seule base partagée : les fichiers s'exécutent l'un après l'autre.
    fileParallelism: false,
    testTimeout: 30_000,
    hookTimeout: 120_000,
  },
})
