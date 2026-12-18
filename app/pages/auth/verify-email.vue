<template>
  <AccountAuthShell :tagline="$t('auth.brand_tagline')">
    <div role="status" aria-live="polite">
      <h1 class="auth-card__title">{{ $t('auth.verify.title') }}</h1>
      <p v-if="state === 'checking'" class="auth-card__subtitle">{{ $t('auth.verify.checking') }}</p>
      <div v-else-if="state === 'done'" class="auth-alert auth-alert--success">{{ $t('auth.verify.done') }}</div>
      <div v-else class="auth-alert auth-alert--error">
        {{ message }}
        <p class="auth-alert__action">{{ $t('auth.verify.resend_hint') }}</p>
        <p class="auth-alert__action">
          <NuxtLinkLocale to="/auth/login" class="btn btn--primary btn--sm">{{ $t('auth.verify.go_login') }}</NuxtLinkLocale>
        </p>
      </div>
    </div>
  </AccountAuthShell>
</template>

<script setup lang="ts">
definePageMeta({ layout: false })
const { t } = useI18n()
const localePath = useLocalePath()
useSeoMeta({ title: () => t('auth.verify.title'), robots: 'noindex, nofollow' })

// Le jeton est dans le fragment (#token=…) : jamais envoyé au serveur avec la page, donc absent des journaux
// d'accès et de l'en-tête Referer. Il est retiré de la barre d'adresse dès sa lecture.
const state = ref<'checking' | 'done' | 'error'>('checking')
const message = ref('')

onMounted(async () => {
  const token = new URLSearchParams(window.location.hash.slice(1)).get('token') ?? ''
  if (window.location.hash) window.history.replaceState(window.history.state, '', window.location.pathname)
  if (!token) {
    state.value = 'error'
    message.value = t('auth.verify.missing')
    return
  }
  try {
    await $fetch('/api/auth/verify-email', { method: 'POST', body: { token } })
    state.value = 'done'
    await navigateTo(localePath('/dashboard?verification=success'), { replace: true })
  }
  catch (error) {
    state.value = 'error'
    message.value = apiErrorMessage(error, t('auth.verify.failed'))
  }
})
</script>

<style scoped>
@import '~/assets/css/auth-card.css';

.auth-alert__action { margin-top: var(--space-3); }
</style>
