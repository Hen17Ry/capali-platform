<template>
  <section class="toasts" :aria-label="$t('common.toast.region')">
    <!-- Régions présentes dès le chargement : un message inséré ensuite est bien annoncé. -->
    <div role="status" aria-live="polite" class="toasts__list">
      <UiToastItem v-for="toast in polite" :key="toast.id" :toast="toast" />
    </div>
    <div role="alert" aria-live="assertive" class="toasts__list">
      <UiToastItem v-for="toast in urgent" :key="toast.id" :toast="toast" />
    </div>
  </section>
</template>

<script setup lang="ts">
/** Messages de confirmation et d'erreur (useToast), en bas de l'écran, au-dessus de tout le reste. */
const { toasts } = useToastState()
const polite = computed(() => toasts.value.filter(toast => toast.tone !== 'error'))
const urgent = computed(() => toasts.value.filter(toast => toast.tone === 'error'))
</script>

<style scoped>
.toasts {
  position: fixed;
  inset: auto var(--space-4) var(--space-4) auto;
  z-index: var(--z-toast);
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  width: min(420px, calc(100vw - 2 * var(--space-4)));
  pointer-events: none;
}

.toasts__list {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}
</style>
