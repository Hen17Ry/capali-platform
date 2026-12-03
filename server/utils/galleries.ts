import { eq } from 'drizzle-orm'
import { db } from '../db'
import { events } from '../db/schema'
import { httpError } from './http'

/** Une galerie est rattachée à un événement existant (sinon la contrainte de clé étrangère renverrait une 500). */
export async function ensureEventExists(eventId: string): Promise<void> {
  const [found] = await db.select({ id: events.id }).from(events).where(eq(events.id, eventId)).limit(1)
  if (!found) throw httpError(400, 'Événement introuvable pour cette galerie.', 'VALIDATION_ERROR')
}
