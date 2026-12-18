<template>
  <Teleport to="body">
    <Transition name="modal">
      <div v-if="modelValue" class="modal-backdrop" @click="close" @keydown.esc="close">
        <div ref="dialog" class="modal-container" role="dialog" aria-modal="true" :aria-labelledby="titleId" tabindex="-1" :style="{ maxWidth: maxWidth || '480px' }" @click.stop>
          <div class="modal-header">
            <h2 :id="titleId" class="modal-title">{{ title }}</h2>
            <button type="button" class="modal-close" :aria-label="$t('common.actions.close')" @click="close"><span aria-hidden="true">&times;</span></button>
          </div>
          <div class="modal-body">
            <slot />
          </div>
          <div v-if="$slots.footer" class="modal-footer">
            <slot name="footer" />
          </div>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<script setup lang="ts">
/**
 * Fenêtre modale accessible : rôle dialog, titre annoncé, fermeture par Échap, focus placé dans la fenêtre à
 * l'ouverture et rendu à l'élément d'origine à la fermeture.
 */
const props = defineProps<{
  modelValue: boolean
  title: string
  maxWidth?: string
}>()

const emit = defineEmits(['update:modelValue', 'close'])
const titleId = useId()
const dialog = ref<HTMLElement | null>(null)
let previousFocus: HTMLElement | null = null

watch(() => props.modelValue, async (open) => {
  if (!import.meta.client) return
  if (open) {
    previousFocus = document.activeElement as HTMLElement | null
    await nextTick()
    const field = dialog.value?.querySelector<HTMLElement>('input:not([type=hidden]), select, textarea')
    ;(field ?? dialog.value)?.focus()
  }
  else {
    previousFocus?.focus?.()
    previousFocus = null
  }
})

function close() {
  emit('update:modelValue', false)
  emit('close')
}
</script>

<style scoped>
.modal-backdrop {
  position: fixed;
  top: 0;
  left: 0;
  width: 100vw;
  height: 100vh;
  background: rgba(0, 0, 0, 0.5);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 1000;
  backdrop-filter: blur(4px);
}

.modal-container {
  background: white;
  border-radius: var(--radius-2xl);
  width: 90%;
  box-shadow: 0 20px 40px rgba(0, 0, 0, 0.1);
  overflow: hidden;
  display: flex;
  flex-direction: column;
}

.modal-header {
  padding: var(--space-5) var(--space-6);
  border-bottom: 1px solid var(--neutral-100);
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.modal-title {
  font-family: var(--font-serif);
  font-size: var(--text-lg);
  font-weight: 700;
  color: var(--neutral-900);
  margin: 0;
}

.modal-close {
  background: none;
  border: none;
  font-size: 24px;
  line-height: 1;
  color: var(--neutral-500);
  cursor: pointer;
  padding: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  transition: color 0.2s;
}

.modal-close:hover {
  color: var(--neutral-900);
}

.modal-body {
  padding: var(--space-6);
  font-size: var(--text-base);
  color: var(--neutral-700);
  line-height: 1.6;
}

.modal-footer {
  padding: var(--space-4) var(--space-6);
  background: var(--neutral-50);
  border-top: 1px solid var(--neutral-100);
  display: flex;
  justify-content: flex-end;
  gap: var(--space-3);
}

/* Transition Animations */
.modal-enter-active,
.modal-leave-active {
  transition: opacity 0.3s ease;
}

.modal-enter-active .modal-container,
.modal-leave-active .modal-container {
  transition: transform 0.3s cubic-bezier(0.34, 1.56, 0.64, 1);
}

.modal-enter-from,
.modal-leave-to {
  opacity: 0;
}

.modal-enter-from .modal-container,
.modal-leave-to .modal-container {
  transform: scale(0.9) translateY(20px);
}
</style>
