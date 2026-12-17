import { createHash } from 'node:crypto'
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import type { AddressInfo } from 'node:net'

/**
 * Faux services tiers pour les tests d'API : Stripe (sessions Checkout), Kkiapay (statut de transaction),
 * Pwned Passwords (API par plage). Les tests pilotent l'état via /__mock/* (marquer une session payée,
 * déclarer une transaction Kkiapay, publier un mot de passe dans une « fuite », simuler une panne).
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

export async function startPaymentMock(): Promise<PaymentMock> {
  const sessions = new Map<string, Session>()
  const kkiapay = new Map<string, { status: string, amount: number }>()
  const pwned = new Set<string>()
  let pwnedDown = false
  let counter = 0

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
      return json(res, 200, session)
    }
    if (url.pathname === '/__mock/kkiapay' && req.method === 'POST') {
      const { transactionId, status, amount } = JSON.parse(body) as { transactionId: string, status: string, amount: number }
      kkiapay.set(transactionId, { status, amount })
      return json(res, 200, {})
    }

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
      }
      sessions.set(id, session)
      return json(res, 200, session)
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
      const { transactionId } = JSON.parse(body || '{}') as { transactionId?: string }
      const transaction = transactionId ? kkiapay.get(transactionId) : undefined
      if (!transaction) return json(res, 404, { status: 'TRANSACTION_NOT_FOUND' })
      return json(res, 200, { transactionId, ...transaction })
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
