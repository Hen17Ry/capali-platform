import { connectMongo } from '../utils/mongo'

// Connexion au démarrage (non bloquante) : les routes réessaient via requireMongo() si elle a échoué.
export default defineNitroPlugin(() => {
  if (import.meta.prerender) return
  void connectMongo()
})
