<template>
  <div>
    <div class="admin-page-header">
      <NuxtLinkLocale to="/admin/galleries" class="back-link"><span aria-hidden="true">←</span> {{ $t('admin.galleries.back') }}</NuxtLinkLocale>
      <h1 class="admin-page-title">{{ isEdit ? $t('admin.galleries.form.edit_title') : $t('admin.galleries.form.new_title') }}</h1>
    </div>

    <p v-if="loadFailed" class="form-error" role="alert">{{ $t('admin.galleries.form.load_error') }}</p>

    <form v-else class="admin-form" novalidate @submit.prevent="submitGallery">
      <UiErrorSummary :items="issues" :field-ids="FIELD_IDS" />

      <div class="admin-form__grid">
        <div class="admin-form__main">
          <fieldset class="form-card">
            <legend class="form-card__title">{{ $t('admin.galleries.form.details') }}</legend>
            <div class="field">
              <label for="gallery-event">{{ $t('admin.galleries.form.event') }}</label>
              <select id="gallery-event" v-model="form.eventId" class="form-select" required :aria-invalid="invalid('eventId')">
                <option value="" disabled>{{ $t('admin.galleries.form.choose_event') }}</option>
                <option v-for="item in events" :key="item.id" :value="item.id">{{ item.title }} ({{ format.shortDate(item.eventDate) }})</option>
              </select>
            </div>
            <div class="field">
              <label for="gallery-description">{{ $t('admin.galleries.form.description') }} <span class="form-optional">({{ $t('common.optional') }})</span></label>
              <textarea id="gallery-description" v-model="form.description" class="form-textarea" rows="4" maxlength="2000" />
            </div>
          </fieldset>

          <fieldset class="form-card">
            <legend class="form-card__title">{{ $t('admin.galleries.form.photos') }}</legend>
            <p v-if="uploadError" class="form-error" role="alert">{{ uploadError }}</p>
            <ul v-if="form.images.length" class="photo-grid">
              <li v-for="(image, index) in form.images" :key="image" class="photo-grid__item">
                <img :src="image" alt="" width="200" height="150" loading="lazy">
                <button type="button" class="btn btn--secondary btn--sm photo-grid__remove" @click="removeImage(index)">
                  {{ $t('admin.galleries.form.remove_photo', { n: index + 1 }) }}
                </button>
              </li>
            </ul>
            <p v-else class="form-hint">{{ $t('admin.galleries.form.no_photos') }}</p>
            <div class="photo-upload">
              <input id="gallery-photos" ref="fileInput" type="file" multiple accept="image/jpeg,image/png,image/webp" class="photo-upload__input" aria-describedby="gallery-photos-hint" :disabled="uploading" @change="handleFileUpload">
              <label for="gallery-photos" class="btn btn--secondary btn--sm photo-upload__label" :aria-busy="uploading ? 'true' : undefined">
                {{ uploading ? $t('admin.galleries.form.uploading', { done: uploadProgress.done, total: uploadProgress.total }) : $t('admin.galleries.form.add_photos') }}
              </label>
              <p id="gallery-photos-hint" class="form-hint">{{ $t('admin.galleries.form.photos_hint') }}</p>
            </div>
            <p class="sr-only" aria-live="polite">{{ $t('admin.galleries.photos', { count: form.images.length }, form.images.length) }}</p>
          </fieldset>
        </div>

        <div class="admin-form__side">
          <div class="form-card form-card--actions">
            <button type="submit" class="btn btn--primary btn--full" :disabled="submitting || uploading" :aria-busy="submitting ? 'true' : undefined">
              {{ isEdit ? $t('admin.common.save') : $t('admin.galleries.form.create') }}
            </button>
            <NuxtLinkLocale to="/admin/galleries" class="btn btn--ghost btn--full">{{ $t('common.actions.cancel') }}</NuxtLinkLocale>
          </div>
        </div>
      </div>
    </form>
  </div>
</template>

<script setup lang="ts">
/**
 * Galerie photo d'un événement, commune à la création (/admin/galleries/new) et à la modification
 * (/admin/galleries/:id/edit). Les photos sont déposées une à une ; une photo en échec n'annule pas les autres.
 */
const props = defineProps<{ galleryId?: string }>()

