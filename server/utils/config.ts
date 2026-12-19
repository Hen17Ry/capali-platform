/**
 * Configuration serveur, lue au démarrage (runtime) et non au build.
 *
 * Chaque valeur se lit d'abord dans sa variable `NUXT_*` (nom canonique, surchargeable au lancement du conteneur),
 * puis dans l'ancien nom (`DATABASE_URL`, `MINIO_ENDPOINT`, …) pour ne pas casser les `.env` existants.
 * Rien n'est figé dans le bundle : l'image Docker ne contient aucun secret.
 */

type EnvSource = Record<string, string | undefined>

export interface AppConfig {
  isProduction: boolean
  appUrl: string
  appSecret: string
  databaseUrl: string
  redisUrl: string
  mongodbUri: string
  email: { resendApiKey: string; from: string; adminNotificationEmail: string }
  s3: { endpoint: string; publicUrl: string; accessKey: string; secretKey: string; bucket: string; region: string }
  /** `apiBase` : uniquement pour les tests (faux service local), interdit en production. */
  stripe: { secretKey: string; webhookSecret: string; apiBase: string }
  /** `webhookSecret` : « hash secret » saisi dans le tableau de bord Kkiapay (onglet Webhook). */
  kkiapay: { publicKey: string; secretKey: string; privateKey: string; webhookSecret: string; sandbox: boolean; apiBase: string }
  /**
   * Connexion avec Google (OpenID Connect). Désactivée tant que `clientId` et `clientSecret` sont vides.
   * `discoveryUrl` : document de découverte ; à ne changer que pour les tests (faux fournisseur local).
   */
  google: { clientId: string; clientSecret: string; discoveryUrl: string }
  trustProxyHops: number
  /** Production avec des paiements fictifs (clé Stripe de test, bac à sable Kkiapay) : préproduction uniquement. */
  allowTestPayments: boolean
  /** `pwnedPasswordsApi` vide : contrôle des mots de passe compromis désactivé. */
  security: { pwnedPasswordsApi: string }
}

function pick(env: EnvSource, ...names: string[]): string {
  for (const name of names) {
    const value = env[name]
    if (value !== undefined && value.trim() !== '') return value.trim()
  }
  return ''
}

function bool(value: string, fallback: boolean): boolean {
  if (!value) return fallback
  return ['1', 'true', 'yes', 'on'].includes(value.toLowerCase())
}

/** Retire le suffixe `/**` hérité de l'ancienne règle de proxy Nitro (`S3_PROXY_TARGET`). */
function normalizeBaseUrl(url: string): string {
  return url.replace(/\/\*\*$/, '').replace(/\/+$/, '')
}

function pwnedPasswordsApi(value: string): string {
  if (['off', 'false', '0', 'no'].includes(value.toLowerCase())) return ''
  return normalizeBaseUrl(value || 'https://api.pwnedpasswords.com')
}

/** Document de découverte OpenID Connect de Google (developers.google.com/identity/openid-connect). */
export const GOOGLE_DISCOVERY_URL = 'https://accounts.google.com/.well-known/openid-configuration'

