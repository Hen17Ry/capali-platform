import { z } from 'zod'
import { eventTypeEnum, resourceCountryEnum, resourceLevelEnum, resourceThemeEnum, resourceTypeEnum } from '../db/schema'

/** Texte optionnel : chaîne vide ou null deviennent null. */
const nullableText = (max: number) => z.string().trim().max(max).nullish().transform(value => value || null)

/** Image : fichier déposé sur la plateforme (/s3/…) ou URL https (import depuis un réseau social). */
export const imageUrlSchema = z.union([
  z.string().regex(/^\/s3\/[a-z-]+\/[\w.-]+$/),
  z.string().trim().url().max(2000).regex(/^https:\/\//, 'L\'image doit être servie en https.'),
  z.literal(''),
  z.null(),
]).optional().transform(value => value || null)

const httpsUrl = z.union([z.string().trim().url().max(2000).regex(/^https?:\/\//, 'Lien http(s) requis.'), z.literal(''), z.null()])
  .optional()
  .transform(value => value || null)

export const resourceInputSchema = z.object({
  title: z.string().trim().min(3, 'Titre trop court.').max(255),
  excerpt: nullableText(500),
  content: z.string().min(1, 'Le contenu est obligatoire.').max(200_000),
  coverImage: imageUrlSchema,
  type: z.enum(resourceTypeEnum.enumValues).default('article'),
  theme: z.enum(resourceThemeEnum.enumValues, { error: 'Choisissez un thème.' }),
  targetCountry: z.enum(resourceCountryEnum.enumValues).default('both'),
  targetLevel: z.enum(resourceLevelEnum.enumValues),
  isDraft: z.boolean().default(true),
  videoId: z.union([z.string().regex(/^[\w-]{6,20}$/, 'Identifiant vidéo invalide.'), z.literal(''), z.null()]).optional().transform(value => value || null),
  sourceUrl: httpsUrl,
  sourcePlatform: nullableText(50),
})

const optionalDate = z.union([z.coerce.date(), z.literal(''), z.null()]).optional().transform(value => (value instanceof Date ? value : null))
const optionalInt = (min: number, max: number) => z.union([z.coerce.number().int().min(min).max(max), z.literal(''), z.null()])
  .optional()
  .transform(value => (typeof value === 'number' ? value : null))

const eventBaseSchema = z.object({
  title: z.string().trim().min(3, 'Titre trop court.').max(255),
  description: nullableText(20_000),
  coverImage: imageUrlSchema,
  type: z.enum(eventTypeEnum.enumValues),
  city: nullableText(100),
  eventDate: z.coerce.date({ error: 'Date de l\'événement invalide.' }),
  registrationDeadline: optionalDate,
  registrationUrl: z.union([z.string().trim().url().max(500).regex(/^https?:\/\//), z.literal(''), z.null()]).optional().transform(value => value || null),
  isPaid: z.boolean().default(false),
  // Prix en euros entiers (cahier des charges : pas de centimes).
  priceEur: optionalInt(0, 10_000),
  isLimited: z.boolean().default(false),
  maxAttendees: optionalInt(1, 100_000),
})

function checkEventRules<T extends { isPaid?: boolean, priceEur?: number | null, isLimited?: boolean, maxAttendees?: number | null, eventDate?: Date, registrationDeadline?: Date | null }>(event: T, ctx: z.RefinementCtx) {
  if (event.isPaid && !(event.priceEur && event.priceEur >= 1)) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['priceEur'], message: 'Indiquez un prix d\'au moins 1 € pour un événement payant.' })
  }
  if (event.isLimited && !event.maxAttendees) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['maxAttendees'], message: 'Indiquez le nombre de places.' })
  }
  if (event.eventDate && event.registrationDeadline && event.registrationDeadline > event.eventDate) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['registrationDeadline'], message: 'La clôture des inscriptions doit précéder l\'événement.' })
  }
}

export const eventInputSchema = eventBaseSchema.superRefine(checkEventRules)
export const eventPatchSchema = eventBaseSchema.partial().superRefine(checkEventRules)

/** Valeurs à enregistrer : prix nul pour un événement gratuit, places nulles sans limite. */
export function normalizeEventPricing<T extends { isPaid?: boolean, priceEur?: number | null, isLimited?: boolean, maxAttendees?: number | null }>(event: T): T {
  const result = { ...event }
  if (result.isPaid === false) result.priceEur = 0
  if (result.isLimited === false) result.maxAttendees = null
  return result
}

/** Galerie photo d'un événement : images déposées sur la plateforme (/s3/…) ou URL https. */
export const galleryInputSchema = z.object({
  eventId: z.guid('Choisissez un événement.'),
  description: nullableText(2000),
  images: z.array(z.union([
    z.string().regex(/^\/s3\/[a-z-]+\/[\w.-]+$/, 'Image invalide.'),
    z.string().trim().url().max(2000).regex(/^https:\/\//, 'L\'image doit être servie en https.'),
  ])).min(1, 'Ajoutez au moins une photo.').max(200, '200 photos au maximum par galerie.'),
})
