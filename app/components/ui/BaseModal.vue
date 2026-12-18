<template>
  <Teleport to="body">
    <dialog
      v-if="mounted"
      ref="dialog"
      class="modal"
      :aria-labelledby="titleId"
      :aria-describedby="describedby"
      @cancel.prevent="close"
      @click="onClick"
    >
      <div class="modal-container" :style="{ maxWidth: maxWidth || '480px' }">
        <div class="modal-header">
          <h2 :id="titleId" class="modal-title">{{ title }}</h2>
          <button type="button" class="modal-close" :aria-label="$t('common.actions.close')" @click="close">
            <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M18 6 6 18M6 6l12 12" /></svg>
          </button>
        </div>
        <div class="modal-body">
          <slot />
        </div>
        <div v-if="$slots.footer" class="modal-footer">
          <slot name="footer" />
        </div>
      </div>
    </dialog>
  </Teleport>
</template>

<script setup lang="ts">
/**
 * Fenêtre modale accessible, sur l'élément natif <dialog> ouvert par showModal() : le reste de la page devient inerte
 * (le focus ne peut pas en sortir), Échap ferme, le titre est annoncé, le focus va au premier champ (ou à la fenêtre)
 * et revient à l'élément d'origine à la fermeture. Le défilement de la page est bloqué pendant l'ouverture ; le contenu
 * de la fenêtre défile s'il dépasse l'écran (petits téléphones, zoom à 200 %).
 */
const props = defineProps<{
  modelValue: boolean
  title: string
  maxWidth?: string
  /** Identifiant du texte qui décrit la fenêtre (confirmations). */
  describedby?: string
}>()

const emit = defineEmits(['update:modelValue', 'close'])
const titleId = useId()
const dialog = ref<HTMLDialogElement | null>(null)
const mounted = ref(false)
let previousFocus: HTMLElement | null = null

async function open() {
  previousFocus = document.activeElement as HTMLElement | null
  mounted.value = true
  await nextTick()
  const element = dialog.value
  if (!element) return
  if (!element.open) element.showModal()
  document.documentElement.classList.add('modal-open')
  const target = element.querySelector<HTMLElement>('[autofocus], .modal-body input:not([type=hidden]):not([disabled]), .modal-body select, .modal-body textarea')
  ;(target ?? element).focus()
}

function teardown() {
  if (dialog.value?.open) dialog.value.close()
  mounted.value = false
  document.documentElement.classList.remove('modal-open')
  previousFocus?.focus?.()
  previousFocus = null
}

watch(() => props.modelValue, (value) => {
  if (!import.meta.client) return
  if (value) open()
  else teardown()
})

onMounted(() => {
  if (props.modelValue) open()
})

onBeforeUnmount(() => {
  if (import.meta.client) document.documentElement.classList.remove('modal-open')
})

function close() {
  emit('update:modelValue', false)
  emit('close')
}

/** Un clic sur le fond (::backdrop) arrive sur l'élément <dialog> lui-même. */
function onClick(event: MouseEvent) {
  if (event.target === dialog.value) close()
}
</script>

<style scoped>
.modal {
  padding: 0;
  border: none;
  background: transparent;
  max-width: none;
  max-height: none;
  width: 100%;
  height: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
}

.modal::backdrop {
  background: rgba(16, 24, 18, 0.55);
}

.modal-container {
  background: var(--neutral-0);
  border-radius: var(--radius-xl);
  width: calc(100% - 24px);
  max-height: calc(100dvh - 24px);
  box-shadow: var(--shadow-xl);
  display: flex;
  flex-direction: column;
  overflow: hidden;
}

.modal-header {
  padding: var(--space-4) var(--space-4) var(--space-4) var(--space-6);
  border-bottom: 1px solid var(--color-border);
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: var(--space-3);
  flex-shrink: 0;
}

.modal-title {
  font-family: var(--font-serif);
  font-size: var(--text-lg);
  font-weight: 700;
  color: var(--color-heading);
  margin: 0;
}

.modal-close {
  width: var(--control-height);
  height: var(--control-height);
  flex-shrink: 0;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: var(--radius-full);
  color: var(--color-text-muted);
}

.modal-close:hover {
  background: var(--color-surface-muted);
  color: var(--color-text);
}

.modal-body {
  padding: var(--space-6);
  font-size: var(--text-base);
  color: var(--color-text);
  line-height: 1.6;
  overflow-y: auto;
  overscroll-behavior: contain;
}

.modal-footer {
  padding: var(--space-4) var(--space-6);
  background: var(--color-surface-muted);
  border-top: 1px solid var(--color-border);
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: var(--space-3);
  flex-shrink: 0;
}

@media (max-width: 480px) {
  .modal-body {
    padding: var(--space-5) var(--space-4);
  }

  .modal-footer {
    padding: var(--space-3) var(--space-4);
  }

  .modal-footer :deep(.btn) {
    flex: 1 1 auto;
  }
}

@media (prefers-reduced-motion: no-preference) {
  .modal[open] .modal-container {
    animation: modal-in var(--duration-base) var(--ease-standard);
  }
}

@keyframes modal-in {
  from { opacity: 0; transform: translateY(8px); }
  to { opacity: 1; transform: none; }
}
</style>