const FIELD_IDS: Record<string, string> = { eventId: 'gallery-event', description: 'gallery-description', images: 'gallery-photos' }

const { t } = useI18n()
const toast = useToast()
const format = useLocaleFormat()
const localePath = useLocalePath()
const isEdit = computed(() => Boolean(props.galleryId))

const form = reactive({ eventId: '', description: '', images: [] as string[] })

const loadFailed = ref(false)
if (props.galleryId) {
  const { data, error } = await useFetch<{ data: { eventId?: string, description?: string | null, images?: string[] } }>(`/api/admin/galleries/${props.galleryId}`)
  const gallery = data.value?.data
  if (error.value || !gallery) loadFailed.value = true
  else Object.assign(form, { eventId: gallery.eventId ?? '', description: gallery.description ?? '', images: [...(gallery.images ?? [])] })
}

const { data: eventsData } = await useFetch<{ data: Array<{ id: string, title: string, eventDate: string }> }>('/api/admin/events')
const events = computed(() => eventsData.value?.data ?? [])

const fileInput = ref<HTMLInputElement | null>(null)
const uploading = ref(false)
const uploadError = ref('')
const uploadProgress = reactive({ done: 0, total: 0 })

async function handleFileUpload(event: Event) {
  const files = Array.from((event.target as HTMLInputElement).files ?? [])
  if (!files.length) return
  uploading.value = true
  uploadError.value = ''
  Object.assign(uploadProgress, { done: 0, total: files.length })
  let failed = 0
  for (const file of files) {
    try {
      const body = new FormData()
      body.append('file', file)
      const response = await $fetch<{ data: { url: string } }>('/api/upload/image?folder=galleries', { method: 'POST', body })
      if (response.data?.url) form.images.push(response.data.url)
    }
    catch {
      failed++
    }
    uploadProgress.done++
  }
  uploading.value = false
  if (fileInput.value) fileInput.value.value = ''
  if (failed) uploadError.value = t('admin.galleries.form.upload_failed', { count: failed }, failed)
  else toast.success(t('admin.galleries.form.uploaded', { count: files.length }, files.length))
}

function removeImage(index: number) {
  form.images.splice(index, 1)
  fileInput.value?.focus()
}

const issues = ref<Array<{ path: string, message: string }>>([])
const invalid = (path: string) => (issues.value.some(issue => issue.path === path) ? 'true' : undefined)

const submitting = ref(false)
async function submitGallery() {
  const local: Array<{ path: string, message: string }> = []
  if (!form.eventId) local.push({ path: 'eventId', message: t('admin.galleries.form.errors.event') })
  if (!form.images.length) local.push({ path: 'images', message: t('admin.galleries.form.errors.photos') })
  issues.value = local
  if (local.length) return
  submitting.value = true
  try {
    if (props.galleryId) await $fetch(`/api/admin/galleries/${props.galleryId}`, { method: 'PUT', body: form })
    else await $fetch('/api/admin/galleries', { method: 'POST', body: form })
    toast.success(t(props.galleryId ? 'admin.galleries.form.saved' : 'admin.galleries.form.created'))
    await navigateTo(localePath('/admin/galleries'))
  }
  catch (error) {
    const fieldIssues = apiErrorIssues(error)
    issues.value = fieldIssues.length ? fieldIssues : [{ path: '', message: apiErrorMessage(error, t('admin.common.save_failed')) }]
  }
  finally {
    submitting.value = false
  }
}
</script>

<style scoped>
.photo-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: var(--space-3); margin-bottom: var(--space-4); list-style: none; padding: 0; }
.photo-grid__item { display: grid; gap: var(--space-2); }
.photo-grid__item img { width: 100%; height: auto; aspect-ratio: 4 / 3; object-fit: cover; border-radius: var(--radius-md); border: 1px solid var(--color-border); }
.photo-grid__remove { width: 100%; }
.photo-upload { display: grid; gap: var(--space-2); justify-items: start; }
.photo-upload__input { position: absolute; width: 1px; height: 1px; opacity: 0; overflow: hidden; }
.photo-upload__input:focus-visible + .photo-upload__label { outline: var(--focus-ring); outline-offset: 2px; }
.photo-upload__label { cursor: pointer; }
</style>
