/**
 * Paramètres des tests d'API : services de docker-compose.test.yml (ports locaux dédiés) et serveur de test.
 * Rien ici n'est un secret réel.
 */
export const TEST_PORT = Number(process.env.CAPALI_TEST_PORT ?? 3300)
export const BASE_URL = `http://127.0.0.1:${TEST_PORT}`

export const TEST_ENV = {
  databaseUrl: process.env.CAPALI_TEST_DATABASE_URL ?? 'postgres://capali_test:capali_test@127.0.0.1:25432/capali_test',
  redisUrl: process.env.CAPALI_TEST_REDIS_URL ?? 'redis://:capali_test@127.0.0.1:26379',
  mongoUri: process.env.CAPALI_TEST_MONGODB_URI ?? 'mongodb://capali_test:capali_test@127.0.0.1:27117/capali_forum_test?authSource=admin',
  s3Endpoint: process.env.CAPALI_TEST_S3_ENDPOINT ?? 'http://127.0.0.1:29000',
  s3Bucket: 'capali-test',
  appSecret: 'test-secret-0123456789abcdefghijklmnopqrstuvwxyz-0123456789',
  stripeSecretKey: 'sk_test_capali_api_tests',
  stripeWebhookSecret: 'whsec_capali_api_tests',
  kkiapay: { publicKey: 'pk_test_capali', secretKey: 'sk_test_capali', privateKey: 'pv_test_capali', webhookSecret: 'kkiapay-webhook-secret-tests' },
}

/** Variables passées au serveur testé (build de production lancé en mode test). */
export function serverEnv(paymentMockUrl: string): Record<string, string> {
  return {
    NODE_ENV: 'test',
    HOST: '127.0.0.1',
    PORT: String(TEST_PORT),
    NUXT_PUBLIC_APP_URL: BASE_URL,
    NUXT_APP_SECRET: TEST_ENV.appSecret,
    NUXT_DATABASE_URL: TEST_ENV.databaseUrl,
    NUXT_REDIS_URL: TEST_ENV.redisUrl,
    NUXT_MONGODB_URI: TEST_ENV.mongoUri,
    NUXT_S3_ENDPOINT: TEST_ENV.s3Endpoint,
    NUXT_S3_BUCKET: TEST_ENV.s3Bucket,
    NUXT_S3_ACCESS_KEY: 'test',
    NUXT_S3_SECRET_KEY: 'test',
    NUXT_EMAIL_FROM: 'CAP ALI <no-reply@capali.test>',
    NUXT_ADMIN_NOTIFICATION_EMAIL: 'equipe@capali.test',
    NUXT_STRIPE_SECRET_KEY: TEST_ENV.stripeSecretKey,
    NUXT_STRIPE_WEBHOOK_SECRET: TEST_ENV.stripeWebhookSecret,
    NUXT_STRIPE_API_BASE: paymentMockUrl,
    NUXT_PUBLIC_KKIAPAY_PUBLIC_KEY: TEST_ENV.kkiapay.publicKey,
    NUXT_KKIAPAY_SECRET_KEY: TEST_ENV.kkiapay.secretKey,
    NUXT_KKIAPAY_PRIVATE_KEY: TEST_ENV.kkiapay.privateKey,
    NUXT_KKIAPAY_WEBHOOK_SECRET: TEST_ENV.kkiapay.webhookSecret,
    NUXT_KKIAPAY_API_BASE: paymentMockUrl,
    NUXT_PWNED_PASSWORDS_API: `${paymentMockUrl}/pwned`,
    // Google OAuth : identifiants fictifs, fournisseur simulé (tests/api/payment-mock.ts).
    NUXT_GOOGLE_CLIENT_ID: 'capali-tests.apps.googleusercontent.com',
    NUXT_GOOGLE_CLIENT_SECRET: 'google-client-secret-tests',
    NUXT_GOOGLE_DISCOVERY_URL: `${paymentMockUrl}/google/.well-known/openid-configuration`,
    // Chaque client de test se présente avec sa propre IP (X-Forwarded-For) : les limites de débit restent actives.
    NUXT_TRUST_PROXY_HOPS: '1',
    NUXT_DISABLE_CRON: 'true',
    NUXT_LOG_LEVEL: 'warn',
  }
}
