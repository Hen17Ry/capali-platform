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
  },
})
