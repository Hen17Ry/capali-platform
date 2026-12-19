import { IncomingMessage, ServerResponse } from 'node:http'
import { Socket } from 'node:net'
import { createEvent, type H3Event } from 'h3'

/** Événement h3 minimal pour tester une fonction qui lit la requête (corps JSON, en-têtes, IP). */
export function fakeEvent(options: { method?: string, url?: string, body?: unknown, headers?: Record<string, string>, remoteAddress?: string } = {}): H3Event {
  const socket = new Socket()
  Object.defineProperty(socket, 'remoteAddress', { value: options.remoteAddress ?? '203.0.113.10' })
  const req = new IncomingMessage(socket)
  req.method = options.method ?? 'POST'
  req.url = options.url ?? '/api/test'
  const payload = options.body !== undefined ? JSON.stringify(options.body) : undefined
  req.headers = {
    host: 'localhost',
    // h3 ne lit le corps que si sa taille est annoncée.
    ...(payload !== undefined ? { 'content-type': 'application/json', 'content-length': String(Buffer.byteLength(payload)) } : {}),
    ...options.headers,
  }
  if (payload !== undefined) req.push(payload)
  req.push(null)
  return createEvent(req, new ServerResponse(req))
}
