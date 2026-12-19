import type { EmailTransport, OutgoingEmail } from '~~/server/utils/email'

/** Transport d'email de test : garde les messages en mémoire, et peut simuler une panne. */
export class MemoryTransport implements EmailTransport {
  sent: OutgoingEmail[] = []
  batches: OutgoingEmail[][] = []
  failNext = 0

  async send(email: OutgoingEmail) {
    if (this.failNext > 0) {
      this.failNext--
      throw new Error('panne simulée')
    }
    this.sent.push(email)
  }

  async sendBatch(emails: OutgoingEmail[]) {
    if (this.failNext > 0) {
      this.failNext--
      throw new Error('panne simulée')
    }
    this.batches.push(emails)
    this.sent.push(...emails)
  }

  to(address: string) {
    return this.sent.filter(email => email.to === address)
  }
}
