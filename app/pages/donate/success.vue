<template>
  <div class="donate-success">
    <div class="container text-center py-20">
      <div class="icon-wrapper" aria-hidden="true">
        <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z" /></svg>
      </div>
      <h1 class="text-4xl font-serif font-bold text-neutral-900 mb-4">{{ $t(`content.donation_result.title.${verification}`) }}</h1>
      <p class="payment-status mb-8 max-w-lg mx-auto" :class="`payment-status--${verification}`" role="status">
        {{ $t(`content.donation_result.text.${verification}`) }}
      </p>
      <NuxtLinkLocale to="/" class="btn btn--primary">{{ $t('common.misc.back_home') }}</NuxtLinkLocale>
    </div>
  </div>
</template>

<script setup lang="ts">
const route = useRoute()

const { t } = useI18n()
useSeoMeta({ title: () => t('content.donation_result.seo'), robots: 'noindex' })

/**
 * La confirmation par le navigateur accélère l'affichage mais n'est pas nécessaire : le serveur confirme le
 * paiement de lui-même (webhook du prestataire puis rapprochement automatique), même si cette page n'est jamais vue.
 */
type Verification = 'idle' | 'checking' | 'confirmed' | 'pending' | 'error'
const verification = ref<Verification>('idle')
const RETRY_DELAYS_MS = [3000, 10_000, 30_000]

async function verifyWithRetry(url: string, body: Record<string, unknown>) {
  verification.value = 'checking'
  for (let attempt = 0; ; attempt++) {
    try {
      const res = await $fetch<{ status: string }>(url, { method: 'POST', body })
      verification.value = res.status === 'completed' || res.status === 'already_completed' ? 'confirmed' : 'pending'
      if (verification.value === 'confirmed' || attempt >= RETRY_DELAYS_MS.length) return
    }
    catch (err) {
      const status = (err as { statusCode?: number }).statusCode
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
