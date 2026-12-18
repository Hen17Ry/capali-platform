import bcrypt from 'bcryptjs'
import { describe, expect, it } from 'vitest'
import { donationRequestSchema, eurToCents, eurToXof, kkiapayTransactionIdSchema, stripeSessionIdSchema } from '~~/server/utils/payments'
import { BCRYPT_ROUNDS, hashUserPassword, needsRehash, verifyAgainstDummy, verifyUserPassword } from '~~/server/utils/password'
import { getClientIp, ipBucket } from '~~/server/utils/rateLimit'
import { fakeEvent } from '../helpers/h3'

describe('getClientIp', () => {
  it('ignore X-Forwarded-For sans proxy de confiance (en-tête falsifiable)', () => {
    const event = fakeEvent({ remoteAddress: '198.51.100.7', headers: { 'x-forwarded-for': '1.2.3.4' } })
    expect(getClientIp(event, 0)).toBe('198.51.100.7')
  })

  it('derrière un proxy, prend l\'adresse ajoutée par ce proxy et non celle fournie par le client', () => {
    const event = fakeEvent({ remoteAddress: '172.18.0.2', headers: { 'x-forwarded-for': '6.6.6.6, 203.0.113.50' } })
    expect(getClientIp(event, 1)).toBe('203.0.113.50')
  })

  it('normalise les adresses IPv4 encapsulées en IPv6', () => {
    expect(getClientIp(fakeEvent({ remoteAddress: '::ffff:203.0.113.9' }), 0)).toBe('203.0.113.9')
  })
})

// bcrypt au coût 12 : plusieurs centaines de millisecondes par hachage, davantage sous la couverture de code
// ou sur une machine chargée (CI). Délai explicite pour éviter les échecs intermittents.
describe('ipBucket (limites par IP)', () => {
  it('IPv4 : l\'adresse elle-même', () => {
    expect(ipBucket('203.0.113.9')).toBe('203.0.113.9')
  })

  it('IPv6 : le préfixe /64, quelle que soit l\'écriture', () => {
    expect(ipBucket('2001:db8:1:2::1')).toBe('2001:0db8:0001:0002::/64')
    expect(ipBucket('2001:0DB8:0001:0002:ffff:ffff:ffff:ffff')).toBe('2001:0db8:0001:0002::/64')
    expect(ipBucket('2001:db8:1:3::1')).not.toBe(ipBucket('2001:db8:1:2::1'))
    expect(ipBucket('::1')).toBe('0000:0000:0000:0000::/64')
    expect(ipBucket('fe80::1%eth0')).toBe('fe80:0000:0000:0000::/64')
  })

  it('valeur inattendue : inchangée', () => {
    expect(ipBucket('unknown')).toBe('unknown')
  })
})

describe('mots de passe', { timeout: 30_000 }, () => {
  it('hache avec le coût configuré et vérifie', async () => {
    const hash = await hashUserPassword('motdepasse123')
    expect(bcrypt.getRounds(hash)).toBe(BCRYPT_ROUNDS)
    expect(await verifyUserPassword('motdepasse123', hash)).toBe(true)
    expect(await verifyUserPassword('mauvais', hash)).toBe(false)
  })

  it('demande un nouveau hachage pour les anciens coûts faibles', async () => {
    expect(needsRehash(await bcrypt.hash('x', 4))).toBe(true)
    expect(needsRehash(await bcrypt.hash('x', BCRYPT_ROUNDS))).toBe(false)
  })

  it('verifyAgainstDummy prend du temps mais échoue toujours (comptes inconnus)', async () => {
    expect(await verifyAgainstDummy('nimporte-quoi')).toBe(false)
  })
})

describe('paiements', () => {
  it('convertit les montants sans erreur d\'arrondi', () => {
    expect(eurToCents(19)).toBe(1900)
    expect(eurToXof(10)).toBe(6560)
  })

  it('n\'accepte que des montants entiers et raisonnables', () => {
    const donor = { firstName: 'Awa', lastName: 'K.', email: 'awa@example.com' }
    expect(donationRequestSchema.safeParse({ ...donor, amount: '25' }).success).toBe(true)
    expect(donationRequestSchema.safeParse({ ...donor, amount: 10.5 }).success).toBe(false)
    expect(donationRequestSchema.safeParse({ ...donor, amount: 0 }).success).toBe(false)
    expect(donationRequestSchema.safeParse({ ...donor, amount: -5 }).success).toBe(false)
    expect(donationRequestSchema.safeParse({ ...donor, amount: 1_000_000 }).success).toBe(false)
  })

  it('valide le format des identifiants de paiement', () => {
    expect(stripeSessionIdSchema.safeParse('cs_test_a1B2c3D4e5F6g7H8').success).toBe(true)
    expect(stripeSessionIdSchema.safeParse('cs_test_../../v1/charges').success).toBe(false)
    expect(kkiapayTransactionIdSchema.safeParse('tx_123-abc').success).toBe(true)
    expect(kkiapayTransactionIdSchema.safeParse('123?status=SUCCESS').success).toBe(false)
  })
})
