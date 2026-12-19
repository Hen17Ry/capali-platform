<template>
  <div class="avatar-field">
    <UiUserAvatar :src="modelValue || null" :name="name" :size="96" />
    <div class="avatar-field__actions">
      <template v-if="canUpload">
        <div class="avatar-field__buttons">
          <label class="btn btn--outline btn--sm" :class="{ 'is-loading': uploading }">
            <input ref="input" type="file" accept="image/jpeg,image/png,image/webp" class="sr-only" :disabled="uploading" @change="choose">
            {{ uploading ? $t('account.avatar.uploading') : $t('account.avatar.change') }}
          </label>
          <button v-if="modelValue" type="button" class="btn btn--ghost btn--sm" @click="emit('update:modelValue', '')">{{ $t('account.avatar.remove') }}</button>
        </div>
        <p class="avatar-field__hint">{{ $t('account.avatar.hint') }}</p>
      </template>
      <p v-else class="avatar-field__hint avatar-field__hint--warn">{{ $t('account.avatar.verify_first') }}</p>
      <p v-if="error" class="avatar-field__error" role="alert">{{ error }}</p>
    </div>

    <UiBaseModal v-model="previewOpen" :title="$t('account.avatar.preview_title')">
      <p class="avatar-field__hint">{{ $t('account.avatar.preview_text') }}</p>
      <div class="avatar-field__preview">
        <canvas ref="canvas" width="320" height="320" class="avatar-field__canvas" role="img" :aria-label="$t('account.avatar.preview_title')" />
      </div>
      <label class="avatar-field__zoom">
        <span>{{ $t('account.avatar.zoom') }}</span>
        <input v-model.number="zoom" type="range" min="1" max="3" step="0.05">
      </label>
      <template #footer>
        <button type="button" class="btn btn--outline" @click="previewOpen = false">{{ $t('common.actions.cancel') }}</button>
        <button type="button" class="btn btn--primary" :disabled="uploading" @click="upload">{{ $t('account.avatar.use') }}</button>
      </template>
    </UiBaseModal>
  </div>
</template>

<script setup lang="ts">
/**
 * Photo de profil : recadrage carré centré (avec zoom) dans le navigateur, puis envoi d'une image de 512 px.
 * Adresse email confirmée obligatoire (PD-09, règle appliquée aussi par le serveur) ; sinon, initiales.
 */
const props = defineProps<{ modelValue: string, name: string, canUpload: boolean }>()
const emit = defineEmits<{ 'update:modelValue': [value: string] }>()

const { t } = useI18n()
const MAX_BYTES = 5 * 1024 * 1024
const OUTPUT = 512
const input = ref<HTMLInputElement | null>(null)
const canvas = ref<HTMLCanvasElement | null>(null)
const previewOpen = ref(false)
const uploading = ref(false)
const error = ref('')
const zoom = ref(1)
let image: HTMLImageElement | null = null

function draw(target: HTMLCanvasElement, size: number) {
  if (!image) return
  const context = target.getContext('2d')
  if (!context) return
  const side = Math.min(image.naturalWidth, image.naturalHeight) / zoom.value
  const sx = (image.naturalWidth - side) / 2
  const sy = (image.naturalHeight - side) / 2
  context.clearRect(0, 0, size, size)
  context.drawImage(image, sx, sy, side, side, 0, 0, size, size)
}

watch(zoom, () => canvas.value && draw(canvas.value, canvas.value.width))

function choose(event: Event) {
  error.value = ''
  const file = (event.target as HTMLInputElement).files?.[0]
  if (input.value) input.value.value = ''
  if (!file) return
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > MAX_BYTES) {
    error.value = t('account.avatar.invalid')
    return
  }
  const url = URL.createObjectURL(file)
  const loaded = new Image()
  loaded.onload = async () => {
    image = loaded
    zoom.value = 1
    previewOpen.value = true
    await nextTick()
    if (canvas.value) draw(canvas.value, canvas.value.width)
    URL.revokeObjectURL(url)
  }
  loaded.onerror = () => {
    error.value = t('account.avatar.invalid')
    URL.revokeObjectURL(url)
  }
  loaded.src = url
}

async function upload() {
  if (!image) return
  uploading.value = true
  error.value = ''
  try {
    const output = document.createElement('canvas')
    output.width = OUTPUT
    output.height = OUTPUT
    draw(output, OUTPUT)
    const blob = await new Promise<Blob | null>(resolve => output.toBlob(resolve, 'image/jpeg', 0.9))
    if (!blob) throw new Error('canvas')
    const body = new FormData()
    body.append('file', blob, 'avatar.jpg')
    const response = await $fetch<{ data: { url: string } }>('/api/upload/image?folder=avatars', { method: 'POST', body })
    emit('update:modelValue', response.data.url)
    previewOpen.value = false
  }
  catch (failure) {
    error.value = apiErrorMessage(failure, t('account.avatar.failed'))
  }
  finally {
    uploading.value = false
  }
}

defineExpose({ props })
</script>

<style scoped>
.avatar-field { display: flex; align-items: center; gap: var(--space-5); flex-wrap: wrap; }
.avatar-field__actions { display: flex; flex-direction: column; gap: var(--space-2); flex: 1 1 220px; }
.avatar-field__buttons { display: flex; gap: var(--space-2); flex-wrap: wrap; }
.avatar-field__hint { font-size: 12px; color: var(--neutral-600); line-height: 1.5; }
.avatar-field__hint--warn { color: var(--gold-800); }
.avatar-field__error { font-size: var(--text-sm); color: var(--red-600); }
.avatar-field__preview { display: flex; justify-content: center; margin: var(--space-4) 0; }
.avatar-field__canvas { width: 240px; height: 240px; border-radius: 50%; background: var(--neutral-100); }
.avatar-field__zoom { display: flex; align-items: center; gap: var(--space-3); font-size: var(--text-sm); }
.avatar-field__zoom input { flex: 1; accent-color: var(--green-600); }
.sr-only { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip: rect(0,0,0,0); border: 0; }
.btn--ghost { background: none; border: none; color: var(--neutral-600); text-decoration: underline; }
</style>
