<template>
  <div class="donate-success">
    <div class="container text-center py-20">
      <div class="icon-wrapper">
        <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="text-green-500"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/></svg>
      </div>
      <h1 class="text-4xl font-serif font-bold text-neutral-900 mb-4">Merci pour votre don !</h1>
      <p class="text-lg text-neutral-600 mb-8 max-w-lg mx-auto">
        Votre générosité nous permet de continuer à accompagner la jeunesse africaine. Vous recevrez très bientôt un reçu de votre paiement par email.
      </p>
      <p v-if="statusMessage" class="payment-status mb-8 max-w-lg mx-auto" :class="`payment-status--${verification}`" role="status">
        {{ statusMessage }}
      </p>
      <NuxtLinkLocale to="/" class="btn btn--primary">
        Retour à l'accueil
      </NuxtLinkLocale>
    </div>
  </div>
</template>

<script setup lang="ts">
const route = useRoute()

useHead({
  title: 'Merci pour votre don !'
})

/**
 * La confirmation par le navigateur accélère l'affichage mais n'est pas nécessaire : le serveur confirme le
 * paiement de lui-même (webhook du prestataire puis rapprochement automatique), même si cette page n'est jamais vue.
 */
type Verification = 'idle' | 'checking' | 'confirmed' | 'pending' | 'error'
const verification = ref<Verification>('idle')
const statusMessage = computed(() => ({
  idle: '',
  checking: 'Vérification de votre paiement…',
  confirmed: 'Paiement confirmé.',
  pending: 'Votre paiement est en cours de confirmation auprès de l\'opérateur. Vous recevrez votre reçu par email dès qu\'il sera confirmé : inutile de payer à nouveau.',
  error: 'Nous n\'avons pas pu confirmer ce paiement depuis cette page. S\'il a bien été débité, il sera confirmé automatiquement et vous recevrez votre reçu par email.',
})[verification.value])

const RETRY_DELAYS_MS = [3000, 10_000, 30_000]

async function verifyWithRetry(url: string, body: Record<string, unknown>) {
  verification.value = 'checking'
  for (let attempt = 0; ; attempt++) {
    try {
      const res = await $fetch<{ status: string }>(url, { method: 'POST', body })
      verification.value = res.status === 'completed' || res.status === 'already_completed' ? 'confirmed' : 'pending'
      if (verification.value === 'confirmed' || attempt >= RETRY_DELAYS_MS.length) return
    }
    catch (err: any) {
      const status = err?.statusCode ?? err?.response?.status
      // Erreur définitive (paiement refusé, transaction invalide) : inutile de réessayer.
      if ((status && status < 500 && status !== 429) || attempt >= RETRY_DELAYS_MS.length) {
        verification.value = 'error'
        return
      }
    }
    await new Promise(resolve => setTimeout(resolve, RETRY_DELAYS_MS[attempt]))
  }
}

onMounted(async () => {
  const method = route.query.method as string
  const sessionId = route.query.session_id
  const transactionId = route.query.transaction_id
  const donationId = route.query.donation_id

  if (method === 'kkiapay' && transactionId && donationId) {
    await verifyWithRetry('/api/donate/verify-kkiapay', { transactionId, donationId })
  }
  else if (sessionId) {
    await verifyWithRetry('/api/donate/verify', { sessionId })
  }
})
</script>

<style scoped>
.donate-success {
  min-height: 70vh;
  display: flex;
  align-items: center;
  justify-content: center;
  background: var(--neutral-50);
}
.icon-wrapper {
  width: 96px;
  height: 96px;
  background: var(--green-100);
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  margin: 0 auto var(--space-6);
  animation: scale-up 0.5s cubic-bezier(0.175, 0.885, 0.32, 1.275);
}
.icon-wrapper svg {
  color: var(--green-600);
  width: 48px;
  height: 48px;
}
.payment-status {
  padding: var(--space-3) var(--space-4);
  border-radius: var(--radius-md);
  background: var(--neutral-0);
  border: 1px solid var(--neutral-200);
  color: var(--neutral-700);
}
.payment-status--confirmed {
  border-color: var(--green-600);
  color: var(--green-800);
}
@keyframes scale-up {
  0% { transform: scale(0); }
  100% { transform: scale(1); }
}
</style>