export function loadConfig(env: EnvSource = process.env): AppConfig {
  const isProduction = env.NODE_ENV === 'production'
  const s3Endpoint = normalizeBaseUrl(pick(env, 'NUXT_S3_ENDPOINT', 'MINIO_ENDPOINT'))
  const s3Bucket = pick(env, 'NUXT_S3_BUCKET', 'MINIO_BUCKET') || 'capali'

  return {
    isProduction,
    appUrl: normalizeBaseUrl(pick(env, 'NUXT_PUBLIC_APP_URL', 'APP_URL') || (isProduction ? '' : 'http://localhost:3000')),
    appSecret: pick(env, 'NUXT_APP_SECRET', 'NUXT_SESSION_PASSWORD'),
    databaseUrl: pick(env, 'NUXT_DATABASE_URL', 'DATABASE_URL'),
    redisUrl: pick(env, 'NUXT_REDIS_URL', 'REDIS_URL') || (isProduction ? '' : 'redis://localhost:6379'),
    mongodbUri: pick(env, 'NUXT_MONGODB_URI', 'MONGODB_URI'),
    email: {
      resendApiKey: pick(env, 'NUXT_RESEND_API_KEY', 'RESEND_API_KEY'),
      from: pick(env, 'NUXT_EMAIL_FROM', 'FROM_EMAIL'),
      adminNotificationEmail: pick(env, 'NUXT_ADMIN_NOTIFICATION_EMAIL', 'ADMIN_NOTIFICATION_EMAIL'),
    },
    s3: {
      endpoint: s3Endpoint,
      // URL interne (non publique) où le proxy `/s3/**` lit les objets : `<endpoint>/<bucket>` par défaut.
      publicUrl: normalizeBaseUrl(pick(env, 'NUXT_S3_PUBLIC_URL', 'S3_PROXY_TARGET'))
        || (s3Endpoint ? `${s3Endpoint}/${s3Bucket}` : ''),
      accessKey: pick(env, 'NUXT_S3_ACCESS_KEY', 'MINIO_ACCESS_KEY'),
      secretKey: pick(env, 'NUXT_S3_SECRET_KEY', 'MINIO_SECRET_KEY'),
      bucket: s3Bucket,
      region: pick(env, 'NUXT_S3_REGION') || 'us-east-1',
    },
    stripe: {
      secretKey: pick(env, 'NUXT_STRIPE_SECRET_KEY', 'STRIPE_SECRET_KEY'),
      webhookSecret: pick(env, 'NUXT_STRIPE_WEBHOOK_SECRET', 'STRIPE_WEBHOOK_SECRET'),
      apiBase: normalizeBaseUrl(pick(env, 'NUXT_STRIPE_API_BASE')),
    },
    kkiapay: {
      publicKey: pick(env, 'NUXT_PUBLIC_KKIAPAY_PUBLIC_KEY', 'KKIAPAY_PUBLIC_KEY'),
      secretKey: pick(env, 'NUXT_KKIAPAY_SECRET_KEY', 'KKIAPAY_SECRET_KEY'),
      privateKey: pick(env, 'NUXT_KKIAPAY_PRIVATE_KEY', 'KKIAPAY_PRIVATE_KEY'),
      webhookSecret: pick(env, 'NUXT_KKIAPAY_WEBHOOK_SECRET', 'KKIAPAY_WEBHOOK_SECRET'),
      // Bac à sable par défaut hors production ; en production il faut le demander explicitement.
      sandbox: bool(pick(env, 'NUXT_PUBLIC_KKIAPAY_SANDBOX', 'KKIAPAY_SANDBOX'), !isProduction),
      apiBase: normalizeBaseUrl(pick(env, 'NUXT_KKIAPAY_API_BASE')),
    },
    google: {
      clientId: pick(env, 'NUXT_GOOGLE_CLIENT_ID'),
      clientSecret: pick(env, 'NUXT_GOOGLE_CLIENT_SECRET'),
      discoveryUrl: pick(env, 'NUXT_GOOGLE_DISCOVERY_URL') || GOOGLE_DISCOVERY_URL,
    },
    trustProxyHops: Math.max(0, Number.parseInt(pick(env, 'NUXT_TRUST_PROXY_HOPS', 'TRUST_PROXY_HOPS') || '0', 10) || 0),
    allowTestPayments: bool(pick(env, 'NUXT_ALLOW_TEST_PAYMENTS'), false),
    security: { pwnedPasswordsApi: pwnedPasswordsApi(pick(env, 'NUXT_PWNED_PASSWORDS_API')) },
  }
}

let cached: AppConfig | null = null

export function getConfig(): AppConfig {
  if (!cached) cached = loadConfig()
  return cached
}

/** Pour les tests uniquement. */
export function resetConfigCache(): void {
  cached = null
}

/** Valeurs par défaut publiées dans le dépôt : interdites en production. */
const KNOWN_DEFAULT_SECRETS = [
  'change-this-in-production',
  'capali_password',
  'capali_minio_password',
  'capali_mongo_password',
  'whsec_placeholder',
  'sk_test_placeholder',
  // Valeurs de .env.example
  'capali_dev_redis',
  'dev-secret-a-remplacer-en-production',
]

/**
 * Liste les problèmes bloquants de configuration pour la production.
 * Retourne un tableau vide si tout est correct.
 */
