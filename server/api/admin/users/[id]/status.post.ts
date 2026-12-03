import { z } from 'zod'
import { setUserSuspended } from '~~/server/utils/adminUsers'
import { idParamSchema, validateBody, validateParams } from '~~/server/utils/http'

const statusSchema = z.object({ status: z.enum(['active', 'suspended', 'banned']) })

// Accès administrateur vérifié par server/middleware/admin.ts.
export default defineEventHandler(async (event) => {
  const { id } = validateParams(event, idParamSchema)
  const { status } = await validateBody(event, statusSchema)
  await setUserSuspended(id, status !== 'active', (event.context.adminUser as { id: string }).id)
  return { success: true }
})
