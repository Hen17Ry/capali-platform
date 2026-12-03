import type { Peer } from 'crossws'
import type Redis from 'ioredis'
import { getRedis } from './redis'
import { logger } from './logger'

/**
 * Notifications temps réel (WebSocket). Chaque instance garde ses connexions locales ; les notifications
 * passent par un canal Redis pub/sub pour atteindre l'utilisateur quelle que soit l'instance à laquelle
 * il est connecté (déploiement multi-instances derrière un load balancer).
 */
const CHANNEL = 'capali:realtime'
const localPeers = new Map<string, Set<Peer>>()
let subscriber: Redis | null = null
let subscribing: Promise<void> | null = null

/** Message de contrôle : ferme les connexions de l'utilisateur (session révoquée, compte suspendu ou supprimé). */
const DISCONNECT = '__disconnect__'

function deliverLocally(userId: string, payload: string) {
  if (payload === DISCONNECT) {
    for (const peer of localPeers.get(userId) ?? []) peer.close(4001, 'Session ended')
    localPeers.delete(userId)
    return
  }
  for (const peer of localPeers.get(userId) ?? []) {
    try {
      peer.send(payload)
    }
    catch (error) {
      logger.warn('realtime.send_failed', { error, userId })
    }
  }
}

function ensureSubscribed(): Promise<void> {
  if (subscribing) return subscribing
  subscribing = (async () => {
    subscriber = getRedis().duplicate()
    subscriber.on('message', (_channel: string, raw: string) => {
      try {
        const { userId, payload } = JSON.parse(raw) as { userId: string, payload: string }
        deliverLocally(userId, payload)
      }
      catch (error) {
        logger.warn('realtime.bad_message', { error })
      }
    })
    await subscriber.subscribe(CHANNEL)
  })().catch((error) => {
    logger.error('realtime.subscribe_failed', { error })
    subscriber?.disconnect()
    subscriber = null
    subscribing = null
  })
  return subscribing
}

export function registerPeer(userId: string, peer: Peer) {
  let peers = localPeers.get(userId)
  if (!peers) {
    peers = new Set()
    localPeers.set(userId, peers)
  }
  peers.add(peer)
  void ensureSubscribed()
}

export function unregisterPeer(userId: string, peer: Peer) {
  const peers = localPeers.get(userId)
  if (!peers) return
  peers.delete(peer)
  if (peers.size === 0) localPeers.delete(userId)
}

/** Envoie un événement à toutes les connexions (tous onglets, toutes instances) d'un utilisateur. */
export async function notifyUser(userId: string, data: unknown): Promise<void> {
  const payload = JSON.stringify(data)
  try {
    await getRedis().publish(CHANNEL, JSON.stringify({ userId, payload }))
  }
  catch (error) {
    logger.warn('realtime.publish_failed', { error })
    deliverLocally(userId, payload) // Redis indisponible : au moins les connexions de cette instance.
  }
}

/** Ferme les WebSocket d'un utilisateur sur toutes les instances. */
export async function disconnectUser(userId: string): Promise<void> {
  try {
    await getRedis().publish(CHANNEL, JSON.stringify({ userId, payload: DISCONNECT }))
  }
  catch (error) {
    logger.warn('realtime.publish_failed', { error })
    deliverLocally(userId, DISCONNECT)
  }
}

export function connectedPeerCount(): number {
  let count = 0
  for (const peers of localPeers.values()) count += peers.size
  return count
}
