<template>
  <div v-if="available" class="google">
    <button type="button" class="google__button" :disabled="pending" :aria-busy="pending" @click="start">
      <svg class="google__logo" width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
        <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
        <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
        <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
        <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
      </svg>
      <span>{{ pending ? $t('auth.google.redirecting') : (label || $t('auth.google.continue')) }}</span>
    </button>
    <p v-if="error" class="google__error" role="alert">{{ error }}</p>
  </div>
</template>

<script setup lang="ts">
/**
 * Bouton « Continuer avec Google » (connexion, inscription ou association depuis le profil). Masqué tant que la
 * connexion Google n'est pas configurée sur le serveur (GET /api/auth/providers). Le parcours démarre par un POST
 * protégé par le jeton CSRF, puis le navigateur part vers la page de consentement de Google.
 */
const props = withDefaults(defineProps<{ mode?: 'login' | 'link', next?: string, remember?: boolean, label?: string }>(), {
  mode: 'login',
  next: undefined,
  remember: false,
  label: undefined,
})

const { t } = useI18n()
// Lu pendant le rendu serveur : le bouton est dans le HTML initial, sans décaler la page à l'hydratation.
const { data: providers } = await useFetch<{ data: { google: boolean } }>('/api/auth/providers', { key: 'auth-providers' })
const available = computed(() => providers.value?.data.google === true)
const pending = ref(false)
const error = ref('')

async function start() {
  error.value = ''
  pending.value = true
  try {
    const { data } = await $fetch<{ data: { url: string } }>('/api/auth/google/start', {
      method: 'POST',
      body: { mode: props.mode, next: props.next, remember: props.remember },
    })
    window.location.assign(data.url)
  }
  catch (failure) {
    error.value = apiErrorCode(failure) === 'SERVICE_UNAVAILABLE' ? t('auth.google.unavailable') : apiErrorMessage(failure, t('common.states.error'))
    pending.value = false
  }
}
</script>

<style scoped>
.google { display: flex; flex-direction: column; gap: var(--space-2); }
.google__button { display: inline-flex; align-items: center; justify-content: center; gap: var(--space-3); width: 100%; min-height: 44px; padding: var(--space-3) var(--space-4); border: 1px solid var(--neutral-300); border-radius: var(--radius-md); background: var(--neutral-0); color: var(--neutral-800); font-size: var(--text-sm); font-weight: 600; cursor: pointer; transition: background 0.15s, border-color 0.15s; }
.google__button:hover:not(:disabled) { background: var(--neutral-50); border-color: var(--neutral-400); }
.google__button:focus-visible { outline: 3px solid var(--green-400); outline-offset: 2px; }
.google__button:disabled { opacity: 0.7; cursor: progress; }
.google__logo { flex-shrink: 0; }
.google__error { font-size: var(--text-sm); color: var(--red-600); }
</style>
