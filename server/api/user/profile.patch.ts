import { z } from 'zod'
import { and, eq, ne } from 'drizzle-orm'
import { db } from '~~/server/db'
import { mentorProfiles, studentProfiles, users } from '~~/server/db/schema'
import { requireUser } from '~~/server/utils/auth'
import { httpError, validateBody } from '~~/server/utils/http'
import { logger } from '~~/server/utils/logger'
import { emailService } from '~~/server/utils/email'
import { deleteFile } from '~~/server/utils/s3'

/** Un fichier d'avatar n'appartient qu'à un seul membre : celui d'un autre ne peut être ni repris ni supprimé. */
async function avatarUsedByOther(url: string, userId: string): Promise<boolean> {
  const [other] = await db.select({ id: users.id }).from(users).where(and(eq(users.avatarUrl, url), ne(users.id, userId))).limit(1)
  return Boolean(other)
}

const optionalText = (max: number) => z.string().trim().max(max).optional()
const stringList = (maxItems: number, maxLength = 60) => z.array(z.string().trim().min(1).max(maxLength)).max(maxItems).optional()

const experienceSchema = z.object({
  title: z.string().trim().max(150),
  company: z.string().trim().max(150),
  startDate: z.string().trim().max(20),
  endDate: z.string().trim().max(20).optional(),
  current: z.boolean().default(false),
  description: z.string().trim().max(2000).optional(),
})

