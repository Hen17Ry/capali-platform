/**
 * Non-régression fonctionnelle (contre-audit, §6) : routes qu'aucun autre test d'API n'appelait.
 * Annuaire des mentors, réponses du forum, conversations, tableau de bord, renvoi de confirmation,
 * galeries et listes du back-office.
 */
import { eq } from 'drizzle-orm'
import { describe, expect, it } from 'vitest'
import { ApiClient } from './client'
import {
  createMentor,
  createUser,
  db,
  MENTORSHIP_MESSAGE,
  schema,
  signedIn,
  signedInAdmin,
  signedInMentor,
  uniqueEmail,
} from './db'

async function acceptedMentorship(menteeId: string, mentorId: string) {
  const [row] = await db
    .insert(schema.mentorshipRequests)
    .values({
      menteeId,
      mentorId,
      message: MENTORSHIP_MESSAGE,
      status: 'accepted',
      expiresAt: new Date(Date.now() + 86_400_000),
    })
    .returning()
  return row!
}

describe('annuaire des mentors', () => {
  it('ne montre que les mentors validés, disponibles et actifs, sans données privées', async () => {
    const name = `Mentor ${uniqueEmail('n').slice(0, 10)}`
    const visible = await createMentor({}, { name: `${name} visible` })
    const notValidated = await createMentor(
      { isValidated: false, validatedAt: null },
      { name: `${name} non validé` }
    )
    const paused = await createMentor({ isPaused: true }, { name: `${name} en pause` })
    const suspended = await createMentor({}, { name: `${name} suspendu`, suspendedAt: new Date() })

    const list = await new ApiClient().get('/api/mentors')
    expect(list.status).toBe(200)
    const ids = (list.body.data as Array<{ id: string }>).map((mentor) => mentor.id)
    expect(ids).toContain(visible.id)
    for (const hidden of [notValidated, paused, suspended]) expect(ids).not.toContain(hidden.id)
    expect(JSON.stringify(list.body)).not.toMatch(/email|passwordHash|maxMentees|phone/)

    expect((await new ApiClient().get(`/api/mentors/${visible.id}`)).status).toBe(200)
    expect((await new ApiClient().get(`/api/mentors/${notValidated.id}`)).status).toBe(404)
    expect((await new ApiClient().get(`/api/mentors/${paused.id}`)).status).toBe(404)
  })

  it('les recommandations exigent une session et excluent le membre lui-même', async () => {
    expect((await new ApiClient().get('/api/mentors/recommended')).status).toBe(401)
    const { user, client } = await signedInMentor()
    const response = await client.get('/api/mentors/recommended')
    expect(response.status).toBe(200)
    expect((response.body.data as Array<{ id: string }>).map((mentor) => mentor.id)).not.toContain(
      user.id
    )
    // Au plus trois suggestions (scénario 3.1 : « 2 à 3 mentors compatibles »).
    expect((response.body.data as unknown[]).length).toBeLessThanOrEqual(3)
  })
})

describe('réponses du forum', () => {
  async function threadWithReply() {
    const { client: author } = await signedIn()
    const thread = await author.post('/api/forum/threads', {
      title: 'Ouvrir un compte bancaire',
      content: 'Quelle banque accepte les étudiants sans garant ?',
      category: 'Général',
    })
    const reply = await author.post(`/api/forum/threads/${thread.body.data._id}/posts`, {
      content: 'Essayez une banque en ligne.',
    })
    return {
      author,
      threadId: thread.body.data._id as string,
      postId: reply.body.data._id as string,
    }
  }

  it("seuls l'auteur et un administrateur peuvent modifier ou supprimer une réponse", async () => {
    const { author, threadId, postId } = await threadWithReply()
    const { client: other } = await signedIn()
    expect(
      (await other.put(`/api/forum/posts/${postId}`, { content: 'Modifié par un tiers' })).status
    ).toBe(403)
    expect((await other.delete(`/api/forum/posts/${postId}`)).status).toBe(403)

    const edit = await author.put(`/api/forum/posts/${postId}`, {
      content: 'Essayez plutôt une néobanque.',
    })
    expect(edit.status).toBe(200)
    expect(edit.body.data.content).toBe('Essayez plutôt une néobanque.')

    const { client: admin } = await signedInAdmin()
    expect((await admin.delete(`/api/forum/posts/${postId}`)).status).toBe(200)
    const thread = await new ApiClient().get(`/api/forum/threads/${threadId}`)
    expect(thread.body.data.replyCount ?? thread.body.data.thread?.replyCount).toBe(0)
  })
})

