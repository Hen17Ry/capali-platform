import { createError, getQuery, getRouterParams, readBody, type H3Event } from 'h3'
import { z, type ZodTypeAny } from 'zod'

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
const GENERIC = '\u200B'

function genericMessage(issue: z.ZodIssueOptionalMessage, ctx: z.ErrorMapCtx): string {
  switch (issue.code) {
    case z.ZodIssueCode.invalid_type:
      if (issue.received === 'undefined' || issue.received === 'null') return 'champ obligatoire.'
      return 'format invalide.'
    case z.ZodIssueCode.invalid_string:
      if (issue.validation === 'email') return 'adresse email invalide.'
      if (issue.validation === 'url') return 'adresse web invalide.'
      if (issue.validation === 'uuid') return 'identifiant invalide.'
      return 'format invalide.'
    case z.ZodIssueCode.too_small:
      if (issue.type === 'string') return `au moins ${issue.minimum} caractère(s).`
      if (issue.type === 'array') return `au moins ${issue.minimum} élément(s).`
      return `valeur minimale : ${issue.minimum}.`
    case z.ZodIssueCode.too_big:
      if (issue.type === 'string') return `au plus ${issue.maximum} caractère(s).`
      if (issue.type === 'array') return `au plus ${issue.maximum} élément(s).`
      return `valeur maximale : ${issue.maximum}.`
    case z.ZodIssueCode.invalid_enum_value:
    case z.ZodIssueCode.not_multiple_of:
      return 'valeur non autorisée.'
    case z.ZodIssueCode.invalid_date:
      return 'date invalide.'
    default:
      return ctx.defaultError
  }
}

const frenchErrorMap: z.ZodErrorMap = (issue, ctx) => ({ message: GENERIC + genericMessage(issue, ctx) })
z.setErrorMap(frenchErrorMap)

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

function formatIssue(issue: { path: (string | number)[], message: string }): string {
  if (!issue.message.startsWith(GENERIC)) return issue.message
  const field = [...issue.path].reverse().find(segment => typeof segment === 'string') as string | undefined
  const label = field ? (FIELD_LABELS[field] ?? field) : 'Valeur'
  return `${label} : ${issue.message.slice(GENERIC.length)}`
}

/** Valide une donnée avec Zod ; lève une 400 `VALIDATION_ERROR` avec le détail des champs. */
export function validateInput<T extends ZodTypeAny>(schema: T, input: unknown): z.infer<T> {
  const result = schema.safeParse(input)
  if (!result.success) {
    const issues = result.error.issues.map(issue => ({ path: issue.path.join('.'), message: formatIssue(issue) }))
    throw httpError(400, issues[0]?.message ?? 'Données invalides.', 'VALIDATION_ERROR', { issues })
  }
  return result.data
}

export async function validateBody<T extends ZodTypeAny>(event: H3Event, schema: T): Promise<z.infer<T>> {
  let body: unknown
  try {
    body = await readBody(event)
  }
  catch {
    throw httpError(400, 'Corps de requête invalide.', 'VALIDATION_ERROR')
  }
  return validateInput(schema, body ?? {})
}

export function validateQuery<T extends ZodTypeAny>(event: H3Event, schema: T): z.infer<T> {
  return validateInput(schema, getQuery(event))
}

export function validateParams<T extends ZodTypeAny>(event: H3Event, schema: T): z.infer<T> {
  return validateInput(schema, getRouterParams(event, { decode: true }))
}

// ─── Schémas réutilisables ─────────────────────────────────────────────────
export const uuidSchema = z.string().uuid()
export const idParamSchema = z.object({ id: uuidSchema })
export const objectIdSchema = z.string().regex(/^[a-f\d]{24}$/i, 'Identifiant invalide.')
export const objectIdParamSchema = z.object({ id: objectIdSchema })
export const emailSchema = z.string().trim().toLowerCase().email().max(254)
export const passwordSchema = z.string()
  .min(8, 'Le mot de passe doit contenir au moins 8 caractères.')
  .max(128, 'Le mot de passe est trop long.')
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
