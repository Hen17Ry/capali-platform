<template>
  <div v-if="items.length" ref="root" class="error-summary" role="alert" tabindex="-1" aria-labelledby="error-summary-title">
    <h2 id="error-summary-title" class="error-summary__title">{{ title ?? $t('common.errors.summary_title') }}</h2>
    <ul class="error-summary__list">
      <li v-for="item in items" :key="`${item.path}-${item.message}`">
        <a v-if="fieldIds?.[item.path]" :href="`#${fieldIds[item.path]}`" @click.prevent="focusField(fieldIds[item.path]!)">{{ item.message }}</a>
        <span v-else>{{ item.message }}</span>
      </li>
    </ul>
  </div>
</template>

<script setup lang="ts">
/**
 * Récapitulatif des erreurs d'un formulaire (modèle du GOV.UK Design System) : affiché en haut du formulaire, il
 * reçoit le focus à l'apparition et chaque message renvoie au champ concerné. `fieldIds` associe le chemin renvoyé
 * par l'API (`priceEur`) à l'identifiant du champ (`event-price`).
 */
const props = defineProps<{
  items: Array<{ path: string, message: string }>
  fieldIds?: Record<string, string>
  title?: string
}>()

const root = ref<HTMLElement | null>(null)

watch(() => props.items, async (items) => {
  if (!items.length) return
  await nextTick()
  root.value?.focus()
  root.value?.scrollIntoView({ block: 'center', behavior: 'smooth' })
})

function focusField(id: string) {
  const field = document.getElementById(id)
  field?.focus()
  field?.scrollIntoView({ block: 'center' })
}
</script>

<style scoped>
.error-summary {
  margin-bottom: var(--space-6);
  padding: var(--space-4) var(--space-5);
  border: 2px solid var(--color-danger);
  border-radius: var(--radius-md);
  background: var(--color-surface);
}

.error-summary:focus-visible {
  outline: var(--focus-ring);
  outline-offset: 2px;
}

.error-summary__title {
  font-size: var(--text-base);
  font-weight: 700;
  color: var(--color-heading);
  margin-bottom: var(--space-2);
}

.error-summary__list {
  display: grid;
  gap: var(--space-1);
  padding-left: var(--space-5);
  list-style: disc;
}

.error-summary__list a {
  color: var(--color-danger);
  font-weight: 600;
  text-decoration: underline;
  text-underline-offset: 3px;
}
</style>
