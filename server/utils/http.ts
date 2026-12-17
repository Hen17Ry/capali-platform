import { createError, getQuery, getRouterParams, readBody, type H3Event } from 'h3'
import { z, type ZodTypeAny } from 'zod'
import { passwordProblems } from './passwordPolicy'

/**
 * Codes d'erreur stables renvoyés dans `data.code`, pour que le front réagisse sans analyser le texte.
 * Le message lisible (français) est dans `message`.
 */
export type ErrorCode =
  | 'BAD_REQUEST'
  | 'VALIDATION_ERROR'
  | 'UNAUTHORIZED'
  | 'FORBIDDEN'
  | 'CSRF_INVALID'
  | 'EMAIL_NOT_VERIFIED'
  | 'NOT_FOUND'
  | 'CONFLICT'
  | 'PAYLOAD_TOO_LARGE'
  | 'UNSUPPORTED_MEDIA_TYPE'
  | 'RATE_LIMITED'
  | 'PAYMENT_ERROR'
  | 'SERVICE_UNAVAILABLE'
  | 'INTERNAL_ERROR'

const DEFAULT_CODES: Record<number, ErrorCode> = {
  400: 'BAD_REQUEST',
  401: 'UNAUTHORIZED',
  403: 'FORBIDDEN',
  404: 'NOT_FOUND',
  409: 'CONFLICT',
  413: 'PAYLOAD_TOO_LARGE',
  415: 'UNSUPPORTED_MEDIA_TYPE',
  429: 'RATE_LIMITED',
  503: 'SERVICE_UNAVAILABLE',
}

const STATUS_TEXT: Record<number, string> = {
  400: 'Bad Request',
  401: 'Unauthorized',
  403: 'Forbidden',
  404: 'Not Found',
  409: 'Conflict',
  411: 'Length Required',
  413: 'Payload Too Large',
  415: 'Unsupported Media Type',
  422: 'Unprocessable Entity',
  429: 'Too Many Requests',
  500: 'Internal Server Error',
  502: 'Bad Gateway',
  503: 'Service Unavailable',
}

export function httpError(statusCode: number, message: string, code?: ErrorCode, extra?: Record<string, unknown>) {
  // statusMessage : texte standard ASCII (la ligne de statut HTTP n'accepte pas les accents).
  // Le message en français est dans `message`, lu par le client via `error.data.message`.
  return createError({
    statusCode,
    statusMessage: STATUS_TEXT[statusCode],
    message,
    data: { code: code ?? DEFAULT_CODES[statusCode] ?? 'INTERNAL_ERROR', ...extra },
  })
}

// ─── Messages Zod en français ──────────────────────────────────────────────
// Les messages génériques sont marqués (caractère invisible) pour être préfixés par le nom du champ ;
// les messages écrits dans un schéma (`.min(8, '…')`, `{ error: '…' }`) sont prioritaires et affichés tels quels.
const GENERIC = '\u200B'

function genericMessage(issue: z.core.$ZodRawIssue): string {
  switch (issue.code) {
    case 'invalid_type':
      if (issue.input === undefined || issue.input === null) return 'champ obligatoire.'
      if (issue.expected === 'date') return 'date invalide.'
      return 'format invalide.'
    case 'invalid_format':
      if (issue.format === 'email') return 'adresse email invalide.'
      if (issue.format === 'url') return 'adresse web invalide.'
      if (issue.format === 'uuid' || issue.format === 'guid') return 'identifiant invalide.'
      if (issue.format === 'datetime' || issue.format === 'date') return 'date invalide.'
      return 'format invalide.'
    case 'too_small':
      if (issue.origin === 'string') return `au moins ${issue.minimum} caractère(s).`
      if (issue.origin === 'array' || issue.origin === 'set') return `au moins ${issue.minimum} élément(s).`
      return `valeur minimale : ${issue.minimum}.`
    case 'too_big':
      if (issue.origin === 'string') return `au plus ${issue.maximum} caractère(s).`
      if (issue.origin === 'array' || issue.origin === 'set') return `au plus ${issue.maximum} élément(s).`
      return `valeur maximale : ${issue.maximum}.`
    case 'invalid_value':
    case 'not_multiple_of':
      return 'valeur non autorisée.'
    default:
      return 'valeur invalide.'
  }
}

z.config({ customError: issue => GENERIC + genericMessage(issue) })

