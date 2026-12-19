import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'

const root = fileURLToPath(new URL('.', import.meta.url))

export const alias = {
  '~~': root,
  '~': `${root}app`,
}

/**
 * Tests unitaires (tests/unit) : fonctions pures, sans base de données. `npm test`
 * Tests d'API (tests/api) : voir vitest.api.config.ts. `npm run test:api`
 */
export default defineConfig({
  resolve: { alias },
  test: {
    environment: 'node',
    include: ['tests/unit/**/*.test.ts'],
    restoreMocks: true,
    unstubEnvs: true,
    // npm run test:coverage : couverture des tests unitaires (le code exercé par les tests d'API tourne dans le
    // serveur de test, hors de ce processus ; voir docs/qa/TEST_COVERAGE.md).
    coverage: {
      provider: 'v8',
      include: ['server/**/*.ts', 'app/utils/**/*.ts', 'app/composables/**/*.ts'],
      exclude: ['server/db/migrations/**', 'server/scripts/**'],
      reporter: ['text-summary', 'json-summary', 'html'],
    },
  },
})
