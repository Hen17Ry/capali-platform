import crypto from 'node:crypto'
import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from 'jose'
import { deleteCookie, getCookie, setCookie, type H3Event } from 'h3'
import { getConfig } from './config'
import { logger } from './logger'
import { getRedis } from './redis'
import { cookieIsSecure } from './session'
import { generateToken, hashToken } from './tokens'

/**
 * Connexion avec Google : OpenID Connect, flux « authorization code » côté serveur (client confidentiel), avec `state`
 * (lié au navigateur par un cookie), `nonce` et PKCE (S256). Le jeton d'identité est vérifié avec `jose` : signature
 * (clés publiées par Google), émetteur, audience, expiration et nonce. Le membre est identifié par `sub`, jamais par
 * son adresse. Aucun jeton Google n'est conservé. Documentation : docs/qa/GOOGLE_OAUTH.md.
 */

/** Émetteurs admis par Google pour ses jetons d'identité (documentation « Validate an ID token »). */
export const GOOGLE_ISSUERS = ['https://accounts.google.com', 'accounts.google.com']
export const GOOGLE_SCOPES = 'openid email profile'
export const GOOGLE_CALLBACK_PATH = '/api/auth/google/callback'

const FLOW_TTL_SECONDS = 10 * 60
const SIGNUP_TTL_SECONDS = 15 * 60
const FLOW_COOKIE = 'capali_oauth'
const SIGNUP_COOKIE = 'capali_oauth_signup'
const HTTP_TIMEOUT_MS = 10_000

export type GoogleFlowMode = 'login' | 'link'

export interface StoredFlow {
  mode: GoogleFlowMode
  nonce: string
  codeVerifier: string
  binding: string
  next: string
  remember: boolean
  userId?: string
  sessionId?: string
}

export interface GoogleIdentity {
  sub: string
  email: string
  emailVerified: boolean
  name: string
}

export interface PendingGoogleSignup extends GoogleIdentity {
  remember: boolean
  next: string
}

export class GoogleAuthError extends Error {
  constructor(readonly reason: 'cancelled' | 'state' | 'provider' | 'token' | 'unverified_email', message: string) {
    super(message)
  }
}

export function isGoogleAuthEnabled(): boolean {
  const { clientId, clientSecret } = getConfig().google
  return Boolean(clientId && clientSecret)
}

export function googleRedirectUri(): string {
  return `${getConfig().appUrl}${GOOGLE_CALLBACK_PATH}`
}

/**
 * Chemin de retour après connexion : chemin interne uniquement (pas de redirection ouverte). Refusés : URL absolue,
 * `//hôte`, barre oblique inverse, caractères de contrôle, et les routes d'authentification elles-mêmes.
 */
export function safeNextPath(value: unknown, fallback = '/dashboard'): string {
  if (typeof value !== 'string' || value.length > 300) return fallback
  // eslint-disable-next-line no-control-regex
  if (!value.startsWith('/') || value.startsWith('//') || value.includes('\\') || /[\u0000-\u001F\u007F]/.test(value)) return fallback
  if (value.startsWith('/api/') || value.startsWith('/auth/')) return fallback
  return value
}

/**
 * Chemin de l'interface dans la langue du visiteur (cookie `i18n_redirected` posé par le sélecteur de langue) :
 * le français est sans préfixe, l'anglais sous /en.
 */
export function localizedPath(event: H3Event, path: string): string {
  if (getCookie(event, 'i18n_redirected') !== 'en' || path === '/en' || path.startsWith('/en/')) return path
  return path === '/' ? '/en' : `/en${path}`
}

// ─── Découverte et clés publiques ─────────────────────────────────────────

interface Discovery {
  issuer: string
  authorization_endpoint: string
  token_endpoint: string
  jwks_uri: string
}

let discoveryCache: { value: Discovery, expiresAt: number, url: string } | null = null
let jwksCache: { url: string, keys: JWTVerifyGetKey } | null = null

async function fetchJson(url: string, init?: RequestInit): Promise<unknown> {
  let response: Response
  try {
    response = await fetch(url, { ...init, signal: AbortSignal.timeout(HTTP_TIMEOUT_MS) })
  }
  catch {
    throw new GoogleAuthError('provider', 'Google est injoignable.')
  }
  const body = await response.json().catch(() => null)
  if (!response.ok) {
    const error = (body as { error?: string } | null)?.error ?? `HTTP ${response.status}`
    throw new GoogleAuthError('provider', `Réponse de Google en erreur (${String(error).slice(0, 60)}).`)
  }
  return body
}

