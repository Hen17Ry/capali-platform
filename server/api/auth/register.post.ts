import { z } from 'zod'
import { db } from '~~/server/db'
import { mentorProfiles, users } from '~~/server/db/schema'
import { emailService } from '~~/server/utils/email'
import { sendEmailVerification } from '~~/server/utils/emailVerification'
import { emailSchema, httpError, isUniqueViolation, passwordSchema, validateBody } from '~~/server/utils/http'
import { logger } from '~~/server/utils/logger'
import { assertAcceptableNewPassword, hashUserPassword } from '~~/server/utils/password'
import { checkRateLimit } from '~~/server/utils/rateLimit'
import { createSession, setSessionCookie } from '~~/server/utils/session'

const text = (max: number) => z.string().trim().max(max).optional()

const registerSchema = z.object({
  name: z.string().trim().min(2, 'Le nom doit contenir au moins 2 caractères.').max(100),
  email: emailSchema,
  password: passwordSchema,
  status: z.enum(['predeparture', 'newcomer', 'installed', 'mentor']).default('predeparture'),
  // Consentement RGPD explicite : la case n'est jamais pré-cochée côté interface.
  acceptTerms: z.literal(true, {
    error: 'Vous devez accepter les conditions d\'utilisation et la politique de confidentialité.',
  }),
  countryOrigin: text(100),
  cityCurrentFr: text(100),
  domain: text(100),
  arrivalDate: text(30),
  needsHelp: z.array(z.string().max(50)).max(20).optional(),
  helpTopics: z.array(z.string().max(50)).max(20).optional(),
  motivation: text(1000),
  availableHoursMonth: z.number().int().min(1).max(40).optional(),
  // Cahier des charges §4.2 : 1 à 3 mentorés simultanés.
  maxMentees: z.number().int().min(1).max(3).optional(),
  acceptsRemote: z.boolean().optional(),
  acceptsInperson: z.boolean().optional(),
  yearsInFrance: z.number().int().min(0).max(80).optional(),
  languages: z.array(z.string().trim().max(50)).max(10).optional(),
  linkedinUrl: z.string().trim().url().max(500).regex(/^https:\/\//, 'Lien https requis.').optional().or(z.literal('')),
  presentation: text(1000),
})

export default defineEventHandler(async (event) => {
  await checkRateLimit(event, 'register', { windowSeconds: 600, maxRequests: 5 })
  const data = await validateBody(event, registerSchema)
  await assertAcceptableNewPassword(data.password, { field: 'password', email: data.email })
  const passwordHash = await hashUserPassword(data.password)

  let newUser
  try {
    newUser = await db.transaction(async (tx) => {
      const [inserted] = await tx.insert(users).values({
        name: data.name,
        email: data.email,
        passwordHash,
        status: data.status,
        countryOrigin: data.countryOrigin || null,
        cityCurrentFr: data.cityCurrentFr || null,
        domain: data.domain || null,
        bio: data.needsHelp?.length ? `Besoin d'aide : ${data.needsHelp.join(', ')}`.slice(0, 280) : null,
        isAdmin: false,
        termsAcceptedAt: new Date(),
      }).returning({
        id: users.id,
        name: users.name,
        email: users.email,
        status: users.status,
        isAdmin: users.isAdmin,
        avatarUrl: users.avatarUrl,
      })
      if (!inserted) throw httpError(500, 'Erreur lors de la création du compte.')

      if (data.status === 'mentor') {
        await tx.insert(mentorProfiles).values({
          userId: inserted.id,
          cityInFrance: data.cityCurrentFr || null,
          availableHoursMonth: data.availableHoursMonth ?? 4,
          maxMentees: data.maxMentees ?? 2,
          acceptsRemote: data.acceptsRemote ?? true,
          acceptsInperson: data.acceptsInperson ?? false,
          helpTopics: data.helpTopics ?? [],
          motivation: data.motivation || null,
          yearsInFrance: data.yearsInFrance ?? null,
          languages: data.languages?.length ? data.languages : ['français'],
          linkedinUrl: data.linkedinUrl || null,
          presentation: data.presentation || null,
          isValidated: false,
        })
      }
      return inserted
    })
  }
  catch (error) {
    if (isUniqueViolation(error)) throw httpError(409, 'Un compte existe déjà avec cet email.', 'CONFLICT')
    throw error
  }

  const sessionId = await createSession({
    userId: newUser.id,
    email: newUser.email,
    name: newUser.name,
    status: newUser.status,
    isAdmin: newUser.isAdmin,
    avatarUrl: newUser.avatarUrl,
  })
  setSessionCookie(event, sessionId)

  // Emails non bloquants : un échec d'envoi ne doit pas empêcher l'inscription.
  void sendEmailVerification(newUser)
  if (newUser.status === 'mentor') {
    void emailService.sendAdminAlert('Nouvelle candidature mentor', `${newUser.name} (${newUser.email}) a postulé pour devenir mentor.`)
  }
  logger.info('auth.registered', { userId: newUser.id, status: newUser.status })

  return { data: { user: { ...newUser, emailVerified: false } } }
})
