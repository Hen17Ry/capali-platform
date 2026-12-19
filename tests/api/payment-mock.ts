import { createHash } from 'node:crypto'
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import type { AddressInfo } from 'node:net'
import { exportJWK, generateKeyPair, SignJWT } from 'jose'

/**
 * Faux services tiers pour les tests d'API : Stripe (sessions Checkout, charges, remboursements), Kkiapay (statut
 * de transaction), Pwned Passwords (API par plage), Google (OpenID Connect : découverte, clés, échange du code). Les tests pilotent l'état via /__mock/* (marquer une session
 * payée, rembourser, déclarer une transaction Kkiapay, ralentir ou couper un service). Aucun paiement réel.
 */
interface Session {
  id: string
  object: 'checkout.session'
  status: 'open' | 'complete' | 'expired'
  payment_status: 'unpaid' | 'paid'
  amount_total: number
  currency: string
  metadata: Record<string, string>
  client_reference_id: string | null
  customer_email: string | null
  success_url: string
  cancel_url: string
  url: string
  expires_at: number
  payment_intent: string | null
}

interface Charge {
  id: string
  object: 'charge'
  amount: number
  amount_refunded: number
  refunded: boolean
  currency: string
  payment_intent: string
}

interface KkiapayTx {
  status: string
  amount: number
  partnerId?: string
  failureCode?: string
  client?: { email?: string }
  /** Latence simulée de l'API de vérification (ms). */
  delayMs?: number
}

export interface PaymentMock {
  url: string
  close: () => Promise<void>
}

function readBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    let data = ''
    req.on('data', (chunk) => { data += chunk })
    req.on('end', () => resolve(data))
    req.on('error', reject)
  })
}

/** Décode le corps form-urlencoded de Stripe (`metadata[donationId]=…`, `line_items[0][price_data][unit_amount]=…`). */
function parseStripeForm(body: string): Record<string, string> {
  return Object.fromEntries(new URLSearchParams(body).entries())
}

function json(res: ServerResponse, status: number, payload: unknown) {
  res.writeHead(status, { 'content-type': 'application/json' })
  res.end(JSON.stringify(payload))
}

/** Identifiants OAuth Google fictifs du serveur de test (aucun identifiant réel). */
export const GOOGLE_TEST_CLIENT = {
  id: 'capali-tests.apps.googleusercontent.com',
  secret: 'google-client-secret-tests',
}

interface GoogleCode {
  claims: Record<string, unknown>
  codeChallenge?: string
  /** Signe le jeton avec une clé inconnue de la JWKS publiée (jeton falsifié). */
  forge?: boolean
}

