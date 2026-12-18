import { describe, expect, it } from 'vitest'
import { loadConfig, validateProductionConfig } from '~~/server/utils/config'

const productionEnv = {
  NODE_ENV: 'production',
  NUXT_PUBLIC_APP_URL: 'https://capali.org/',
  NUXT_APP_SECRET: 'f'.repeat(64),
  NUXT_DATABASE_URL: 'postgres://capali:s3cret-db@postgres:5432/capali',
  NUXT_REDIS_URL: 'redis://:s3cret-redis@redis:6379',
  NUXT_MONGODB_URI: 'mongodb://capali:s3cret-mongo@mongo:27017/capali_forum?authSource=admin',
  NUXT_RESEND_API_KEY: 're_live_key',
  NUXT_EMAIL_FROM: 'CAP ALI <contact@capali.org>',
  NUXT_S3_ENDPOINT: 'https://s3.fr-par.scw.cloud',
  NUXT_S3_ACCESS_KEY: 'access',
  NUXT_S3_SECRET_KEY: 'secret',
}

describe('loadConfig', () => {
  it('lit les variables NUXT_* et retire la barre finale de l\'URL', () => {
    const config = loadConfig(productionEnv)
    expect(config.isProduction).toBe(true)
    expect(config.appUrl).toBe('https://capali.org')
    expect(config.s3.publicUrl).toBe('https://s3.fr-par.scw.cloud/capali')
  })

  it('accepte encore les anciens noms de variables', () => {
    const config = loadConfig({ DATABASE_URL: 'postgres://old', MINIO_ENDPOINT: 'http://minio:9000', S3_PROXY_TARGET: 'http://minio:9000/capali/**' })
    expect(config.databaseUrl).toBe('postgres://old')
    expect(config.s3.endpoint).toBe('http://minio:9000')
    expect(config.s3.publicUrl).toBe('http://minio:9000/capali')
  })

  it('active le bac à sable Kkiapay par défaut hors production seulement', () => {
    expect(loadConfig({}).kkiapay.sandbox).toBe(true)
    expect(loadConfig({ NODE_ENV: 'production' }).kkiapay.sandbox).toBe(false)
  })

  it('ignore une valeur invalide pour NUXT_TRUST_PROXY_HOPS', () => {
    expect(loadConfig({ NUXT_TRUST_PROXY_HOPS: 'abc' }).trustProxyHops).toBe(0)
    expect(loadConfig({ NUXT_TRUST_PROXY_HOPS: '1' }).trustProxyHops).toBe(1)
  })
})

describe('validateProductionConfig', () => {
  it('refuse des paiements fictifs (clé Stripe de test, bac à sable Kkiapay) sauf préproduction déclarée', () => {
    const testPayments = {
      ...productionEnv,
      NUXT_STRIPE_SECRET_KEY: 'sk_test_abc',
      NUXT_STRIPE_WEBHOOK_SECRET: 'whsec_abc',
      NUXT_PUBLIC_KKIAPAY_PUBLIC_KEY: 'pk',
      NUXT_KKIAPAY_SECRET_KEY: 'sk',
      NUXT_KKIAPAY_PRIVATE_KEY: 'pv',
      NUXT_KKIAPAY_WEBHOOK_SECRET: 'kkiapay-hash-secret-0123456789',
      NUXT_PUBLIC_KKIAPAY_SANDBOX: 'true',
    }
    const problems = validateProductionConfig(loadConfig(testPayments))
    expect(problems.some(problem => problem.includes('sk_test_'))).toBe(true)
    expect(problems.some(problem => problem.includes('NUXT_PUBLIC_KKIAPAY_SANDBOX'))).toBe(true)
    expect(validateProductionConfig(loadConfig({ ...testPayments, NUXT_ALLOW_TEST_PAYMENTS: 'true' }))).toEqual([])
    expect(validateProductionConfig(loadConfig({ ...testPayments, NUXT_STRIPE_SECRET_KEY: 'sk_live_abc', NUXT_PUBLIC_KKIAPAY_SANDBOX: 'false' }))).toEqual([])
  })

  it('Mobile Money exige le secret du webhook Kkiapay (rapprochement automatique)', () => {
    const kkiapay = {
      ...productionEnv,
      NUXT_PUBLIC_KKIAPAY_PUBLIC_KEY: 'pk',
      NUXT_KKIAPAY_SECRET_KEY: 'sk',
      NUXT_KKIAPAY_PRIVATE_KEY: 'pv',
      NUXT_PUBLIC_KKIAPAY_SANDBOX: 'false',
    }
    expect(validateProductionConfig(loadConfig(kkiapay)).some(problem => problem.includes('NUXT_KKIAPAY_WEBHOOK_SECRET'))).toBe(true)
    expect(validateProductionConfig(loadConfig({ ...kkiapay, NUXT_KKIAPAY_WEBHOOK_SECRET: 'court' })).some(problem => problem.includes('NUXT_KKIAPAY_WEBHOOK_SECRET'))).toBe(true)
    expect(validateProductionConfig(loadConfig({ ...kkiapay, NUXT_KKIAPAY_WEBHOOK_SECRET: 'kkiapay-hash-secret-0123456789' }))).toEqual([])
  })

  it('accepte une configuration complète', () => {
    expect(validateProductionConfig(loadConfig(productionEnv))).toEqual([])
  })

  it('signale chaque variable obligatoire manquante', () => {
    const problems = validateProductionConfig(loadConfig({ NODE_ENV: 'production' }))
    expect(problems).toContain('NUXT_APP_SECRET est obligatoire.')
    expect(problems).toContain('NUXT_DATABASE_URL est obligatoire.')
    expect(problems).toContain('NUXT_RESEND_API_KEY est obligatoire.')
  })

  it.each([
    [{ NUXT_PUBLIC_APP_URL: 'http://capali.org' }, 'https://'],
    [{ NUXT_APP_SECRET: 'court' }, '32 caractères'],
    [{ NUXT_REDIS_URL: 'redis://redis:6379' }, 'mot de passe'],
    [{ NUXT_DATABASE_URL: 'postgres://capali:capali_password@postgres/capali' }, 'capali_password'],
    [{ NUXT_STRIPE_SECRET_KEY: 'sk_live_x' }, 'NUXT_STRIPE_WEBHOOK_SECRET'],
    [{ NUXT_PUBLIC_KKIAPAY_PUBLIC_KEY: 'pk' }, 'Kkiapay'],
    [{ NUXT_APP_SECRET: 'dev-secret-a-remplacer-en-production-0123456789' }, 'valeur par défaut'],
    [{ NUXT_REDIS_URL: 'redis://:capali_dev_redis@redis:6379' }, 'capali_dev_redis'],
    [{ NUXT_STRIPE_API_BASE: 'http://127.0.0.1:12111' }, 'tests'],
  ])('refuse une configuration dangereuse (%#)', (override, expected) => {
    const problems = validateProductionConfig(loadConfig({ ...productionEnv, ...override }))
    expect(problems.join(' ')).toContain(expected)
  })
})