describe('conversations', () => {
  it('ne liste que les relations acceptées du membre, avec le nombre de messages non lus', async () => {
    const { user: mentee, client } = await signedIn()
    const { user: mentor, client: mentorClient } = await signedInMentor()
    const mentorship = await acceptedMentorship(mentee.id, mentor.id)
    const otherMentor = await createMentor()
    const stranger = await createUser()
    await acceptedMentorship(stranger.id, otherMentor.id)
    await mentorClient.post(`/api/messages/${mentorship.id}`, {
      type: 'text',
      content: 'Bienvenue !',
    })

    const response = await client.get('/api/messages/conversations')
    expect(response.status).toBe(200)
    const conversations = response.body.data as Array<{
      id: string
      partnerId: string
      unreadCount: number
      lastMessage: string
    }>
    expect(conversations.map((conversation) => conversation.id)).toEqual([mentorship.id])
    expect(conversations[0]).toMatchObject({
      partnerId: mentor.id,
      unreadCount: 1,
      lastMessage: 'Bienvenue !',
    })
    expect((await new ApiClient().get('/api/messages/conversations')).status).toBe(401)
  })
})

describe('tableau de bord', () => {
  it('exige une session et adapte les chiffres au rôle', async () => {
    expect((await new ApiClient().get('/api/user/dashboard-stats')).status).toBe(401)
    const { client: member } = await signedIn()
    expect(Object.keys((await member.get('/api/user/dashboard-stats')).body).sort()).toEqual([
      'activeForumMembers',
      'totalResources',
      'upcomingEvents',
    ])
    const { client: mentor } = await signedInMentor()
    expect(Object.keys((await mentor.get('/api/user/dashboard-stats')).body).sort()).toEqual([
      'activeMentees',
      'pendingRequests',
    ])
  })
})

describe('renvoi du lien de confirmation', () => {
  it("refusé si l'adresse est déjà confirmée, limité à 3 envois par heure sinon", async () => {
    const { client: verified } = await signedIn()
    expect((await verified.post('/api/auth/resend-verification')).status).toBe(400)

    const { client } = await signedIn({ emailVerifiedAt: null })
    const statuses: number[] = []
    for (let i = 0; i < 4; i++)
      statuses.push((await client.post('/api/auth/resend-verification')).status)
    expect(statuses).toEqual([200, 200, 200, 429])
  })
})

describe('galeries', () => {
  it('sont publiques, et une galerie inconnue renvoie 404', async () => {
    const [evt] = await db
      .insert(schema.events)
      .values({ title: "Soirée d'accueil", type: 'france', city: 'Paris', eventDate: new Date() })
      .returning()
    const [gallery] = await db
      .insert(schema.galleries)
      .values({ eventId: evt!.id, description: 'Photos', images: ['/s3/galleries/a.jpg'] })
      .returning()

    const list = await new ApiClient().get('/api/galleries')
    expect((list.body.data as Array<{ id: string }>).some((item) => item.id === gallery!.id)).toBe(
      true
    )
    expect((await new ApiClient().get(`/api/galleries/${gallery!.id}`)).body.data.eventTitle).toBe(
      "Soirée d'accueil"
    )
    expect((await new ApiClient().get(`/api/galleries/by-event/${evt!.id}`)).status).toBe(200)
    expect(
      (await new ApiClient().get('/api/galleries/00000000-0000-4000-8000-000000000000')).status
    ).toBe(404)
  })
})

