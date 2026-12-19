<template>
  <div class="image-upload">
    <figure v-if="modelValue" class="image-upload__preview">
      <img :src="modelValue" alt="" width="320" height="180">
      <figcaption class="sr-only">{{ $t('admin.upload.current') }}</figcaption>
    </figure>
    <p v-if="error" :id="`${inputId}-error`" class="form-error" role="alert">{{ error }}</p>
    <div class="image-upload__actions">
      <!-- Champ fichier réel, masqué visuellement mais atteignable au clavier : le bouton visible est son libellé. -->
      <input :id="inputId" ref="input" type="file" accept="image/jpeg,image/png,image/webp,image/gif" class="image-upload__input" :aria-describedby="`${inputId}-hint${error ? ` ${inputId}-error` : ''}`" :disabled="uploading" @change="upload">
      <label :for="inputId" class="btn btn--secondary btn--sm image-upload__choose" :aria-busy="uploading ? 'true' : undefined">
        {{ uploading ? $t('admin.upload.uploading') : modelValue ? $t('admin.upload.replace') : $t('admin.upload.add') }}
      </label>
      <button v-if="modelValue" type="button" class="btn btn--ghost btn--sm" @click="remove">{{ $t('admin.upload.remove') }}</button>
    </div>
    <p :id="`${inputId}-hint`" class="form-hint">{{ $t('admin.upload.hint') }}</p>
  </div>
</template>

<script setup lang="ts">
/** Image d'illustration du back-office (événement, ressource) : dépôt sur /api/upload/image, aperçu, retrait. */
const props = defineProps<{ modelValue: string | null | undefined, folder: string, inputId: string }>()
const emit = defineEmits<{ 'update:modelValue': [value: string] }>()

const { t } = useI18n()
const toast = useToast()
const input = ref<HTMLInputElement | null>(null)
const uploading = ref(false)
const error = ref('')

async function upload(event: Event) {
  const file = (event.target as HTMLInputElement).files?.[0]
  if (!file) return
  uploading.value = true
  error.value = ''
  try {
    const body = new FormData()
    body.append('file', file)
    const response = await $fetch<{ data: { url: string } }>(`/api/upload/image?folder=${props.folder}`, { method: 'POST', body })
    emit('update:modelValue', response.data.url)
    toast.success(t('admin.upload.done'))
  }
  catch (failure) {
    error.value = apiErrorMessage(failure, t('admin.upload.failed'))
  }
  finally {
    uploading.value = false
    if (input.value) input.value.value = ''
  }
}

function remove() {
  emit('update:modelValue', '')
  error.value = ''
  input.value?.focus()
}
</script>

<style scoped>
.image-upload { display: grid; gap: var(--space-3); }
.image-upload__preview { margin: 0; border-radius: var(--radius-md); overflow: hidden; border: 1px solid var(--color-border); }
.image-upload__preview img { width: 100%; height: auto; aspect-ratio: 16 / 9; object-fit: cover; display: block; }
.image-upload__actions { display: flex; flex-wrap: wrap; gap: var(--space-2); }
.image-upload__input { position: absolute; width: 1px; height: 1px; opacity: 0; overflow: hidden; }
.image-upload__input:focus-visible + .image-upload__choose { outline: var(--focus-ring); outline-offset: 2px; }
.image-upload__input:disabled + .image-upload__choose { opacity: 0.6; cursor: progress; }
.image-upload__choose { cursor: pointer; }
</style>