/** Libellés des champs les plus courants, pour des messages compréhensibles par l'utilisateur. */
const FIELD_LABELS: Record<string, string> = {
  email: 'Email',
  password: 'Mot de passe',
  newPassword: 'Nouveau mot de passe',
  name: 'Nom',
  firstName: 'Prénom',
  lastName: 'Nom',
  title: 'Titre',
  content: 'Contenu',
  message: 'Message',
  subject: 'Objet',
  category: 'Catégorie',
  amount: 'Montant',
  phone: 'Téléphone',
  reason: 'Motif',
  eventDate: 'Date',
  linkedinUrl: 'Lien LinkedIn',
  token: 'Lien',
}

function formatIssue(issue: { path: PropertyKey[], message: string }): string {
  if (!issue.message.startsWith(GENERIC)) return issue.message
  const field = [...issue.path].reverse().find(segment => typeof segment === 'string') as string | undefined
  const label = field ? (FIELD_LABELS[field] ?? field) : 'Valeur'
  return `${label} : ${issue.message.slice(GENERIC.length)}`
}

/** Valide une donnée avec Zod ; lève une 400 `VALIDATION_ERROR` avec le détail des champs. */
export function validateInput<T extends ZodTypeAny>(schema: T, input: unknown): z.infer<T> {
  const result = schema.safeParse(input)
  if (!result.success) {
    const issues = result.error.issues.map(issue => ({ path: issue.path.map(String).join('.'), message: formatIssue(issue) }))
    throw httpError(400, issues[0]?.message ?? 'Données invalides.', 'VALIDATION_ERROR', { issues })
  }
  return result.data
}

async function readRequestBody(event: H3Event): Promise<unknown> {
  try {
    return (await readBody(event)) ?? {}
  }
  catch {
    throw httpError(400, 'Corps de requête invalide.', 'VALIDATION_ERROR')
  }
}

export async function validateBody<T extends ZodTypeAny>(event: H3Event, schema: T): Promise<z.infer<T>> {
  return validateInput(schema, await readRequestBody(event))
}

/**
 * Corps d'une modification partielle (PATCH) : seules les clés envoyées par le client sont conservées.
 * Zod 4 applique `.default()` et les transformations même aux champs absents : sans ce filtre, modifier
 * un seul champ réinitialiserait les autres (brouillon, prix, image…).
 */
export async function validatePatchBody<T extends ZodTypeAny>(event: H3Event, schema: T): Promise<Partial<z.infer<T>>> {
  const body = await readRequestBody(event)
  const parsed = validateInput(schema, body) as Record<string, unknown>
  const provided = new Set(body && typeof body === 'object' ? Object.keys(body) : [])
  return Object.fromEntries(Object.entries(parsed).filter(([key]) => provided.has(key))) as Partial<z.infer<T>>
}

export function validateQuery<T extends ZodTypeAny>(event: H3Event, schema: T): z.infer<T> {
  return validateInput(schema, getQuery(event))
}

export function validateParams<T extends ZodTypeAny>(event: H3Event, schema: T): z.infer<T> {
  return validateInput(schema, getRouterParams(event, { decode: true }))
}

// ─── Schémas réutilisables ─────────────────────────────────────────────────
// Format 8-4-4-4-12 (tolérant sur la version, comme Zod 3) : suffit à protéger les requêtes SQL.
export const uuidSchema = z.guid()
export const idParamSchema = z.object({ id: uuidSchema })
export const objectIdSchema = z.string().regex(/^[a-f\d]{24}$/i, 'Identifiant invalide.')
export const objectIdParamSchema = z.object({ id: objectIdSchema })
export const emailSchema = z.string().trim().toLowerCase().email().max(254)
/** Nouveau mot de passe : règles de `passwordPolicy.ts` (longueur, 72 octets, nom du site). */
export const passwordSchema = z.string()
  .max(256, 'Le mot de passe est trop long.')
  .superRefine((value, ctx) => {
    for (const message of passwordProblems(value)) ctx.addIssue({ code: 'custom', message })
  })
/** Chemin d'un fichier servi par notre proxy de stockage (`/s3/<dossier>/<fichier>`). */
export const storedFileUrlSchema = z.string().max(500).regex(/^\/s3\/[a-z-]+\/[\w.-]+$/, 'Fichier invalide.')
export const pageQuerySchema = z.object({
  page: z.coerce.number().int().min(1).max(10_000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
})

/** Échappe une chaîne pour l'utiliser telle quelle dans une RegExp (recherche MongoDB, etc.). */
export function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

/** Violation de contrainte d'unicité PostgreSQL (directe ou encapsulée par Drizzle). */
export function isUniqueViolation(error: unknown): boolean {
  const err = error as { code?: string, cause?: { code?: string } }
  return err?.code === '23505' || err?.cause?.code === '23505'
}

/** Neutralise les jokers d'un motif SQL LIKE/ILIKE (%, _ et barre oblique inverse). */
export function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, character => `\\${character}`)
}
