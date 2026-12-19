import crypto from 'node:crypto'
import { BASE_URL } from './env'

export interface ApiResponse<T = any> {
  status: number
  headers: Headers
  body: T
}

/**
 * Client HTTP de test : un « navigateur » avec ses cookies, son jeton CSRF et sa propre adresse IP
 * (X-Forwarded-For, lu car le serveur de test fait confiance à un proxy).
 */
export class ApiClient {
  readonly ip: string
  private cookies = new Map<string, string>()

  /** `baseUrl` : autre instance du serveur (tests/api/secondary-server.ts) ; `ip` : adresse imposée (IPv6…). */
  constructor(readonly baseUrl: string = BASE_URL, options: { ip?: string } = {}) {
    // IP aléatoire (10.x.x.x) : chaque fichier de test repart de zéro, alors que les compteurs Redis persistent.
    const [a, b, c] = crypto.randomBytes(3)
    this.ip = options.ip ?? `10.${a}.${b}.${c}`
    // Double cookie CSRF : le serveur n'exige que l'égalité cookie / en-tête.
    this.cookies.set('capali_csrf', crypto.randomBytes(32).toString('base64url'))
  }

  get csrfToken(): string {
    return this.cookies.get('capali_csrf') ?? ''
  }

  cookie(name: string): string | undefined {
    return this.cookies.get(name)
  }

  setCookie(name: string, value: string | null) {
    if (value === null) this.cookies.delete(name)
    else this.cookies.set(name, value)
  }

  private storeCookies(headers: Headers) {
    for (const line of headers.getSetCookie()) {
      const [pair, ...attributes] = line.split(';')
      const index = pair!.indexOf('=')
      const name = pair!.slice(0, index).trim()
      const value = pair!.slice(index + 1).trim()
      const expired = attributes.some(attribute => /^\s*max-age=0\s*$/i.test(attribute)) || value === ''
      if (expired) this.cookies.delete(name)
      else this.cookies.set(name, value)
    }
  }

  async request<T = any>(method: string, path: string, options: {
    body?: unknown
    form?: FormData
    headers?: Record<string, string>
    csrf?: boolean
    redirect?: RequestRedirect
  } = {}): Promise<ApiResponse<T>> {
    const headers: Record<string, string> = {
      'x-forwarded-for': this.ip,
      'origin': BASE_URL,
      'accept': 'application/json',
      ...(this.cookies.size ? { cookie: [...this.cookies].map(([name, value]) => `${name}=${value}`).join('; ') } : {}),
      ...(options.csrf === false ? {} : { 'x-csrf-token': this.csrfToken }),
      ...(options.body !== undefined ? { 'content-type': 'application/json' } : {}),
      ...options.headers,
    }
    const response = await fetch(`${this.baseUrl}${path}`, {
      method,
      headers,
      body: options.form ?? (options.body !== undefined ? JSON.stringify(options.body) : undefined),
      redirect: options.redirect ?? 'manual',
    })
    this.storeCookies(response.headers)
    const text = await response.text()
    let body: unknown = text
    if ((response.headers.get('content-type') ?? '').includes('json') && text) body = JSON.parse(text)
    return { status: response.status, headers: response.headers, body: body as T }
  }

  get<T = any>(path: string, options?: Parameters<ApiClient['request']>[2]) {
    return this.request<T>('GET', path, options)
  }

  post<T = any>(path: string, body?: unknown, options?: Parameters<ApiClient['request']>[2]) {
    return this.request<T>('POST', path, { ...options, body: body ?? {} })
  }

  patch<T = any>(path: string, body?: unknown, options?: Parameters<ApiClient['request']>[2]) {
    return this.request<T>('PATCH', path, { ...options, body: body ?? {} })
  }

  put<T = any>(path: string, body?: unknown, options?: Parameters<ApiClient['request']>[2]) {
    return this.request<T>('PUT', path, { ...options, body: body ?? {} })
  }

  delete<T = any>(path: string, options?: Parameters<ApiClient['request']>[2]) {
    return this.request<T>('DELETE', path, options)
  }

  async login(email: string, password = 'motdepasse123') {
    const response = await this.post('/api/auth/login', { email, password })
    if (response.status !== 200) throw new Error(`Connexion impossible pour ${email} : ${response.status} ${JSON.stringify(response.body)}`)
    return response
  }
}
