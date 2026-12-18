<template>
  <AccountAuthShell>
    <h1 class="auth-card__title">{{ $t('auth.login.title') }}</h1>
    <p class="auth-card__subtitle">{{ $t('auth.login.subtitle') }}</p>

    <div v-if="notice" class="auth-alert" :class="notice.kind === 'error' ? 'auth-alert--error' : 'auth-alert--success'" role="alert">{{ notice.text }}</div>
    <div v-if="error" class="auth-alert auth-alert--error" role="alert">{{ error }}</div>

    <AccountGoogleButton :next="redirectPath || undefined" :remember="form.remember" class="auth-google" />
    <p v-if="googleShown" class="auth-or"><span>{{ $t('auth.or') }}</span></p>

    <form class="auth-form" @submit.prevent="handleLogin">
      <div class="form-group">
        <label for="login-email" class="form-label">{{ $t('auth.login.email') }}</label>
        <input id="login-email" v-model="form.email" type="email" class="form-input" :placeholder="$t('auth.login.email_placeholder')" required autocomplete="email">
      </div>

      <div class="form-group">
        <div class="form-label-row">
          <label for="login-password" class="form-label">{{ $t('auth.login.password') }}</label>
          <NuxtLinkLocale to="/auth/forgot-password" class="auth-link-small">{{ $t('auth.login.forgot') }}</NuxtLinkLocale>
        </div>
        <div class="input-password">
          <input id="login-password" v-model="form.password" :type="showPassword ? 'text' : 'password'" class="form-input" placeholder="••••••••" required autocomplete="current-password">
          <button type="button" class="input-password__toggle" :aria-label="showPassword ? $t('common.actions.hide_password') : $t('common.actions.show_password')" :aria-pressed="showPassword" @click="showPassword = !showPassword">
            <svg v-if="!showPassword" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" /><circle cx="12" cy="12" r="3" /></svg>
            <svg v-else width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24" /><line x1="1" y1="1" x2="23" y2="23" /></svg>
          </button>
        </div>
      </div>

      <label class="remember">
        <input v-model="form.remember" type="checkbox">
        <span>{{ $t('auth.login.remember') }}</span>
      </label>

      <button type="submit" class="btn btn--primary btn--lg auth-submit" :disabled="isLoading" :aria-busy="isLoading">
        <span v-if="isLoading" class="spinner" aria-hidden="true" />
        {{ isLoading ? $t('auth.login.submitting') : $t('auth.login.submit') }}
      </button>
    </form>

    <div class="auth-card__footer">
      <span>{{ $t('auth.login.no_account') }}</span>
      <NuxtLinkLocale to="/auth/register" class="auth-link">{{ $t('auth.login.create_account') }}</NuxtLinkLocale>
    </div>
  </AccountAuthShell>
</template>

<script setup lang="ts">
definePageMeta({ layout: false })
const { t, te } = useI18n()
useSeoMeta({ title: () => t('auth.login.title') })

const { login } = useAuth()
const route = useRoute()
const localePath = useLocalePath()
const { data: providers } = useNuxtData<{ data: { google: boolean } }>('auth-providers')
const googleShown = computed(() => providers.value?.data.google === true)

const form = reactive({ email: '', password: '', remember: false })
const showPassword = ref(false)
const isLoading = ref(false)
const error = ref('')

// Uniquement un chemin interne (pas de redirection vers un autre site).
const redirectPath = computed(() => {
  const value = route.query.redirect
  return typeof value === 'string' && /^\/(?![/\\])/.test(value) ? value : ''
})

// Résultat d'une connexion avec Google (code renvoyé par /api/auth/google/callback).
const notice = computed(() => {
  const code = route.query.oauth
  if (typeof code !== 'string' || !te(`auth.google.outcomes.${code}`)) return null
  return { kind: code === 'linked' ? 'success' : 'error', text: t(`auth.google.outcomes.${code}`) }
})

async function handleLogin() {
  error.value = ''
  isLoading.value = true
  try {
    const { user } = await login(form.email, form.password, form.remember)
    await navigateTo(redirectPath.value || localePath(user.isAdmin ? '/admin' : '/dashboard'))
  }
  catch (failure) {
    error.value = apiErrorMessage(failure, t('auth.login.failed'))
  }
  finally {
    isLoading.value = false
  }
}
</script>

<style scoped>
@import '~/assets/css/auth-card.css';

.auth-google { margin-bottom: var(--space-4); }
.auth-or { display: flex; align-items: center; gap: var(--space-3); margin-bottom: var(--space-4); color: var(--neutral-500); font-size: var(--text-xs); text-transform: uppercase; }
.auth-or::before, .auth-or::after { content: ''; flex: 1; height: 1px; background: var(--neutral-200); }
.form-label-row { display: flex; justify-content: space-between; align-items: baseline; gap: var(--space-2); }
.auth-submit { width: 100%; }
.remember { display: flex; align-items: center; gap: var(--space-2); margin: calc(var(--space-2) * -1) 0 var(--space-5); font-size: var(--text-sm); color: var(--neutral-600); cursor: pointer; }
.remember input { width: 18px; height: 18px; accent-color: var(--green-600); }
</style>