/** Document de découverte (mis en cache une heure) : URL des points d'accès et des clés publiques. */
export async function getGoogleDiscovery(): Promise<Discovery> {
  const url = getConfig().google.discoveryUrl
  if (discoveryCache && discoveryCache.url === url && discoveryCache.expiresAt > Date.now()) return discoveryCache.value
  const doc = await fetchJson(url) as Partial<Discovery> | null
  if (!doc?.authorization_endpoint || !doc.token_endpoint || !doc.jwks_uri || !doc.issuer) {
    throw new GoogleAuthError('provider', 'Document de découverte Google incomplet.')
  }
  discoveryCache = { value: doc as Discovery, expiresAt: Date.now() + 3600_000, url }
  return discoveryCache.value
}

function jwks(url: string): JWTVerifyGetKey {
  // createRemoteJWKSet garde les clés en cache et les recharge quand Google les fait tourner (identifiant inconnu).
  if (!jwksCache || jwksCache.url !== url) jwksCache = { url, keys: createRemoteJWKSet(new URL(url), { timeoutDuration: HTTP_TIMEOUT_MS }) }
  return jwksCache.keys
}

// ─── Début du parcours ─────────────────────────────────────────────────────

const flowKey = (state: string) => `oauth:google:flow:${hashToken(state)}`
const signupKey = (token: string) => `oauth:google:signup:${hashToken(token)}`

function pkceChallenge(verifier: string): string {
  return crypto.createHash('sha256').update(verifier).digest('base64url')
}

function cookieOptions(path: string, maxAge: number) {
  // SameSite=Lax : le cookie doit accompagner le retour depuis Google (navigation de premier niveau en GET).
  return { httpOnly: true, secure: cookieIsSecure(), sameSite: 'lax' as const, path, maxAge }
}

/**
 * Prépare la redirection vers Google : `state` (usage unique, 10 minutes) mémorisé dans Redis avec le nonce, le
 * vérificateur PKCE et une empreinte du cookie qui lie le parcours à ce navigateur (protection contre la connexion
 * forcée : un lien de retour intercepté ne fonctionne pas dans un autre navigateur).
 */
export async function startGoogleFlow(event: H3Event, options: { mode: GoogleFlowMode, next?: string, remember?: boolean, userId?: string, sessionId?: string }): Promise<string> {
  const { clientId } = getConfig().google
  const discovery = await getGoogleDiscovery()
  const state = generateToken(32)
  const nonce = generateToken(32)
  const codeVerifier = generateToken(48)
  const binding = generateToken(32)

  const flow: StoredFlow = {
    mode: options.mode,
    nonce,
    codeVerifier,
    binding: hashToken(binding),
    next: safeNextPath(options.next, options.mode === 'link' ? '/dashboard/profile' : '/dashboard'),
    remember: Boolean(options.remember),
    ...(options.userId ? { userId: options.userId, sessionId: options.sessionId } : {}),
  }
  await getRedis().set(flowKey(state), JSON.stringify(flow), 'EX', FLOW_TTL_SECONDS)
  setCookie(event, FLOW_COOKIE, binding, cookieOptions('/api/auth/google', FLOW_TTL_SECONDS))

  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: googleRedirectUri(),
    response_type: 'code',
    scope: GOOGLE_SCOPES,
    state,
    nonce,
    code_challenge: pkceChallenge(codeVerifier),
    code_challenge_method: 'S256',
    prompt: 'select_account',
  })
  return `${discovery.authorization_endpoint}?${params}`
}

// ─── Retour de Google ──────────────────────────────────────────────────────

/** Relit et consomme (usage unique) le parcours correspondant à `state`, après contrôle du cookie du navigateur. */
export async function consumeGoogleFlow(event: H3Event, state: unknown): Promise<StoredFlow> {
  const binding = getCookie(event, FLOW_COOKIE)
  deleteCookie(event, FLOW_COOKIE, cookieOptions('/api/auth/google', 0))
  if (typeof state !== 'string' || state.length < 20 || state.length > 100) {
    throw new GoogleAuthError('state', 'Parcours de connexion Google invalide ou expiré.')
  }
  const raw = await getRedis().getdel(flowKey(state))
  if (!raw || !binding) throw new GoogleAuthError('state', 'Parcours de connexion Google invalide ou expiré.')
  const flow = JSON.parse(raw) as StoredFlow
  const expected = Buffer.from(flow.binding)
  const received = Buffer.from(hashToken(binding))
  if (expected.length !== received.length || !crypto.timingSafeEqual(expected, received)) {
    throw new GoogleAuthError('state', 'Parcours de connexion Google ouvert dans un autre navigateur.')
  }
  return flow
}

