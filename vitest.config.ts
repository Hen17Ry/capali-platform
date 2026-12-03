import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'

const root = fileURLToPath(new URL('.', import.meta.url))

/**
 * Tests unitaires (tests/unit) : fonctions pures, sans base de données.
 * Tests d'API (tests/api) : serveur réel contre la pile docker-compose.test.yml (voir docs/TESTING.md).
 */
export default defineConfig({
  resolve: {
    alias: {
      '~~': root,
      '~': `${root}app`,
    },
  },
  test: {
    environment: 'node',
    include: ['tests/unit/**/*.test.ts'],
    restoreMocks: true,
    unstubEnvs: true,
  },
})