describe('listes du back-office', () => {
  it('dons, participants et conversations : visibles des administrateurs seulement', async () => {
    const [evt] = await db
      .insert(schema.events)
      .values({ title: 'Forum emploi', type: 'online', eventDate: new Date() })
      .returning()
    await db
      .insert(schema.eventAttendees)
      .values({
        eventId: evt!.id,
        name: 'Awa Koffi',
        email: uniqueEmail('participante'),
        paymentStatus: 'free',
      })
    const paths = [
      '/api/admin/donations',
      `/api/admin/events/${evt!.id}/attendees`,
      '/api/admin/messages',
    ]

    const { client: member } = await signedIn()
    for (const path of paths) expect((await member.get(path)).status).toBe(403)
    const { client: admin } = await signedInAdmin()
    for (const path of paths) expect((await admin.get(path)).status).toBe(200)
    const attendees = await admin.get(`/api/admin/events/${evt!.id}/attendees`)
    expect(JSON.stringify(attendees.body)).toContain('Awa Koffi')
  })
})

describe('comptes supprimés', () => {
  it("un compte supprimé disparaît de l'annuaire des mentors", async () => {
    const mentor = await createMentor()
    await db
      .update(schema.users)
      .set({ deletedAt: new Date() })
      .where(eq(schema.users.id, mentor.id))
    const ids = (
      (await new ApiClient().get('/api/mentors')).body.data as Array<{ id: string }>
    ).map((item) => item.id)
    expect(ids).not.toContain(mentor.id)
  })
})

describe('newsletter et statut des membres (back-office)', () => {
  it("l'envoi ne vise que l'audience : une adresse hors audience est ignorée", async () => {
    const { client: admin } = await signedInAdmin()
    const reader = await createUser({ email: uniqueEmail('lectrice') })
    const outsider = uniqueEmail('hors-audience')
    const message = { subject: 'Nouvelles de décembre', html: '<p>Bonjour à toutes et à tous.</p>' }

    expect(
      (await admin.post('/api/admin/newsletter/send', { ...message, recipientEmails: [outsider] }))
        .status
    ).toBe(400)
    const sent = await admin.post('/api/admin/newsletter/send', {
      ...message,
      recipientEmails: [reader.email, outsider],
    })
    expect(sent.status).toBe(200)
    expect(sent.body.message).toContain('1 destinataire')

    // Envoi de masse tracé : objet et nombre de destinataires, sans aucune adresse.
    const entries = await db.select().from(schema.auditLogs).where(eq(schema.auditLogs.action, 'admin.newsletter_sent'))
    const entry = entries.find(item => (item.metadata as { subject?: string } | null)?.subject === message.subject)
    expect(entry?.metadata).toEqual({ subject: message.subject, recipients: 1 })
    expect(JSON.stringify(entry)).not.toContain(reader.email)
  })

  it('suspendre puis réactiver un membre depuis sa fiche', async () => {
    const { client: admin } = await signedInAdmin()
    const { user, client } = await signedIn()
    expect(
      (await admin.post(`/api/admin/users/${user.id}/status`, { status: 'suspended' })).status
    ).toBe(200)
    expect((await client.get('/api/auth/me')).status).toBe(401)
    expect(
      (
        await new ApiClient().post('/api/auth/login', {
          email: user.email,
          password: 'motdepasse123',
        })
      ).status
    ).toBe(403)

    expect(
      (await admin.post(`/api/admin/users/${user.id}/status`, { status: 'active' })).status
    ).toBe(200)
    const again = new ApiClient()
    await again.login(user.email)
    expect((await again.get('/api/auth/me')).status).toBe(200)
  })
})
