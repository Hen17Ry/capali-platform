<template>
  <AccountAuthShell :tagline="$t('auth.brand_tagline')" wide>
    <div v-if="status === 'pending'" class="auth-loading" role="status">{{ $t('common.states.loading') }}</div>

    <section v-else-if="!pending" class="auth-expired">
      <h1 class="auth-title">{{ $t('auth.google_signup.title') }}</h1>
      <p role="alert">{{ $t('auth.google_signup.expired') }}</p>
      <NuxtLinkLocale to="/auth/login" class="btn btn--primary">{{ $t('auth.google_signup.restart') }}</NuxtLinkLocale>
    </section>

    <template v-else>
      <h1 class="auth-title">{{ $t('auth.google_signup.title') }}</h1>
      <p class="auth-subtitle">{{ $t('auth.google_signup.subtitle', { email: pending.email }) }}</p>
      <AccountRegistrationForm mode="google" :initial-name="pending.name" :loading="loading" :error="error" :submit-label="$t('auth.google_signup.submit')" @submit="complete" />
    </template>
  </AccountAuthShell>
</template>

<script setup lang="ts">
/**
 * Première connexion avec Google sans compte CAP ALI : statut, profil et consentement avant la création du compte
 * (cahier des charges §4.1). L'identité vérifiée par Google est gardée 15 minutes par le serveur.
 */
definePageMeta({ layout: false })
const { t } = useI18n()
useSeoMeta({ title: () => t('auth.google_signup.title'), robots: 'noindex' })

const { fetchSession } = useAuth()
const localePath = useLocalePath()
const { data, status } = await useFetch<{ data: { email: string, name: string } }>('/api/auth/google/pending', { server: false, lazy: true })
const pending = computed(() => data.value?.data ?? null)
const loading = ref(false)
const error = ref('')

async function complete(payload: Record<string, unknown>) {
  error.value = ''
  loading.value = true
  try {
    const result = await $fetch<{ data: { next: string } }>('/api/auth/google/complete', { method: 'POST', body: payload })
    await fetchSession()
    await navigateTo(localePath(result.data.next))
  }
  catch (failure) {
    error.value = apiErrorMessage(failure, t('auth.register.errors.failed'))
    loading.value = false
  }
}
</script>

<style scoped>
.auth-title { font-family: var(--font-serif); font-size: var(--text-2xl); font-weight: 700; color: var(--neutral-900); margin-bottom: var(--space-1); }
.auth-subtitle { font-size: var(--text-sm); color: var(--neutral-600); margin-bottom: var(--space-6); }
.auth-loading { text-align: center; color: var(--neutral-600); }
.auth-expired { display: flex; flex-direction: column; gap: var(--space-4); align-items: flex-start; font-size: var(--text-sm); color: var(--neutral-700); }
</style>
