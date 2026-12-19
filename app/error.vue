<template>
  <NuxtLayout>
    <section class="error-page">
      <p class="error-page__code">{{ $t('errors.code', { code: statusCode }) }}</p>
      <h1 class="error-page__title">{{ $t(`errors.${kind}_title`) }}</h1>
      <p class="error-page__text">{{ $t(`errors.${kind}_text`) }}</p>
      <div class="error-page__actions">
        <button type="button" class="btn btn--primary" @click="goHome">{{ $t('errors.home') }}</button>
        <button v-if="kind === 'generic'" type="button" class="btn btn--outline" @click="retry">{{ $t('errors.retry') }}</button>
      </div>
    </section>
  </NuxtLayout>
</template>

<script setup lang="ts">
/** Page d'erreur traduite (404, 403, erreurs serveur) : jamais de détail technique affiché au visiteur. */
import type { NuxtError } from '#app'

const props = defineProps<{ error: NuxtError }>()
const { t, locale } = useI18n()
const localePath = useLocalePath()
const statusCode = computed(() => props.error.statusCode ?? 500)
const kind = computed(() => (statusCode.value === 404 ? 'not_found' : statusCode.value === 403 || statusCode.value === 401 ? 'forbidden' : 'generic'))

// error.vue remplace app.vue : la langue du document doit être reprise ici.
useHead({ htmlAttrs: { lang: () => locale.value } })
useSeoMeta({ title: () => t(`errors.${kind.value}_title`), robots: 'noindex' })

function goHome() {
  clearError({ redirect: localePath('/') })
}

function retry() {
  clearError()
  if (import.meta.client) window.location.reload()
}
</script>

<style scoped>
.error-page { max-width: 560px; margin: 0 auto; padding: var(--space-20, 80px) var(--space-6) var(--space-16, 64px); text-align: center; }
.error-page__code { font-size: var(--text-sm); font-weight: 600; color: var(--green-700); margin-bottom: var(--space-2); }
.error-page__title { font-family: var(--font-serif); font-size: var(--text-3xl); color: var(--neutral-900); margin-bottom: var(--space-3); }
.error-page__text { color: var(--neutral-600); margin-bottom: var(--space-8); }
.error-page__actions { display: flex; justify-content: center; gap: var(--space-3); flex-wrap: wrap; }
</style>
