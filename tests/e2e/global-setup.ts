import { startE2eStack } from './stack'

/** Playwright : démarre la pile des tests d'interface (tests/e2e/stack.ts), sauf CAPALI_E2E_REUSE=1 (pile déjà lancée par npm run e2e:serve). */
export default async function globalSetup() {
  if (process.env.CAPALI_E2E_REUSE === '1') return
  return startE2eStack()
}