export async function startPaymentMock(): Promise<PaymentMock> {
  // Google : clé de signature publiée dans la JWKS, et clé « pirate » absente de la JWKS.
  const googleKey = await generateKeyPair('RS256', { extractable: true })
  const rogueKey = await generateKeyPair('RS256', { extractable: true })
  const googleJwk = { ...(await exportJWK(googleKey.publicKey)), kid: 'mock-google-1', alg: 'RS256', use: 'sig' }
  const googleCodes = new Map<string, GoogleCode>()
  const sessions = new Map<string, Session>()
  const kkiapay = new Map<string, KkiapayTx>()
  const kkiapayCalls = new Map<string, number>()
  let kkiapayDown = false
  const charges = new Map<string, Charge>()
  const pwned = new Set<string>()
  let pwnedDown = false
  let counter = 0
  const resendSent: Array<{ id: string, to: string[], subject: string, idempotencyKey: string | null }> = []
  const resendFailures: Array<{ status: number, name: string }> = []
  const resendKeys = new Map<string, string>()

  const server: Server = createServer(async (req, res) => {
    const url = new URL(req.url ?? '/', 'http://mock')
    const body = await readBody(req)

    // ─── Pilotage par les tests ───
    if (url.pathname === '/__mock/sessions' && req.method === 'GET') return json(res, 200, [...sessions.values()])
    const pay = url.pathname.match(/^\/__mock\/sessions\/([\w-]+)\/pay$/)
    if (pay && req.method === 'POST') {
      const session = sessions.get(pay[1]!)
      if (!session) return json(res, 404, {})
      session.status = 'complete'
      session.payment_status = 'paid'
      // Permet de simuler un montant payé différent de celui attendu.
      const override = body ? JSON.parse(body) as { amount_total?: number } : {}
      if (override.amount_total !== undefined) session.amount_total = override.amount_total
      const suffix = session.id.slice(-12)
      session.payment_intent = `pi_mock${suffix}`
      charges.set(`ch_mock${suffix}`, {
        id: `ch_mock${suffix}`,
        object: 'charge',
        amount: session.amount_total,
        amount_refunded: 0,
        refunded: false,
        currency: session.currency,
        payment_intent: session.payment_intent,
      })
      return json(res, 200, session)
    }
    const expire = url.pathname.match(/^\/__mock\/sessions\/([\w-]+)\/expire$/)
    if (expire && req.method === 'POST') {
      const session = sessions.get(expire[1]!)
      if (!session) return json(res, 404, {})
      session.status = 'expired'
      return json(res, 200, session)
    }
    // Remboursement émis « depuis le tableau de bord » : montant remboursé cumulé (0 = remboursement annulé).
    const refund = url.pathname.match(/^\/__mock\/charges\/([\w-]+)\/refund$/)
    if (refund && req.method === 'POST') {
      const charge = charges.get(refund[1]!)
      if (!charge) return json(res, 404, {})
      const { amountRefunded } = JSON.parse(body) as { amountRefunded: number }
      charge.amount_refunded = amountRefunded
      charge.refunded = amountRefunded >= charge.amount
      return json(res, 200, charge)
    }
    if (url.pathname === '/__mock/kkiapay' && req.method === 'POST') {
      const { transactionId, ...transaction } = JSON.parse(body) as { transactionId: string } & KkiapayTx
      kkiapay.set(transactionId, transaction)
      return json(res, 200, {})
    }
    if (url.pathname === '/__mock/kkiapay/outage' && req.method === 'POST') {
      kkiapayDown = (JSON.parse(body) as { down: boolean }).down
      return json(res, 200, {})
    }
    const calls = url.pathname.match(/^\/__mock\/kkiapay\/calls\/([\w-]+)$/)
    if (calls && req.method === 'GET') return json(res, 200, { calls: kkiapayCalls.get(calls[1]!) ?? 0 })

    if (url.pathname === '/__mock/pwned' && req.method === 'POST') {
      const { passwords = [], down } = JSON.parse(body || '{}') as { passwords?: string[], down?: boolean }
      for (const password of passwords) pwned.add(createHash('sha1').update(password).digest('hex').toUpperCase())
      if (down !== undefined) pwnedDown = down
      return json(res, 200, {})
    }

    // ─── Pwned Passwords (k-anonymat) ───
    const range = url.pathname.match(/^\/pwned\/range\/([0-9A-F]{5})$/)
    if (range && req.method === 'GET') {
      if (pwnedDown) return json(res, 503, {})
      const lines = [...pwned].filter(hash => hash.startsWith(range[1]!)).map(hash => `${hash.slice(5)}:42`)
      lines.push('00000000000000000000000000000000000:0') // ligne de remplissage
      res.writeHead(200, { 'content-type': 'text/plain' })
      return res.end(lines.join('\r\n'))
    }

    // ─── API Stripe ───
    if (url.pathname === '/v1/checkout/sessions' && req.method === 'POST') {
      const form = parseStripeForm(body)
      const metadata: Record<string, string> = {}
      let amount = 0
      for (const [key, value] of Object.entries(form)) {
        const meta = key.match(/^metadata\[(.+)\]$/)
        if (meta) metadata[meta[1]!] = value
        if (/^line_items\[\d+\]\[price_data\]\[unit_amount\]$/.test(key)) amount += Number(value)
      }
      const id = `cs_test_mock${String(++counter).padStart(12, '0')}`
      const session: Session = {
        id,
        object: 'checkout.session',
        status: 'open',
        payment_status: 'unpaid',
        amount_total: amount,
        currency: form['line_items[0][price_data][currency]'] ?? 'eur',
        metadata,
        client_reference_id: form.client_reference_id ?? null,
        customer_email: form.customer_email ?? null,
        success_url: form.success_url ?? '',
        cancel_url: form.cancel_url ?? '',
        url: `https://checkout.stripe.test/pay/${id}`,
        expires_at: Number(form.expires_at ?? 0),
        payment_intent: null,
      }
      sessions.set(id, session)
      return json(res, 200, session)
    }
    if (url.pathname === '/v1/checkout/sessions' && req.method === 'GET') {
      const paymentIntent = url.searchParams.get('payment_intent')
      const data = [...sessions.values()].filter(session => !paymentIntent || session.payment_intent === paymentIntent)
      return json(res, 200, { object: 'list', data, has_more: false, url: '/v1/checkout/sessions' })
    }
    const charge = url.pathname.match(/^\/v1\/charges\/([\w-]+)$/)
    if (charge && req.method === 'GET') {
      const found = charges.get(charge[1]!)
      if (!found) return json(res, 404, { error: { type: 'invalid_request_error', message: 'No such charge' } })
      return json(res, 200, found)
    }
    const intent = url.pathname.match(/^\/v1\/payment_intents\/([\w-]+)$/)
    if (intent && req.method === 'GET') {
      const found = [...charges.values()].find(entry => entry.payment_intent === intent[1])
      if (!found) return json(res, 404, { error: { type: 'invalid_request_error', message: 'No such payment_intent' } })
      return json(res, 200, { id: intent[1], object: 'payment_intent', latest_charge: found.id, status: 'succeeded' })
    }
    const retrieve = url.pathname.match(/^\/v1\/checkout\/sessions\/([\w-]+)(\/expire)?$/)
    if (retrieve) {
      const session = sessions.get(retrieve[1]!)
      if (!session) return json(res, 404, { error: { type: 'invalid_request_error', message: 'No such checkout.session' } })
      if (retrieve[2] && req.method === 'POST') session.status = 'expired'
      return json(res, 200, session)
    }

    // ─── API Kkiapay ───
    if (url.pathname === '/api/v1/transactions/status' && req.method === 'POST') {
      if (req.headers['x-private-key'] === undefined) return json(res, 401, { status: 'UNAUTHORIZED' })
      if (kkiapayDown) return json(res, 503, { status: 'SERVICE_UNAVAILABLE' })
      const { transactionId } = JSON.parse(body || '{}') as { transactionId?: string }
      if (transactionId) kkiapayCalls.set(transactionId, (kkiapayCalls.get(transactionId) ?? 0) + 1)
      const transaction = transactionId ? kkiapay.get(transactionId) : undefined
      if (!transaction) return json(res, 404, { status: 'TRANSACTION_NOT_FOUND' })
      const { delayMs, ...visible } = transaction
      if (delayMs) await new Promise(resolve => setTimeout(resolve, delayMs))
      return json(res, 200, { transactionId, fees: 0, ...visible })
    }

    // ─── Google OpenID Connect (https://developers.google.com/identity/openid-connect/openid-connect) ───
    if (url.pathname === '/__mock/google/codes' && req.method === 'POST') {
      const { code, ...entry } = JSON.parse(body) as GoogleCode & { code: string }
      googleCodes.set(code, entry)
      return json(res, 200, {})
    }
    if (url.pathname === '/google/.well-known/openid-configuration') {
      const base = `http://${req.headers.host}/google`
      return json(res, 200, {
        issuer: 'https://accounts.google.com',
        authorization_endpoint: `${base}/auth`,
        token_endpoint: `${base}/token`,
        jwks_uri: `${base}/certs`,
        code_challenge_methods_supported: ['plain', 'S256'],
        id_token_signing_alg_values_supported: ['RS256'],
      })
    }
    if (url.pathname === '/google/certs') return json(res, 200, { keys: [googleJwk] })
    if (url.pathname === '/google/token' && req.method === 'POST') {
      const form = new URLSearchParams(body)
      const entry = googleCodes.get(form.get('code') ?? '')
      googleCodes.delete(form.get('code') ?? '')
      if (!entry) return json(res, 400, { error: 'invalid_grant' })
      if (form.get('client_id') !== GOOGLE_TEST_CLIENT.id || form.get('client_secret') !== GOOGLE_TEST_CLIENT.secret) {
        return json(res, 401, { error: 'invalid_client' })
      }
      if (form.get('grant_type') !== 'authorization_code' || !form.get('redirect_uri')) return json(res, 400, { error: 'invalid_request' })
      // PKCE : le vérificateur doit correspondre au défi envoyé dans l'URL d'autorisation.
      if (entry.codeChallenge) {
        const challenge = createHash('sha256').update(form.get('code_verifier') ?? '').digest('base64url')
        if (challenge !== entry.codeChallenge) return json(res, 400, { error: 'invalid_grant', error_description: 'code_verifier' })
      }
      const now = Math.floor(Date.now() / 1000)
      const idToken = await new SignJWT({ iss: 'https://accounts.google.com', aud: GOOGLE_TEST_CLIENT.id, azp: GOOGLE_TEST_CLIENT.id, iat: now, exp: now + 3600, ...entry.claims })
        .setProtectedHeader({ alg: 'RS256', kid: 'mock-google-1', typ: 'JWT' })
        .sign(entry.forge ? rogueKey.privateKey : googleKey.privateKey)
      return json(res, 200, { access_token: 'ya29.mock', expires_in: 3599, token_type: 'Bearer', scope: 'openid email profile', id_token: idToken })
    }

    // ─── API Resend (https://resend.com/docs/api-reference/emails/send-email) ───
    // Clé d'idempotence : même clé, même réponse, sans nouvel envoi. Pannes injectables par les tests.
    if (url.pathname === '/__mock/resend' && req.method === 'GET') return json(res, 200, resendSent)
    if (url.pathname === '/__mock/resend/failures' && req.method === 'POST') {
      resendFailures.push(...(JSON.parse(body) as Array<{ status: number, name: string }>))
      return json(res, 200, {})
    }
    if (url.pathname === '/__mock/resend/accepted' && req.method === 'POST') {
      // Simule un envoi déjà accepté par Resend avant un arrêt du serveur (réponse jamais reçue).
      const { idempotencyKey } = JSON.parse(body) as { idempotencyKey: string }
      resendKeys.set(idempotencyKey, `re_mock_${++counter}`)
      return json(res, 200, {})
    }
    if (url.pathname === '/emails' && req.method === 'POST') {
      if (!String(req.headers.authorization ?? '').startsWith('Bearer ')) return json(res, 401, { statusCode: 401, name: 'missing_api_key', message: 'Missing API key' })
      const failure = resendFailures.shift()
      if (failure) return json(res, failure.status, { statusCode: failure.status, name: failure.name, message: 'Erreur simulée' })
      const key = req.headers['idempotency-key'] as string | undefined
      if (key && resendKeys.has(key)) return json(res, 200, { id: resendKeys.get(key) })
      const id = `re_mock_${++counter}`
      if (key) resendKeys.set(key, id)
      const email = JSON.parse(body) as { to: string[], subject: string }
      resendSent.push({ id, to: email.to, subject: email.subject, idempotencyKey: key ?? null })
      return json(res, 200, { id })
    }

    json(res, 404, { error: `route simulée inconnue : ${req.method} ${url.pathname}` })
  })

  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
  const { port } = server.address() as AddressInfo
  return {
    url: `http://127.0.0.1:${port}`,
    close: () => new Promise(resolve => server.close(() => resolve())),
  }
}
