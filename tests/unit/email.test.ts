import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { escapeHtml, html, htmlToText, raw, safeUrl } from '~~/server/emails/html'
import { resetConfigCache } from '~~/server/utils/config'
import { emailService, sendBulk, senderFor, setEmailTransport } from '~~/server/utils/email'
import { verifySignedToken } from '~~/server/utils/tokens'
import { MemoryTransport } from '../helpers/email'

let transport: MemoryTransport

beforeEach(() => {
  vi.stubEnv('NUXT_PUBLIC_APP_URL', 'https://capali.org')
  vi.stubEnv('NUXT_EMAIL_FROM', 'CAP ALI <contact@capali.org>')
  vi.stubEnv('NUXT_APP_SECRET', 's'.repeat(64))
  vi.stubEnv('NUXT_ADMIN_NOTIFICATION_EMAIL', 'equipe@capali.org')
  resetConfigCache()
  transport = new MemoryTransport()
  setEmailTransport(transport)
})
afterEach(() => {
  setEmailTransport(null)
  resetConfigCache()
})

describe('gabarits HTML', () => {
  it('échappe toute valeur interpolée', () => {
    expect(html`<p>${'<script>alert("x")</script>'}</p>`.value).toBe('<p>&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;</p>')
    expect(escapeHtml(`Tom & "Jerry" <it's>`)).toBe('Tom &amp; &quot;Jerry&quot; &lt;it&#39;s&gt;')
  })

  it('n\'insère tel quel que le HTML explicitement marqué sûr', () => {
    expect(html`<div>${raw('<b>ok</b>')}${html`<i>${'<x>'}</i>`}</div>`.value).toBe('<div><b>ok</b><i>&lt;x&gt;</i></div>')
  })

  it('neutralise les liens dangereux', () => {
    expect(safeUrl('javascript:alert(1)')).toBe('#')
    expect(safeUrl('data:text/html,x')).toBe('#')
    expect(safeUrl('https://capali.org/forum')).toBe('https://capali.org/forum')
    expect(safeUrl('mailto:contact@capali.org')).toBe('mailto:contact@capali.org')
  })

  it('produit une version texte lisible avec les liens', () => {
    const text = htmlToText('<p>Bonjour</p><p><a href="https://capali.org">Voir le site</a></p>')
    expect(text).toContain('Bonjour')
    expect(text).toContain('Voir le site (https://capali.org)')
  })
})

describe('senderFor', () => {
  it('dérive l\'expéditeur de chaque catégorie du domaine configuré', () => {
    expect(senderFor('mentorship', 'CAP ALI <contact@capali.org>')).toBe('CAP ALI Mentorat <mentorship@capali.org>')
    expect(senderFor('donations', 'contact@capali.org')).toBe('CAP ALI Dons <donations@capali.org>')
  })

  it('garde l\'adresse de test Resend telle quelle', () => {
    expect(senderFor('mentorship', 'CAP ALI <onboarding@resend.dev>')).toBe('CAP ALI <onboarding@resend.dev>')
  })
})

describe('emailService', () => {
  it('échappe le contenu saisi par les membres (titre de discussion, nom)', async () => {
    await emailService.sendForumMention('alice@example.com', '<img src=x onerror=alert(1)>', '<b>Bob</b>', '6b1142603b9e574203581985')
    const [email] = transport.sent
    expect(email?.html).not.toContain('<img src=x')
    expect(email?.html).toContain('&lt;img src=x onerror=alert(1)&gt;')
    expect(email?.html).not.toContain('<b>Bob</b>')
    expect(email?.html).toContain('https://capali.org/forum/6b1142603b9e574203581985')
  })

  it('ne lève jamais d\'erreur : un échec d\'envoi renvoie false', async () => {
    transport.failNext = 1
    await expect(emailService.sendWelcomeEmail('alice@example.com', 'Alice')).resolves.toBe(false)
    await expect(emailService.sendWelcomeEmail('alice@example.com', 'Alice')).resolves.toBe(true)
  })

  it('ajoute les en-têtes de désinscription en un clic aux alertes', async () => {
    await emailService.sendNewResourceAlert([{ id: 'user-1', email: 'alice@example.com' }], 'Ouvrir un compte', 'https://capali.org/resources/1')
    const [email] = transport.sent
    expect(email?.headers?.['List-Unsubscribe-Post']).toBe('List-Unsubscribe=One-Click')
    const link = email?.headers?.['List-Unsubscribe']?.slice(1, -1) ?? ''
    expect(link.startsWith('https://capali.org/api/unsubscribe?kind=alerts&token=')).toBe(true)
    expect(verifySignedToken('unsubscribe:alerts', new URL(link).searchParams.get('token')!)).toBe('user-1')
  })

  it('envoie les alertes administrateur à l\'adresse configurée', async () => {
    await emailService.sendAdminAlert('Nouveau mentor', 'À valider')
    expect(transport.to('equipe@capali.org')).toHaveLength(1)
  })
})

describe('sendBulk', () => {
  const message = (to: string) => ({ to, email: { subject: 'Info', html: '<p>Info</p>', text: 'Info' } })

  it('envoie un email individuel par destinataire, par lots', async () => {
    const result = await sendBulk('hello', ['a@x.fr', 'b@x.fr', 'c@x.fr', 'd@x.fr', 'e@x.fr'].map(message), { batchSize: 2, pauseMs: 0 })
    expect(result).toEqual({ sent: 5, failed: 0 })
    expect(transport.batches.map(batch => batch.length)).toEqual([2, 2, 1])
    // Aucun destinataire ne voit les autres : un seul « to » par email, pas de copie.
    for (const email of transport.sent) expect(email.to).not.toContain(',')
  })

  it('continue après un lot en échec et compte les échecs', async () => {
    transport.failNext = 1
    const result = await sendBulk('hello', ['a@x.fr', 'b@x.fr', 'c@x.fr'].map(message), { batchSize: 2, pauseMs: 0 })
    expect(result).toEqual({ sent: 1, failed: 2 })
  })

  it('ne dépasse jamais 100 emails par lot (limite Resend)', async () => {
    await sendBulk('hello', Array.from({ length: 150 }, (_, index) => message(`m${index}@x.fr`)), { batchSize: 500, pauseMs: 0 })
    expect(transport.batches.map(batch => batch.length)).toEqual([100, 50])
  })
})
