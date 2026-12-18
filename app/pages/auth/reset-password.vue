<template>
  <AccountAuthShell :tagline="$t('auth.brand_tagline')">
    <h1 class="auth-card__title">{{ $t('auth.reset.title') }}</h1>
    <p class="auth-card__subtitle">{{ $t('auth.reset.subtitle') }}</p>

    <div v-if="error" class="auth-alert auth-alert--error" role="alert">
      {{ error }}
      <p v-if="linkProblem" class="auth-alert__action">
        <NuxtLinkLocale to="/auth/forgot-password" class="auth-link">{{ $t('auth.reset.new_link') }}</NuxtLinkLocale>
      </p>
    </div>

    <div v-if="done" class="auth-alert auth-alert--success" role="status">
      {{ $t('auth.reset.done') }}
      <p class="auth-alert__action">
        <NuxtLinkLocale to="/auth/login" class="btn btn--primary btn--sm">{{ $t('auth.reset.go_login') }}</NuxtLinkLocale>
      </p>
    </div>

    <form v-else-if="token" class="auth-form" @submit.prevent="handleResetPassword">
      <div class="form-group">
        <label for="reset-password" class="form-label">{{ $t('auth.reset.password') }}</label>
        <div class="input-password">
          <input id="reset-password" v-model="form.password" :type="showPassword ? 'text' : 'password'" class="form-input" required minlength="12" maxlength="128" autocomplete="new-password">
          <button type="button" class="input-password__toggle" :aria-label="showPassword ? $t('common.actions.hide_password') : $t('common.actions.show_password')" :aria-pressed="showPassword" @click="showPassword = !showPassword">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" /><circle cx="12" cy="12" r="3" /></svg>
          </button>
        </div>
      </div>
      <div class="form-group">
        <label for="reset-password-confirm" class="form-label">{{ $t('auth.reset.confirm') }}</label>
        <input id="reset-password-confirm" v-model="form.passwordConfirm" :type="showPassword ? 'text' : 'password'" class="form-input" required minlength="12" maxlength="128" autocomplete="new-password">
      </div>
      <button type="submit" class="btn btn--primary btn--lg auth-submit" :disabled="isLoading">
        <span v-if="isLoading" class="spinner" aria-hidden="true" />
        {{ isLoading ? $t('auth.reset.saving') : $t('auth.reset.submit') }}
      </button>
    </form>
  </AccountAuthShell>
</template>

<script setup lang="ts">
definePageMeta({ layout: false })
const { t } = useI18n()
useSeoMeta({ title: () => t('auth.reset.title'), robots: 'noindex, nofollow' })

const route = useRoute()
// Le jeton est dans le fragment (#token=…) : jamais envoyé au serveur, donc absent des journaux d'accès
// et de l'en-tête Referer. Les liens plus anciens (?token=…) restent acceptés, puis retirés de la barre d'adresse.
const token = ref('')
const form = reactive({ password: '', passwordConfirm: '' })
const showPassword = ref(false)
const isLoading = ref(false)
const error = ref('')
const linkProblem = ref(false)
const done = ref(false)

onMounted(() => {
  const fromHash = new URLSearchParams(window.location.hash.slice(1)).get('token')
  token.value = fromHash || (typeof route.query.token === 'string' ? route.query.token : '')
  if (window.location.hash || route.query.token) window.history.replaceState(window.history.state, '', window.location.pathname)
  if (!token.value) {
    error.value = t('auth.reset.missing')
    linkProblem.value = true
  }
})

async function handleResetPassword() {
  error.value = ''
  linkProblem.value = false
  if (form.password !== form.passwordConfirm) {
    error.value = t('auth.reset.mismatch')
    return
  }
  if ([...form.password].length < 12) {
    error.value = t('auth.reset.too_short')
    return
  }
  isLoading.value = true
  try {
    await $fetch('/api/auth/reset-password', { method: 'POST', body: { token: token.value, newPassword: form.password } })
    done.value = true
    form.password = ''
    form.passwordConfirm = ''
  }
  catch (e) {
    const status = (e as { statusCode?: number }).statusCode
    // 400 : jeton expiré ou déjà utilisé ; les autres erreurs (mot de passe refusé, limite) gardent leur message.
    linkProblem.value = status === 400 && /lien/i.test((e as { data?: { message?: string } }).data?.message ?? '')
    error.value = linkProblem.value ? t('auth.reset.expired') : apiErrorMessage(e, t('auth.reset.expired'))
  }
  finally {
    isLoading.value = false
  }
}
</script>

<style scoped>
@import '~/assets/css/auth-card.css';

.auth-submit { width: 100%; }
.auth-alert__action { margin-top: var(--space-3); }
</style>
