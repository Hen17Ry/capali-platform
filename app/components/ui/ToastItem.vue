<template>
  <div
    class="toast"
    :class="`toast--${toast.tone}`"
    @mouseenter="pause(toast.id)"
    @mouseleave="resume(toast.id)"
    @focusin="pause(toast.id)"
    @focusout="resume(toast.id)"
  >
    <span class="toast__icon" aria-hidden="true">
      <svg v-if="toast.tone === 'success'" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5" /></svg>
      <svg v-else-if="toast.tone === 'error'" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><path d="M12 8v5M12 16.5v.5" /><circle cx="12" cy="12" r="9.5" /></svg>
      <svg v-else width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><path d="M12 11v6M12 7.5v.5" /><circle cx="12" cy="12" r="9.5" /></svg>
    </span>
    <p class="toast__message">
      <span class="sr-only">{{ $t(`common.toast.${toast.tone}`) }} : </span>{{ toast.message }}
    </p>
    <button type="button" class="toast__close" :aria-label="$t('common.toast.close')" @click="dismiss(toast.id)">
      <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><path d="M18 6 6 18M6 6l12 12" /></svg>
    </button>
  </div>
</template>

<script setup lang="ts">
import type { Toast } from '~/composables/useToast'

defineProps<{ toast: Toast }>()
const { dismiss, pause, resume } = useToastState()
</script>

<style scoped>
.toast {
  pointer-events: auto;
  display: flex;
  align-items: flex-start;
  gap: var(--space-3);
  padding: var(--space-3) var(--space-2) var(--space-3) var(--space-4);
  border-radius: var(--radius-lg);
  border: 1px solid;
  background: var(--neutral-0);
  box-shadow: var(--shadow-lg);
  font-size: var(--text-sm);
  line-height: 1.5;
}

.toast--success { border-color: var(--color-success-border); color: var(--color-success); }
.toast--error { border-color: var(--color-danger-border); color: var(--color-danger); }
.toast--info { border-color: var(--color-info-border); color: var(--color-info); }

.toast__icon {
  flex-shrink: 0;
  margin-top: 2px;
}

.toast__message {
  flex: 1;
  color: var(--color-text);
  margin-top: 1px;
}

.toast__close {
  flex-shrink: 0;
  width: 32px;
  height: 32px;
  margin-top: -4px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: var(--radius-full);
  color: var(--color-text-muted);
}

.toast__close:hover {
  background: var(--color-surface-muted);
}

@media (prefers-reduced-motion: no-preference) {
  .toast {
    animation: toast-in var(--duration-base) var(--ease-standard);
  }
}

@keyframes toast-in {
  from { opacity: 0; transform: translateY(6px); }
  to { opacity: 1; transform: none; }
}
</style>
