<template>
  <UiBaseModal
    :model-value="!!request"
    :title="request?.title ?? ''"
    :describedby="request?.message ? messageId : undefined"
    max-width="460px"
    @close="cancel"
  >
    <form v-if="request" :id="formId" class="confirm" novalidate @submit.prevent="submit">
      <p v-if="request.message" :id="messageId" class="confirm__message">{{ request.message }}</p>

      <template v-if="request.kind === 'confirm' && request.requireText">
        <p class="confirm__warning">{{ $t('common.confirm.irreversible') }}</p>
        <div class="field">
          <label :for="inputId">{{ $t('common.confirm.type_to_confirm', { text: request.requireText }) }}</label>
          <input
            :id="inputId"
            v-model="text"
            type="text"
            autocomplete="off"
            spellcheck="false"
            :aria-invalid="showError ? 'true' : undefined"
            :aria-describedby="showError ? errorId : undefined"
          >
          <p v-if="showError" :id="errorId" class="field__error">{{ $t('common.confirm.type_mismatch') }}</p>
        </div>
      </template>

      <div v-else-if="request.kind === 'prompt'" class="field">
        <label :for="inputId">{{ request.label }}<span v-if="!request.required" class="form-optional"> {{ $t('common.optional') }}</span></label>
        <p v-if="request.hint" :id="hintId" class="form-hint">{{ request.hint }}</p>
        <textarea
          v-if="request.multiline"
          :id="inputId"
          v-model="text"
          rows="4"
          :maxlength="request.maxlength"
          :placeholder="request.placeholder"
          :aria-invalid="showError ? 'true' : undefined"
          :aria-describedby="describedBy"
        />
        <input
          v-else
          :id="inputId"
          v-model="text"
          :type="request.type ?? 'text'"
          :maxlength="request.maxlength"
          :placeholder="request.placeholder"
          :aria-invalid="showError ? 'true' : undefined"
          :aria-describedby="describedBy"
        >
        <p v-if="showError" :id="errorId" class="field__error">{{ $t('common.confirm.required') }}</p>
      </div>
    </form>

    <template #footer>
      <button type="button" class="btn btn--ghost" @click="cancel">{{ request?.cancelLabel || $t('common.confirm.cancel') }}</button>
      <button
        type="submit"
        :form="formId"
        class="btn"
        :class="request?.tone === 'danger' ? 'btn--danger' : 'btn--primary'"
        :aria-disabled="blocked ? 'true' : undefined"
      >
        {{ request?.confirmLabel || $t('common.confirm.confirm') }}
      </button>
    </template>
  </UiBaseModal>
</template>

<script setup lang="ts">
/** Fenêtre de confirmation et de saisie partagée (useConfirm) : une seule instance, dans app.vue. */
const { active, settle } = useConfirmState()
const request = computed(() => active.value?.request ?? null)
const text = ref('')
const attempted = ref(false)
const formId = useId()
const inputId = useId()
const messageId = useId()
const hintId = useId()
const errorId = useId()

watch(request, (value) => {
  text.value = value?.kind === 'prompt' ? (value.value ?? '') : ''
  attempted.value = false
})

const blocked = computed(() => {
  const value = request.value
  if (!value) return true
  if (value.kind === 'confirm') return !!value.requireText && text.value.trim() !== value.requireText
  return !!value.required && !text.value.trim()
})
const showError = computed(() => attempted.value && blocked.value)
const describedBy = computed(() => {
  const ids = []
  if (request.value?.kind === 'prompt' && request.value.hint) ids.push(hintId)
  if (showError.value) ids.push(errorId)
  return ids.join(' ') || undefined
})

function submit() {
  attempted.value = true
  if (blocked.value) {
    document.getElementById(inputId)?.focus()
    return
  }
  settle(request.value?.kind === 'prompt' ? text.value.trim() : true)
}

function cancel() {
  if (!request.value) return
  settle(request.value.kind === 'prompt' ? null : false)
}
</script>

<style scoped>
.confirm {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
}

.confirm__message {
  white-space: pre-line;
}

.confirm__warning {
  font-weight: 600;
  color: var(--color-danger);
}
</style>
