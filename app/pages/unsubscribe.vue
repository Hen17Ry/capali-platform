<template>
  <div class="unsubscribe">
    <div class="unsubscribe__card">
      <h1 class="unsubscribe__title">Se désinscrire</h1>

      <template v-if="state === 'done'">
        <p role="status">{{ message }}</p>
        <NuxtLinkLocale to="/" class="btn btn--outline">Retour à l'accueil</NuxtLinkLocale>
      </template>

      <template v-else-if="!validLink">
        <p role="alert" class="unsubscribe__error">Ce lien de désinscription est incomplet. Utilisez le lien reçu par email.</p>
      </template>

      <template v-else>
        <p>{{ kind === 'newsletter' ? 'Vous ne recevrez plus la newsletter CAP ALI.' : 'Vous ne recevrez plus les alertes (nouveaux événements, nouvelles ressources, réponses du forum).' }}</p>
        <p class="unsubscribe__hint">Vous pourrez réactiver les emails à tout moment depuis votre profil.</p>
        <p v-if="state === 'error'" role="alert" class="unsubscribe__error">{{ message }}</p>
        <button class="btn btn--primary" :disabled="state === 'loading'" @click="confirm">
          {{ state === 'loading' ? 'Désinscription…' : 'Confirmer la désinscription' }}
        </button>
      </template>
    </div>
  </div>
</template>

<script setup lang="ts">
useSeoMeta({ title: 'Désinscription — CAP ALI', robots: 'noindex' })

const route = useRoute()
const kind = computed(() => (route.query.kind === 'alerts' ? 'alerts' : 'newsletter'))
const token = computed(() => (typeof route.query.token === 'string' ? route.query.token : ''))
const validLink = computed(() => token.value.length > 10)
const state = ref<'idle' | 'loading' | 'done' | 'error'>('idle')
const message = ref('')

// Confirmation par un clic : les antivirus de messagerie qui ouvrent les liens ne désinscrivent personne.
async function confirm() {
  state.value = 'loading'
  try {
    const res = await $fetch<{ message: string }>('/api/unsubscribe', { method: 'POST', body: { kind: kind.value, token: token.value } })
    message.value = res.message
    state.value = 'done'
  }
  catch (e: any) {
    message.value = e?.data?.message || 'La désinscription a échoué. Réessayez plus tard.'
    state.value = 'error'
  }
}
</script>

<style scoped>
.unsubscribe { min-height: 70vh; display: flex; align-items: center; justify-content: center; padding: var(--space-6); }
.unsubscribe__card { max-width: 480px; width: 100%; background: var(--neutral-0); border-radius: var(--radius-xl); padding: var(--space-8); box-shadow: 0 4px 24px rgba(0, 0, 0, 0.06); display: flex; flex-direction: column; gap: var(--space-4); }
.unsubscribe__title { font-family: var(--font-serif); font-size: var(--text-2xl); color: var(--neutral-900); }
.unsubscribe__hint { font-size: var(--text-sm); color: var(--neutral-500); }
.unsubscribe__error { color: var(--red-600); font-size: var(--text-sm); }
</style>
