import { defineConfig, devices } from '@playwright/test'
import { E2E_URL } from './tests/e2e/env'

/**
 * Tests de l'interface sur le build de production (npm run build), pile docker-compose.test.yml :
 *   docker compose -f docker-compose.test.yml up -d --wait
 *   npm run build && npm run test:e2e
 * Bases dédiées (capali_e2e), données fictives (tests/e2e/seed.ts). Captures, vidéos et traces en cas d'échec
 * dans test-results/ ; rapport HTML dans playwright-report/.
 */
export default defineConfig({
  testDir: 'tests/e2e',
  testMatch: '**/*.spec.ts',
  testIgnore: process.env.CAPALI_CAPTURE_DIR ? [] : ['**/visual/**'],
  globalSetup: './tests/e2e/global-setup.ts',
  // Une seule base partagée et des scénarios qui la modifient : exécution dans l'ordre, sans parallélisme.
  workers: 1,
  fullyParallel: false,
  retries: process.env.CI ? 1 : 0,
  timeout: 45_000,
  expect: { timeout: 8_000 },
  forbidOnly: !!process.env.CI,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : [['list']],
  use: {
    baseURL: E2E_URL,
    locale: 'fr-FR',
    timezoneId: 'Europe/Paris',
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
    video: 'retain-on-failure',
  },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 800 } } },
  ],
})
