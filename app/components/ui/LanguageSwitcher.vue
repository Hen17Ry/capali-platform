<template>
  <div class="lang" role="group" :aria-label="$t('common.language.label')">
    <button
      v-for="item in available"
      :key="item.code"
      type="button"
      class="lang__button"
      :class="{ 'lang__button--active': locale === item.code, 'lang__button--light': light }"
      :lang="item.code"
      :aria-pressed="locale === item.code"
      :aria-label="$t('common.language.switch_to', { language: item.name })"
      @click="choose(item.code)"
    >
      {{ item.code.toUpperCase() }}
    </button>
  </div>
</template>

<script setup lang="ts">
/**
 * Sélecteur de langue : bascule l'interface (URL /en/… pour l'anglais), mémorise le choix dans un cookie et, pour
 * un membre connecté, dans son profil (langue des emails).
 */
defineProps<{ light?: boolean }>()
const emit = defineEmits<{ changed: [code: string] }>()
const { locale, locales, setLocale } = useI18n()
const { isAuthenticated } = useAuth()
const available = computed(() => locales.value as Array<{ code: 'fr' | 'en', name: string }>)

async function choose(code: 'fr' | 'en') {
  if (code === locale.value) return
  await setLocale(code)
  emit('changed', code)
  if (isAuthenticated.value) {
    await $fetch('/api/user/profile', { method: 'PATCH', body: { locale: code } }).catch(() => undefined)
  }
}
</script>

<style scoped>
.lang { display: inline-flex; gap: 2px; padding: 2px; border-radius: var(--radius-full); background: var(--neutral-100); }
.lang__button { min-width: 36px; min-height: 32px; padding: 0 var(--space-2); border: none; border-radius: var(--radius-full); background: none; font-size: 12px; font-weight: 700; color: var(--neutral-600); cursor: pointer; }
.lang__button--active { background: var(--neutral-0); color: var(--green-700); box-shadow: 0 1px 3px rgba(0,0,0,0.1); }
.lang__button:focus-visible { outline: 3px solid var(--green-400); outline-offset: 1px; }
</style>
