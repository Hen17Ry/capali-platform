import { z } from 'zod'
import { and, eq, isNull } from 'drizzle-orm'
import { db } from '../db'
import { mentorProfiles, oauthAccounts, users } from '../db/schema'
import { emailService } from './email'
import { sendEmailVerification } from './emailVerification'
import { httpError } from './http'
import { logger } from './logger'
import { getRedis } from './redis'
import { keyedHash } from './tokens'

const text = (max: number) => z.string().trim().max(max).optional()

/**
 * Champs du profil saisis à l'inscription (email + mot de passe ou Google) : statut obligatoire (cahier des charges
 * §4.1), consentement explicite, informations facultatives, et formulaire mentor étendu si le statut est « mentor ».
 */
export const registrationProfileSchema = z.object({
  name: z.string().trim().min(2, 'Le nom doit contenir au moins 2 caractères.').max(100),
  status: z.enum(['predeparture', 'newcomer', 'installed', 'mentor']),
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
  locale: z.enum(['fr', 'en']).optional(),
})

export type RegistrationProfile = z.infer<typeof registrationProfileSchema>

export interface CreatedMember {
  id: string
  name: string
  email: string
  status: 'predeparture' | 'newcomer' | 'installed' | 'mentor'
  isAdmin: boolean
  avatarUrl: string | null
  emailVerifiedAt: Date | null
}

/**
 * Crée le compte, son profil mentor éventuel et, pour une inscription Google, l'association au compte Google
 * (identifiant `sub`), dans une seule transaction. Lève l'erreur PostgreSQL 23505 si l'adresse est déjà utilisée.
 */
export async function createMemberAccount(
  data: RegistrationProfile & { email: string },
  options: { passwordHash: string | null, emailVerifiedAt?: Date | null, google?: { sub: string, email: string } },
): Promise<CreatedMember> {
  if (data.status === 'mentor' && data.acceptsRemote === false && data.acceptsInperson === false) {
    throw httpError(400, 'Choisissez au moins un format : présentiel ou distanciel.', 'VALIDATION_ERROR')
  }
  return db.transaction(async (tx) => {
    const [inserted] = await tx.insert(users).values({
      name: data.name,
      email: data.email,
      passwordHash: options.passwordHash,
      status: data.status,
      countryOrigin: data.countryOrigin || null,
      cityCurrentFr: data.cityCurrentFr || null,
      domain: data.domain || null,
      bio: data.needsHelp?.length ? `Besoin d'aide : ${data.needsHelp.join(', ')}`.slice(0, 280) : null,
      isAdmin: false,
      emailVerifiedAt: options.emailVerifiedAt ?? null,
      termsAcceptedAt: new Date(),
      locale: data.locale ?? 'fr',
    }).returning({
      id: users.id,
      name: users.name,
      email: users.email,
      status: users.status,
      isAdmin: users.isAdmin,
      avatarUrl: users.avatarUrl,
      emailVerifiedAt: users.emailVerifiedAt,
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
    if (options.google) {
      await tx.insert(oauthAccounts).values({
        userId: inserted.id,
        provider: 'google',
        providerAccountId: options.google.sub,
        email: options.google.email,
      })
    }
    return inserted
  })
}

/** Suites d'une inscription réussie : confirmation d'adresse (si nécessaire) et alerte de l'équipe pour un mentor. */
export function afterMemberCreated(member: CreatedMember): void {
  if (!member.emailVerifiedAt) void sendEmailVerification(member)
  else void emailService.sendWelcomeEmail(member.email, member.name)
  if (member.status === 'mentor') {
    void emailService.sendAdminAlert('Nouvelle candidature mentor', `${member.name} (${member.email}) a postulé pour devenir mentor.`)
  }
  logger.info('auth.registered', { userId: member.id, status: member.status })
}

/** Un seul email « compte existant » par adresse et par quart d'heure (pas de bombardement d'une boîte). */
const EXISTING_NOTICE_WINDOW_SECONDS = 15 * 60

/**
 * Inscription avec une adresse déjà utilisée (option B, décision PD-02) : le titulaire est prévenu par email, rien n'est
 * modifié sur son compte (ni mot de passe, ni profil) et la réponse publique reste identique à une inscription nouvelle.
 */
export async function notifyExistingAccount(email: string): Promise<void> {
  try {
    const [user] = await db.select({
      id: users.id,
      name: users.name,
      email: users.email,
      passwordHash: users.passwordHash,
      emailVerifiedAt: users.emailVerifiedAt,
      suspendedAt: users.suspendedAt,
    }).from(users).where(and(eq(users.email, email), isNull(users.deletedAt))).limit(1)
    if (!user || user.suspendedAt) return

    const first = await getRedis().set(`register-notice:${keyedHash('register-notice', email)}`, '1', 'EX', EXISTING_NOTICE_WINDOW_SECONDS, 'NX')
    if (first !== 'OK') return

    const [google] = await db.select({ id: oauthAccounts.id }).from(oauthAccounts)
      .where(and(eq(oauthAccounts.userId, user.id), eq(oauthAccounts.provider, 'google'))).limit(1)
    await emailService.sendAccountAlreadyExists(user.email, user.name, {
      hasPassword: Boolean(user.passwordHash),
      hasGoogle: Boolean(google),
    })
    // Compte jamais confirmé : un nouveau lien de confirmation accompagne l'avertissement.
    if (!user.emailVerifiedAt) await sendEmailVerification(user)
    logger.info('auth.register_existing_email', { userId: user.id })
  }
  catch (error) {
    logger.error('auth.register_existing_notice_failed', { error })
  }
}