/**
 * Échange le code contre les jetons (requête de serveur à serveur, avec le vérificateur PKCE) puis vérifie le jeton
 * d'identité. Seules les informations d'identité sont gardées ; le jeton d'accès est ignoré et jamais stocké.
 */
export async function exchangeGoogleCode(code: unknown, flow: StoredFlow): Promise<GoogleIdentity> {
  if (typeof code !== 'string' || code.length === 0 || code.length > 2048) {
    throw new GoogleAuthError('provider', 'Code d\'autorisation Google absent.')
  }
  const { clientId, clientSecret } = getConfig().google
  const discovery = await getGoogleDiscovery()
  const tokens = await fetchJson(discovery.token_endpoint, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded', 'accept': 'application/json' },
    body: new URLSearchParams({
      grant_type: 'authorization_code',
      code,
      client_id: clientId,
      client_secret: clientSecret,
      redirect_uri: googleRedirectUri(),
      code_verifier: flow.codeVerifier,
    }),
  }) as { id_token?: unknown } | null
  if (typeof tokens?.id_token !== 'string') throw new GoogleAuthError('token', 'Jeton d\'identité Google absent.')
  return verifyGoogleIdToken(tokens.id_token, flow.nonce, discovery.jwks_uri)
}

/** Vérification du jeton d'identité (documentation Google « Verify the Google ID token on your server side »). */
export async function verifyGoogleIdToken(idToken: string, expectedNonce: string, jwksUri: string): Promise<GoogleIdentity> {
  const { clientId } = getConfig().google
  let payload: Record<string, unknown>
  try {
    ({ payload } = await jwtVerify(idToken, jwks(jwksUri), {
      issuer: GOOGLE_ISSUERS,
      audience: clientId,
      algorithms: ['RS256'],
      requiredClaims: ['sub', 'exp', 'iat'],
      clockTolerance: 60,
    }))
  }
  catch (error) {
    logger.warn('auth.google_id_token_rejected', { reason: (error as { code?: string }).code ?? 'invalid' })
    throw new GoogleAuthError('token', 'Jeton d\'identité Google invalide.')
  }
  if (payload.nonce !== expectedNonce) throw new GoogleAuthError('token', 'Jeton d\'identité Google rejoué ou inattendu.')
  if (payload.azp !== undefined && payload.azp !== clientId) throw new GoogleAuthError('token', 'Jeton d\'identité émis pour une autre application.')
  const sub = typeof payload.sub === 'string' ? payload.sub : ''
  const email = typeof payload.email === 'string' ? payload.email.trim().toLowerCase() : ''
  // Google peut transmettre `email_verified` sous forme de booléen ou de chaîne.
  const emailVerified = payload.email_verified === true || payload.email_verified === 'true'
  if (!sub || sub.length > 255 || !email || email.length > 254) throw new GoogleAuthError('token', 'Jeton d\'identité Google incomplet.')
  const name = typeof payload.name === 'string' && payload.name.trim().length >= 2 ? payload.name.trim().slice(0, 100) : ''
  return { sub, email, emailVerified, name }
}

// ─── Inscription avec Google : identité en attente du choix du statut ─────

/**
 * Première connexion avec Google sans compte CAP ALI : l'identité vérifiée est gardée 15 minutes côté serveur, le
 * temps que la personne choisisse son statut et accepte les CGU (cahier des charges §4.1 et §8.4).
 */
export async function storePendingSignup(event: H3Event, identity: GoogleIdentity, flow: StoredFlow): Promise<void> {
  const token = generateToken(32)
  const pending: PendingGoogleSignup = { ...identity, remember: flow.remember, next: flow.next }
  await getRedis().set(signupKey(token), JSON.stringify(pending), 'EX', SIGNUP_TTL_SECONDS)
  setCookie(event, SIGNUP_COOKIE, token, cookieOptions('/', SIGNUP_TTL_SECONDS))
}

export async function readPendingSignup(event: H3Event): Promise<PendingGoogleSignup | null> {
  const token = getCookie(event, SIGNUP_COOKIE)
  if (!token || token.length > 100) return null
  const raw = await getRedis().get(signupKey(token))
  return raw ? JSON.parse(raw) as PendingGoogleSignup : null
}

export async function clearPendingSignup(event: H3Event): Promise<void> {
  const token = getCookie(event, SIGNUP_COOKIE)
  if (token && token.length <= 100) await getRedis().del(signupKey(token))
  deleteCookie(event, SIGNUP_COOKIE, cookieOptions('/', 0))
}
