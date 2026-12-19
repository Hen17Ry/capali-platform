import dns from 'node:dns'
import http from 'node:http'
import https from 'node:https'
import net from 'node:net'
import zlib from 'node:zlib'
import type { Readable } from 'node:stream'
import { httpError } from './http'

/**
 * Récupération d'une page web fournie par un utilisateur sans exposer le réseau interne (SSRF) :
 * - uniquement http/https sur les ports 80/443, sans identifiants dans l'URL ;
 * - chaque adresse IP résolue doit être publique (pas de 127.0.0.1, 10.x, 169.254.169.254, ::1…) ;
 * - la connexion utilise l'adresse validée (pas de contournement par re-résolution DNS) ;
 * - redirections suivies manuellement et revalidées, taille et durée limitées.
 */
const blocked = new net.BlockList()
for (const [network, prefix] of [
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12],
  ['192.0.0.0', 24], ['192.0.2.0', 24], ['192.88.99.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15],
  ['198.51.100.0', 24], ['203.0.113.0', 24], ['224.0.0.0', 4], ['240.0.0.0', 4],
] as const) blocked.addSubnet(network, prefix, 'ipv4')
for (const [network, prefix] of [
  ['::', 127], ['64:ff9b::', 96], ['100::', 64], ['2001::', 32], ['2001:db8::', 32], ['2002::', 16],
  ['fc00::', 7], ['fe80::', 10], ['ff00::', 8],
] as const) blocked.addSubnet(network, prefix, 'ipv6')

export function isPublicAddress(address: string): boolean {
  const family = net.isIP(address)
  if (family === 0) return false
  if (family === 6) {
    const mapped = address.toLowerCase().match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/)
    if (mapped?.[1]) return isPublicAddress(mapped[1])
    if (/^::ffff:/i.test(address)) return false
    return !blocked.check(address, 'ipv6')
  }
  return !blocked.check(address, 'ipv4')
}

type LookupCallback = (error: NodeJS.ErrnoException | null, address: string | dns.LookupAddress[], family?: number) => void

function safeLookup(hostname: string, options: dns.LookupOptions, callback: LookupCallback): void {
  dns.lookup(hostname, { all: true, verbatim: true }, (error, addresses) => {
    if (error) return callback(error, '')
    if (addresses.length === 0 || addresses.some(entry => !isPublicAddress(entry.address))) {
      const denied = Object.assign(new Error(`Adresse non autorisée pour ${hostname}`), { code: 'EADDRNOTAVAIL' })
      return callback(denied, '')
    }
    if (options.all) return callback(null, addresses)
    const first = addresses[0]!
    callback(null, first.address, first.family)
  })
}

export function assertFetchableUrl(raw: string): URL {
  let url: URL
  try {
    url = new URL(raw)
  }
  catch {
    throw httpError(400, 'URL invalide.')
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') throw httpError(400, 'Seuls les liens http et https sont acceptés.')
  if (url.username || url.password) throw httpError(400, 'URL invalide.')
  if (url.port && url.port !== '80' && url.port !== '443') throw httpError(400, 'Port non autorisé.')
  const host = url.hostname.replace(/^\[|\]$/g, '')
  if (net.isIP(host) && !isPublicAddress(host)) throw httpError(400, 'Adresse non autorisée.')
  if (/^(localhost|.*\.local|.*\.internal)$/i.test(host)) throw httpError(400, 'Adresse non autorisée.')
  return url
}

export interface SafeFetchResult {
  url: string
  status: number
  contentType: string
  body: string
}

function decode(response: http.IncomingMessage): Readable {
  switch ((response.headers['content-encoding'] ?? '').toLowerCase()) {
    case 'gzip': return response.pipe(zlib.createGunzip())
    case 'br': return response.pipe(zlib.createBrotliDecompress())
    case 'deflate': return response.pipe(zlib.createInflate())
    default: return response
  }
}

function requestOnce(url: URL, options: { timeoutMs: number, maxBytes: number, headers: Record<string, string> }) {
  return new Promise<{ status: number, location?: string, contentType: string, body: string }>((resolve, reject) => {
    const client = url.protocol === 'https:' ? https : http
    const request = client.request(url, {
      method: 'GET',
      headers: options.headers,
      lookup: safeLookup as unknown as typeof dns.lookup,
      timeout: options.timeoutMs,
    }, (response) => {
      const status = response.statusCode ?? 0
      const contentType = String(response.headers['content-type'] ?? '')
      if (status >= 300 && status < 400 && response.headers.location) {
        response.resume()
        return resolve({ status, location: response.headers.location, contentType, body: '' })
      }

      const chunks: Buffer[] = []
      let size = 0
      const stream = decode(response)
      stream.on('data', (chunk: Buffer) => {
        size += chunk.length
        if (size > options.maxBytes) {
          request.destroy()
          stream.destroy()
          reject(httpError(422, 'La page est trop volumineuse.'))
          return
        }
        chunks.push(chunk)
      })
      stream.on('end', () => {
        const charset = contentType.match(/charset=([\w-]+)/i)?.[1]?.toLowerCase() ?? 'utf-8'
        let body: string
        try {
          body = new TextDecoder(charset).decode(Buffer.concat(chunks))
        }
        catch {
          body = Buffer.concat(chunks).toString('utf8')
        }
        resolve({ status, contentType, body })
      })
      stream.on('error', reject)
    })
    request.on('timeout', () => request.destroy(Object.assign(new Error('timeout'), { code: 'ETIMEDOUT' })))
    request.on('error', reject)
    request.end()
  })
}

export async function safeFetchText(raw: string, options: { maxBytes?: number, timeoutMs?: number, maxRedirects?: number, headers?: Record<string, string> } = {}): Promise<SafeFetchResult> {
  const maxRedirects = options.maxRedirects ?? 3
  const settings = {
    maxBytes: options.maxBytes ?? 2 * 1024 * 1024,
    timeoutMs: options.timeoutMs ?? 10_000,
    headers: { 'Accept-Encoding': 'gzip, deflate, br', ...options.headers },
  }

  let url = assertFetchableUrl(raw)
  for (let hop = 0; hop <= maxRedirects; hop++) {
    const result = await requestOnce(url, settings)
    if (!result.location) return { url: url.toString(), status: result.status, contentType: result.contentType, body: result.body }
    url = assertFetchableUrl(new URL(result.location, url).toString())
  }
  throw httpError(422, 'Trop de redirections.')
}
