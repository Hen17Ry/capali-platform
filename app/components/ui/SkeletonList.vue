<template>
  <div class="skeleton-list" :class="`skeleton-list--${variant}`" role="status" aria-live="polite">
    <span class="sr-only">{{ label }}</span>
    <div v-for="n in count" :key="n" class="skeleton-item" aria-hidden="true">
      <div v-if="variant !== 'text'" class="skeleton-line skeleton-line--avatar" />
      <div class="skeleton-item__body">
        <div class="skeleton-line skeleton-line--title" />
        <div class="skeleton-line" />
        <div class="skeleton-line skeleton-line--short" />
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
/** Squelette de chargement : garde la forme du contenu attendu (cartes, lignes ou texte) et l'annonce aux lecteurs d'écran. */
withDefaults(defineProps<{ count?: number, variant?: 'cards' | 'rows' | 'text', label?: string }>(), {
  count: 3,
  variant: 'rows',
  label: 'Chargement…',
})
</script>

<style scoped>
.skeleton-list { display: flex; flex-direction: column; gap: var(--space-4); }
.skeleton-list--cards { display: grid; grid-template-columns: repeat(auto-fill, minmax(260px, 1fr)); }
.skeleton-item { display: flex; gap: var(--space-4); padding: var(--space-5); border: 1px solid var(--neutral-100); border-radius: var(--radius-xl); background: var(--neutral-0); }
.skeleton-list--cards .skeleton-item { flex-direction: column; align-items: center; min-height: 220px; }
.skeleton-list--text .skeleton-item { border: none; padding: 0; background: transparent; }
.skeleton-item__body { flex: 1; display: flex; flex-direction: column; gap: var(--space-3); width: 100%; }
.skeleton-list--cards .skeleton-item__body { align-items: center; }
.skeleton-line { height: 12px; width: 100%; border-radius: var(--radius-full); background: linear-gradient(90deg, var(--neutral-100) 25%, var(--neutral-50) 50%, var(--neutral-100) 75%); background-size: 200% 100%; animation: skeleton-shimmer 1.4s ease-in-out infinite; }
.skeleton-line--avatar { width: 56px; height: 56px; flex-shrink: 0; border-radius: 50%; }
.skeleton-line--title { width: 55%; height: 16px; }
.skeleton-line--short { width: 35%; }
@keyframes skeleton-shimmer { to { background-position: -200% 0; } }
@media (prefers-reduced-motion: reduce) { .skeleton-line { animation: none; } }
</style>
