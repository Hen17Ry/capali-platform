<template>
  <div class="auth-page">
    <div class="auth-page__side">
      <div class="auth-page__brand">
        <NuxtLinkLocale to="/">
          <img src="/logo-192.png" alt="CAP ALI" width="60" height="60">
        </NuxtLinkLocale>
        <h1>CAP <strong>ALI</strong></h1>
      </div>
    </div>

    <div class="auth-page__main">
      <div class="auth-card" role="status" aria-live="polite">
        <h2 class="auth-card__title">Confirmation de votre adresse</h2>
        <p v-if="state === 'checking'" class="auth-card__subtitle">Vérification en cours…</p>
        <div v-else-if="state === 'done'" class="auth-alert auth-alert--success">
          Votre adresse email est confirmée. Redirection vers votre espace…
        </div>
        <div v-else class="auth-alert auth-alert--error">
          {{ message }}
          <div class="mt-4">
            <NuxtLinkLocale to="/auth/login" class="btn btn--primary btn--sm auth-link">Aller à la connexion</NuxtLinkLocale>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
const localePath = useLocalePath()
definePageMeta({ layout: false })
useSeoMeta({ title: 'Confirmation de votre adresse', robots: 'noindex, nofollow' })

// Le jeton est dans le fragment (#token=…) : jamais envoyé au serveur avec la page, donc absent des journaux
// d'accès et de l'en-tête Referer. Il est retiré de la barre d'adresse dès sa lecture.
const state = ref<'checking' | 'done' | 'error'>('checking')
const message = ref('')

onMounted(async () => {
  const token = new URLSearchParams(window.location.hash.slice(1)).get('token') ?? ''
  if (window.location.hash) window.history.replaceState(window.history.state, '', window.location.pathname)
  if (!token) {
    state.value = 'error'
    message.value = 'Le lien de confirmation est incomplet. Ouvrez à nouveau le lien reçu par email.'
    return
  }
  try {
    await $fetch('/api/auth/verify-email', { method: 'POST', body: { token } })
    state.value = 'done'
    await navigateTo(localePath('/dashboard?verification=success'), { replace: true })
  }
  catch (error: unknown) {
    state.value = 'error'
    message.value = (error as { data?: { message?: string } })?.data?.message
      || 'La confirmation a échoué. Réessayez dans quelques instants.'
  }
})
</script>

<style scoped>
.auth-page { display: flex; min-height: 100vh; }
.auth-page__side { width: 45%; background: linear-gradient(135deg, var(--green-700) 0%, var(--green-500) 100%); display: flex; align-items: center; justify-content: center; padding: var(--space-12); }
.auth-page__brand { text-align: center; color: var(--neutral-0); }
.auth-page__brand img { border-radius: var(--radius-full); margin-bottom: var(--space-6); box-shadow: 0 8px 32px rgba(0, 0, 0, 0.2); }
.auth-page__brand h1 { font-family: var(--font-serif); font-size: var(--text-4xl); margin-bottom: var(--space-4); }
.auth-page__brand strong { color: var(--gold-400); }
.auth-page__main { flex: 1; display: flex; align-items: center; justify-content: center; padding: var(--space-8); background: #f7f8fa; }
.auth-card { width: 100%; max-width: 440px; background: var(--neutral-0); border-radius: var(--radius-2xl); padding: var(--space-10); box-shadow: 0 4px 24px rgba(0, 0, 0, 0.06); }
.auth-card__title { font-family: var(--font-serif); font-size: var(--text-2xl); font-weight: 700; color: var(--neutral-900); margin-bottom: var(--space-4); }
.auth-card__subtitle { font-size: var(--text-sm); color: var(--neutral-500); }
.auth-alert { padding: var(--space-3) var(--space-4); border-radius: var(--radius-md); font-size: var(--text-sm); }
.auth-alert--error { background: var(--red-50); color: var(--red-600); border: 1px solid rgba(199, 55, 47, 0.15); }
.auth-alert--success { background: #ecfdf5; color: #047857; border: 1px solid #a7f3d0; }
.auth-link { width: 100%; display: block; text-align: center; text-decoration: none; }
.mt-4 { margin-top: 1rem; }
@media (max-width: 768px) { .auth-page { flex-direction: column; } .auth-page__side { width: 100%; min-height: 200px; padding: var(--space-8); } .auth-card { padding: var(--space-6); } }
</style>
