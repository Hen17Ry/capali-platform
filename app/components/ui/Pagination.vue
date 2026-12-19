<template>
  <nav v-if="total > 1" class="pagination" :aria-label="label ?? $t('common.pagination.label')">
    <button type="button" class="btn btn--secondary btn--sm" :disabled="page <= 1" @click="go(page - 1)">
      <span aria-hidden="true">←</span> {{ $t('common.actions.previous') }}
    </button>
    <p class="pagination__info" aria-live="polite">{{ $t('common.pagination.page_of', { page, total }) }}</p>
    <button type="button" class="btn btn--secondary btn--sm" :disabled="page >= total" @click="go(page + 1)">
      {{ $t('common.actions.next') }} <span aria-hidden="true">→</span>
    </button>
  </nav>
</template>

<script setup lang="ts">
/**
 * Pagination précédente / suivante, partagée par les listes (back-office compris). La page courante est annoncée
 * aux lecteurs d'écran à chaque changement ; rien ne s'affiche s'il n'y a qu'une page.
 */
const props = defineProps<{ page: number, total: number, label?: string }>()
const emit = defineEmits<{ 'update:page': [page: number] }>()

function go(target: number) {
  emit('update:page', Math.min(Math.max(1, target), props.total))
}
</script>

<style scoped>
.pagination {
  display: flex;
  align-items: center;
  justify-content: center;
  flex-wrap: wrap;
  gap: var(--space-3);
  margin-top: var(--space-6);
}

.pagination__info {
  font-size: var(--text-sm);
  color: var(--color-text-muted);
  min-width: 9ch;
  text-align: center;
}
</style>
