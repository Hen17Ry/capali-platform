<template>
  <div v-if="visible" class="verify-banner" role="status">
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="2" y="4" width="20" height="16" rx="2" /><path d="m22 7-10 6L2 7" /></svg>
    <p class="verify-banner__text">
      <strong>{{ $t('common.verify_banner.title') }}</strong> {{ $t('common.verify_banner.text', { email: user?.email }) }}
    </p>
    <button type="button" class="btn btn--outline btn--sm" :disabled="state === 'sending' || state === 'sent'" @click="resend">
      {{ state === 'sending' ? $t('common.verify_banner.sending') : state === 'sent' ? $t('common.verify_banner.sent') : $t('common.verify_banner.resend') }}
    </button>
    <p v-if="message" class="verify-banner__message" aria-live="polite">{{ message }}</p>
  </div>
</template>

<script setup lang="ts">
const { user } = useAuth()
const { t } = useI18n()
const visible = computed(() => user.value?.emailVerified === false)
const state = ref<'idle' | 'sending' | 'sent'>('idle')
const message = ref('')

async function resend() {
  state.value = 'sending'
  message.value = ''
  try {
    const response = await $fetch<{ message: string }>('/api/auth/resend-verification', { method: 'POST' })
    state.value = 'sent'
    message.value = response.message ? translateApiMessage(response.message) : t('common.verify_banner.sent_text')
  }
  catch (error) {
    state.value = 'idle'
    message.value = apiErrorMessage(error, t('common.verify_banner.failed'))
  }
}
</script>

<style scoped>
.verify-banner {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-3) var(--space-4);
  padding: var(--space-4) var(--space-5);
  margin-bottom: var(--space-6);
  border: 1px solid var(--gold-300);
  border-radius: var(--radius-xl);
  background: var(--gold-50);
  color: var(--gold-900);
}
.verify-banner svg { flex-shrink: 0; color: var(--gold-700); }
.verify-banner__text { flex: 1 1 260px; margin: 0; font-size: var(--text-sm); line-height: 1.5; }
.verify-banner__message { flex-basis: 100%; margin: 0; font-size: var(--text-sm); }
</style>
