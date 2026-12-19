import mongoose from 'mongoose'
import { getConfig } from './config'
import { httpError } from './http'
import { logger } from './logger'

let connecting: Promise<boolean> | null = null

// Pas de mise en attente silencieuse des requêtes quand la base est injoignable : on répond tout de suite.
mongoose.set('bufferCommands', false)
mongoose.set('strictQuery', true)

/** Connexion unique et réutilisée à MongoDB (forum, messagerie). Renvoie `false` si indisponible. */
export function connectMongo(): Promise<boolean> {
  if (mongoose.connection.readyState === 1) return Promise.resolve(true)
  if (connecting) return connecting

  const uri = getConfig().mongodbUri
  if (!uri) {
    logger.error('mongo.uri_missing')
    return Promise.resolve(false)
  }

  connecting = mongoose.connect(uri, { serverSelectionTimeoutMS: 5000, maxPoolSize: 20 })
    .then(() => {
      logger.info('mongo.connected')
      return true
    })
    .catch((error) => {
      logger.error('mongo.connection_failed', { error })
      return false
    })
    .finally(() => {
      connecting = null
    })
  return connecting
}

/** À appeler en tête des routes forum/messagerie : 503 explicite au lieu d'une attente puis d'une 500. */
export async function requireMongo(): Promise<void> {
  if (!(await connectMongo())) {
    throw httpError(503, 'Ce service est momentanément indisponible. Réessayez dans quelques instants.', 'SERVICE_UNAVAILABLE')
  }
}
