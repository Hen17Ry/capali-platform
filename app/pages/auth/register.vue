<template>
  <AccountAuthShell :tagline="$t('auth.brand_tagline')" wide>
    <template v-if="!sentTo">
      <h1 class="auth-title">{{ $t('auth.register.title') }}</h1>
      <p class="auth-subtitle">{{ $t('auth.register.subtitle') }}</p>

      <AccountGoogleButton class="auth-google" />
      <p v-if="googleShown" class="auth-or"><span>{{ $t('auth.or') }}</span></p>

      <AccountRegistrationForm :loading="loading" :error="error" @submit="register" />

      <p class="auth-footer">
        {{ $t('auth.register.have_account') }}
        <NuxtLinkLocale to="/auth/login" class="auth-link">{{ $t('auth.register.sign_in') }}</NuxtLinkLocale>
      </p>
    </template>

    <!-- Réponse identique pour une adresse nouvelle ou déjà inscrite (PD-02) : aucune information sur les comptes. -->
    <section v-else class="auth-done" aria-live="polite">
      <div class="auth-done__icon" aria-hidden="true">✉️</div>
      <h1 class="auth-title">{{ $t('auth.register.done.title') }}</h1>
      <p>{{ $t('auth.register.done.text', { email: sentTo }) }}</p>
      <p>{{ $t('auth.register.done.existing') }}</p>
      <p v-if="mentor">{{ $t('auth.register.done.mentor') }}</p>
      <p class="auth-done__hint">{{ $t('auth.register.done.spam') }}</p>
      <NuxtLinkLocale to="/auth/login" class="btn btn--primary btn--lg">{{ $t('auth.register.done.login') }}</NuxtLinkLocale>
    </section>
  </AccountAuthShell>
</template>

<script setup lang="ts">
definePageMeta({ layout: false })
const { t } = useI18n()
useSeoMeta({ title: () => t('auth.register.title') })

const { register: createAccount } = useAuth()
const loading = ref(false)
const error = ref('')
const sentTo = ref('')
const mentor = ref(false)
const { data: providers } = useNuxtData<{ data: { google: boolean } }>('auth-providers')
const googleShown = computed(() => providers.value?.data.google === true)

async function register(payload: Record<string, unknown>) {
  error.value = ''
  loading.value = true
  try {
    const { email } = await createAccount(payload)
    mentor.value = payload.status === 'mentor'
    sentTo.value = email
    window.scrollTo({ top: 0 })
  }
  catch (failure) {
    error.value = apiErrorMessage(failure, t('auth.register.errors.failed'))
  }
  finally {
    loading.value = false
  }
}
</script>

<style scoped>
.auth-title { font-family: var(--font-serif); font-size: var(--text-2xl); font-weight: 700; color: var(--neutral-900); margin-bottom: var(--space-1); }
.auth-subtitle { font-size: var(--text-sm); color: var(--neutral-600); margin-bottom: var(--space-6); }
.auth-google { margin-bottom: var(--space-4); }
.auth-or { display: flex; align-items: center; gap: var(--space-3); margin-bottom: var(--space-4); color: var(--neutral-500); font-size: var(--text-xs); text-transform: uppercase; }
.auth-or::before, .auth-or::after { content: ''; flex: 1; height: 1px; background: var(--neutral-200); }
.auth-footer { text-align: center; margin-top: var(--space-8); padding-top: var(--space-6); border-top: 1px solid var(--neutral-100); font-size: var(--text-sm); color: var(--neutral-600); }
.auth-link { color: var(--green-700); font-weight: 600; margin-left: var(--space-1); }
.auth-link:hover { text-decoration: underline; }
.auth-done { display: flex; flex-direction: column; gap: var(--space-4); text-align: center; font-size: var(--text-sm); color: var(--neutral-700); line-height: 1.6; }
.auth-done__icon { font-size: 40px; }
.auth-done__hint { color: var(--neutral-600); font-size: var(--text-xs); }
</style>