export function validateProductionConfig(config: AppConfig): string[] {
  const problems: string[] = []
  const required: Array<[string, string]> = [
    ['NUXT_PUBLIC_APP_URL', config.appUrl],
    ['NUXT_APP_SECRET', config.appSecret],
    ['NUXT_DATABASE_URL', config.databaseUrl],
    ['NUXT_REDIS_URL', config.redisUrl],
    ['NUXT_MONGODB_URI', config.mongodbUri],
    ['NUXT_RESEND_API_KEY', config.email.resendApiKey],
    ['NUXT_EMAIL_FROM', config.email.from],
    ['NUXT_S3_ENDPOINT', config.s3.endpoint],
    ['NUXT_S3_ACCESS_KEY', config.s3.accessKey],
    ['NUXT_S3_SECRET_KEY', config.s3.secretKey],
  ]
  for (const [name, value] of required) {
    if (!value) problems.push(`${name} est obligatoire.`)
  }

  if (config.appUrl && !config.appUrl.startsWith('https://')) {
    problems.push('NUXT_PUBLIC_APP_URL doit être en https:// en production.')
  }
  if (config.appSecret && config.appSecret.length < 32) {
    problems.push('NUXT_APP_SECRET doit contenir au moins 32 caractères (openssl rand -hex 32).')
  }
  if (config.stripe.secretKey && !config.stripe.webhookSecret.startsWith('whsec_')) {
    problems.push('NUXT_STRIPE_WEBHOOK_SECRET (whsec_…) est obligatoire quand Stripe est activé.')
  }
  const kkiapayKeys = [config.kkiapay.publicKey, config.kkiapay.secretKey, config.kkiapay.privateKey]
  if (kkiapayKeys.some(Boolean) && !kkiapayKeys.every(Boolean)) {
    problems.push('Kkiapay : NUXT_PUBLIC_KKIAPAY_PUBLIC_KEY, NUXT_KKIAPAY_SECRET_KEY et NUXT_KKIAPAY_PRIVATE_KEY vont ensemble.')
  }
  // Sans webhook, un paiement Mobile Money n'est confirmé que si le navigateur revient sur le site : Mobile Money
  // n'est pas activé en production tant que le webhook (et donc le rapprochement automatique) n'est pas configuré.
  if (kkiapayKeys.some(Boolean) && config.kkiapay.webhookSecret.length < 16) {
    problems.push('NUXT_KKIAPAY_WEBHOOK_SECRET (16 caractères minimum, « hash secret » du webhook Kkiapay) est obligatoire quand Kkiapay est activé.')
  }

  // Paiements fictifs : une carte de test ou une transaction du bac à sable validerait un vrai billet ou un don.
  if (!config.allowTestPayments) {
    if (config.stripe.secretKey.startsWith('sk_test_')) {
      problems.push('NUXT_STRIPE_SECRET_KEY est une clé de test (sk_test_…) : utilisez la clé live (ou NUXT_ALLOW_TEST_PAYMENTS=true en préproduction).')
    }
    if (config.kkiapay.publicKey && config.kkiapay.sandbox) {
      problems.push('NUXT_PUBLIC_KKIAPAY_SANDBOX=true : le bac à sable Kkiapay est interdit en production (ou NUXT_ALLOW_TEST_PAYMENTS=true en préproduction).')
    }
  }

  if (Boolean(config.google.clientId) !== Boolean(config.google.clientSecret)) {
    problems.push('Google : NUXT_GOOGLE_CLIENT_ID et NUXT_GOOGLE_CLIENT_SECRET vont ensemble (ou laissez-les vides pour désactiver la connexion Google).')
  }
  if (config.google.clientId && !config.google.clientId.endsWith('.apps.googleusercontent.com')) {
    problems.push('NUXT_GOOGLE_CLIENT_ID doit être un identifiant de client OAuth Google (…apps.googleusercontent.com).')
  }
  if (config.google.discoveryUrl !== GOOGLE_DISCOVERY_URL) {
    problems.push('NUXT_GOOGLE_DISCOVERY_URL sert aux tests : ne la définissez pas en production.')
  }

  if (config.stripe.apiBase || config.kkiapay.apiBase) {
    problems.push('NUXT_STRIPE_API_BASE et NUXT_KKIAPAY_API_BASE servent aux tests : ne les définissez pas en production.')
  }

  const secrets = [
    config.appSecret, config.databaseUrl, config.redisUrl, config.mongodbUri,
    config.s3.accessKey, config.s3.secretKey, config.stripe.webhookSecret, config.kkiapay.webhookSecret,
    config.google.clientSecret,
  ].join(' ')
  for (const value of KNOWN_DEFAULT_SECRETS) {
    if (secrets.includes(value)) problems.push(`Une variable contient la valeur par défaut publique « ${value} ».`)
  }
  if (config.redisUrl && !/^rediss?:\/\/[^@]*:[^@]+@/.test(config.redisUrl)) {
    problems.push('NUXT_REDIS_URL doit inclure un mot de passe (redis://:motdepasse@hote:6379).')
  }

  return problems
}

export function isStripeEnabled(): boolean {
  return Boolean(getConfig().stripe.secretKey)
}

export function isKkiapayEnabled(): boolean {
  const { publicKey, secretKey, privateKey } = getConfig().kkiapay
  return Boolean(publicKey && secretKey && privateKey)
}
