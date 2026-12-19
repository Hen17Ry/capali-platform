<template>
  <div class="unsubscribe">
    <div class="unsubscribe__card">
      <h1 class="unsubscribe__title">{{ $t('common.unsubscribe.title') }}</h1>

      <template v-if="state === 'done'">
        <p role="status">{{ message }}</p>
        <NuxtLinkLocale to="/" class="btn btn--outline">{{ $t('common.misc.back_home') }}</NuxtLinkLocale>
      </template>

      <template v-else-if="!validLink">
        <p role="alert" class="unsubscribe__error">{{ $t('common.unsubscribe.invalid') }}</p>
      </template>

      <template v-else>
        <p>{{ kind === 'newsletter' ? $t('common.unsubscribe.newsletter') : $t('common.unsubscribe.alerts') }}</p>
        <p class="unsubscribe__hint">{{ $t('common.unsubscribe.hint') }}</p>
        <p v-if="state === 'error'" role="alert" class="unsubscribe__error">{{ message }}</p>
        <button type="button" class="btn btn--primary" :disabled="state === 'loading'" @click="confirm">
          {{ state === 'loading' ? $t('common.unsubscribe.loading') : $t('common.unsubscribe.confirm') }}
        </button>
      </template>
    </div>
  </div>
</template>

<script setup lang="ts">
const { t } = useI18n()
useSeoMeta({ title: () => t('common.unsubscribe.title'), robots: 'noindex' })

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
    message.value = translateApiMessage(res.message)
    state.value = 'done'
  }
  catch (e) {
    message.value = apiErrorMessage(e, t('common.unsubscribe.failed'))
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