/** Champs modifiables par le membre lui-même ; tout autre champ (isAdmin, status, email…) est ignoré. */
const profileSchema = z.object({
  name: z.string().trim().min(2, 'Le nom doit contenir au moins 2 caractères.').max(100).optional(),
  avatarUrl: z.union([z.literal(''), z.string().regex(/^\/s3\/avatars\/[\w.-]+$/, 'Image de profil invalide.')]).optional(),
  cityCurrentFr: optionalText(100),
  countryOrigin: optionalText(100),
  domain: optionalText(100),
  bio: z.string().trim().max(280, 'La bio est limitée à 280 caractères.').optional(),
  notifEmail: z.boolean().optional(),
  notifInApp: z.boolean().optional(),
  notifSummary: z.boolean().optional(),
  locale: z.enum(['fr', 'en']).optional(),
  // Numéro international facultatif (+229…, +33…), communiqué seulement lors d'une mise en relation acceptée.
  whatsapp: z.union([z.literal(''), z.string().trim().regex(/^\+[1-9][0-9 ]{6,22}$/, 'Numéro WhatsApp au format international, par exemple +229 01 23 45 67 89.')]).optional(),
  // Mentor
  currentProfession: optionalText(255),
  presentation: optionalText(3000),
  linkedinUrl: z.union([z.literal(''), z.string().trim().url().max(500).regex(/^https:\/\//, 'Lien https requis.')]).optional(),
  yearsExperience: z.number().int().min(0).max(70).optional(),
  helpTopics: stringList(20),
  experiences: z.array(experienceSchema).max(30).optional(),
  // Réglages du profil mentor (cahier des charges §4.2), modifiables à tout moment par le mentor lui-même.
  cityInFrance: optionalText(100),
  availableHoursMonth: z.number().int().min(1).max(40).optional(),
  maxMentees: z.number().int().min(1).max(3).optional(),
  acceptsRemote: z.boolean().optional(),
  acceptsInperson: z.boolean().optional(),
  languages: stringList(10, 50),
  isPaused: z.boolean().optional(),
  // Étudiant / nouvel arrivant
  educationLevel: optionalText(100),
  targetedCities: stringList(20, 100),
  needsHelp: stringList(20),
  arrivalDate: optionalText(50),
  schoolName: optionalText(255),
})

function definedOnly<T extends Record<string, unknown>>(values: T): Partial<T> {
  return Object.fromEntries(Object.entries(values).filter(([, value]) => value !== undefined)) as Partial<T>
}

export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  const body = await validateBody(event, profileSchema)
  let backToReview = false

  // Une ancienne valeur d'avatar (antérieure à la validation stricte) peut être renvoyée telle quelle.
  if (body.avatarUrl === undefined && 'avatarUrl' in body) delete body.avatarUrl
  if (body.avatarUrl && body.avatarUrl !== user.avatarUrl && await avatarUsedByOther(body.avatarUrl, user.id)) {
    throw httpError(400, 'Image de profil invalide.', 'VALIDATION_ERROR')
  }
  // Photo de profil réservée aux adresses confirmées (PD-09) ; la retirer reste toujours possible.
  if (body.avatarUrl && body.avatarUrl !== user.avatarUrl && !user.emailVerifiedAt) {
    throw httpError(403, 'Confirmez votre adresse email pour ajouter une photo de profil.', 'EMAIL_NOT_VERIFIED')
  }
  const previousAvatar = user.avatarUrl

  await db.transaction(async (tx) => {
    const userUpdates = definedOnly({
      name: body.name,
      avatarUrl: body.avatarUrl === '' ? null : body.avatarUrl,
      cityCurrentFr: body.cityCurrentFr,
      countryOrigin: body.countryOrigin,
      domain: body.domain,
      bio: body.bio,
      notifEmail: body.notifEmail,
      notifInApp: body.notifInApp,
      notifSummary: body.notifSummary,
      locale: body.locale,
      whatsapp: body.whatsapp === '' ? null : body.whatsapp,
    })
    if (Object.keys(userUpdates).length > 0) {
      await tx.update(users).set(userUpdates).where(eq(users.id, user.id))
    }

    if (user.status === 'mentor') {
      const mentorUpdates = definedOnly({
        currentProfession: body.currentProfession,
        presentation: body.presentation,
        linkedinUrl: body.linkedinUrl === '' ? null : body.linkedinUrl,
        yearsExperience: body.yearsExperience,
        helpTopics: body.helpTopics,
        experiences: body.experiences,
        cityInFrance: body.cityInFrance,
        availableHoursMonth: body.availableHoursMonth,
        maxMentees: body.maxMentees,
        acceptsRemote: body.acceptsRemote,
        acceptsInperson: body.acceptsInperson,
        languages: body.languages,
        isPaused: body.isPaused,
      })
      if (Object.keys(mentorUpdates).length > 0) {
        const [current] = await tx.select({ acceptsRemote: mentorProfiles.acceptsRemote, acceptsInperson: mentorProfiles.acceptsInperson, reviewStatus: mentorProfiles.reviewStatus })
          .from(mentorProfiles).where(eq(mentorProfiles.userId, user.id)).limit(1)
        const remote = mentorUpdates.acceptsRemote ?? current?.acceptsRemote ?? true
        const inperson = mentorUpdates.acceptsInperson ?? current?.acceptsInperson ?? false
        if (!remote && !inperson) throw httpError(400, 'Choisissez au moins un format : présentiel ou distanciel.', 'VALIDATION_ERROR')
        // Compléments demandés par l'équipe : le profil mis à jour repasse en examen.
        backToReview = current?.reviewStatus === 'info_requested'
        const set = backToReview ? { ...mentorUpdates, reviewStatus: 'pending' as const } : mentorUpdates
        await tx.insert(mentorProfiles).values({ userId: user.id, ...set })
          .onConflictDoUpdate({ target: mentorProfiles.userId, set })
      }
    }
    else {
      const studentUpdates = definedOnly({
        educationLevel: body.educationLevel,
        targetedCities: body.targetedCities,
        needsHelp: body.needsHelp,
        arrivalDate: body.arrivalDate,
        presentation: body.presentation,
        schoolName: body.schoolName,
      })
      if (Object.keys(studentUpdates).length > 0) {
        await tx.insert(studentProfiles).values({ userId: user.id, ...studentUpdates })
          .onConflictDoUpdate({ target: studentProfiles.userId, set: studentUpdates })
      }
    }
  }).catch((error) => {
    if (error?.statusCode) throw error
    throw httpError(500, 'Impossible d\'enregistrer le profil. Réessayez.')
  })

  // Avatar remplacé ou retiré : l'ancien fichier ne sert plus (sauf s'il est encore utilisé par un autre compte).
  if (body.avatarUrl !== undefined && previousAvatar?.startsWith('/s3/avatars/') && previousAvatar !== (body.avatarUrl || null)
    && !(await avatarUsedByOther(previousAvatar, user.id))) {
    await deleteFile(previousAvatar).catch(error => logger.warn('profile.old_avatar_delete_failed', { error, userId: user.id }))
  }

  if (backToReview) {
    void emailService.sendAdminAlert('Candidature mentor complétée', `${user.name} a complété son profil de mentor à votre demande : la candidature est de nouveau en attente d'examen.`)
  }

  return { success: true }
})
