<template>
  <AccountAuthShell :tagline="$t('auth.brand_tagline')">
    <h1 class="auth-card__title">{{ $t('auth.forgot.title') }}</h1>
    <p class="auth-card__subtitle">{{ $t('auth.forgot.subtitle') }}</p>

    <div v-if="error" class="auth-alert auth-alert--error" role="alert">{{ error }}</div>
    <div v-if="sent" class="auth-alert auth-alert--success" role="status">{{ $t('auth.forgot.sent') }}</div>

    <form v-else class="auth-form" @submit.prevent="handleSubmit">
      <div class="form-group">
        <label for="forgot-email" class="form-label">{{ $t('auth.forgot.email') }}</label>
        <input id="forgot-email" v-model.trim="email" type="email" class="form-input" required autocomplete="email">
      </div>
      <button type="submit" class="btn btn--primary btn--lg auth-submit" :disabled="isLoading">
        <span v-if="isLoading" class="spinner" aria-hidden="true" />
        {{ isLoading ? $t('auth.forgot.sending') : $t('auth.forgot.submit') }}
      </button>
    </form>

    <p class="auth-hint">{{ $t('auth.forgot.google_hint') }}</p>
    <div class="auth-card__footer">
      <NuxtLinkLocale to="/auth/login" class="auth-link">{{ $t('auth.forgot.back') }}</NuxtLinkLocale>
    </div>
  </AccountAuthShell>
</template>

<script setup lang="ts">
/** Demande de réinitialisation : même réponse que l'adresse existe ou non (pas d'énumération des comptes). */
definePageMeta({ layout: false })
const { t } = useI18n()
useSeoMeta({ title: () => t('auth.forgot.title'), robots: 'noindex' })

const email = ref('')
const isLoading = ref(false)
const error = ref('')
const sent = ref(false)

async function handleSubmit() {
  error.value = ''
  isLoading.value = true
  try {
    await $fetch('/api/auth/forgot-password', { method: 'POST', body: { email: email.value } })
    sent.value = true
  }
  catch (e) {
    error.value = apiErrorMessage(e, t('auth.forgot.failed'))
  }
  finally {
    isLoading.value = false
  }
}
</script>

<style scoped>
@import '~/assets/css/auth-card.css';

.auth-submit { width: 100%; }
.auth-hint { margin-top: var(--space-6); font-size: var(--text-xs); color: var(--neutral-500); }
</style>
