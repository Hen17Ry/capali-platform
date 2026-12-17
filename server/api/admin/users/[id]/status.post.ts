import { z } from 'zod'
import { setUserSuspended } from '~~/server/utils/adminUsers'
import { idParamSchema, validateBody, validateParams } from '~~/server/utils/http'
import { defineAdminHandler } from '~~/server/utils/auth'

const statusSchema = z.object({ status: z.enum(['active', 'suspended', 'banned']) })

// Accès administrateur vérifié par defineAdminHandler (et server/middleware/admin.ts).
export default defineAdminHandler(async (event) => {
  const { id } = validateParams(event, idParamSchema)
  const { status } = await validateBody(event, statusSchema)
  await setUserSuspended(id, status !== 'active', (event.context.adminUser as { id: string }).id)
  return { success: true }
})
