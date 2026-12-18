<template>
  <div>
    <div class="admin-list-header">
      <div class="admin-page-header">
        <h1 class="admin-page-title">{{ $t('admin.galleries.title') }}</h1>
        <p class="admin-page-desc">{{ $t('admin.galleries.count', { count: galleries.length }, galleries.length) }}</p>
      </div>
      <NuxtLinkLocale to="/admin/galleries/new" class="btn btn--primary btn--sm">{{ $t('admin.galleries.new') }}</NuxtLinkLocale>
    </div>

    <p v-if="error" class="form-error" role="alert">{{ $t('admin.common.load_failed') }} <button type="button" class="link" @click="refresh()">{{ $t('common.actions.retry') }}</button></p>

    <div class="admin-table-wrap">
      <table class="admin-table" role="table" :aria-busy="pending ? 'true' : 'false'">
        <caption class="sr-only">{{ $t('admin.galleries.caption') }}</caption>
        <thead role="rowgroup">
          <tr role="row">
            <th scope="col" role="columnheader">{{ $t('admin.galleries.columns.event') }}</th>
            <th scope="col" role="columnheader">{{ $t('admin.galleries.columns.description') }}</th>
            <th scope="col" role="columnheader">{{ $t('admin.galleries.columns.photos') }}</th>
            <th scope="col" role="columnheader">{{ $t('admin.galleries.columns.created') }}</th>
            <th scope="col" role="columnheader"><span class="sr-only">{{ $t('admin.common.actions') }}</span></th>
          </tr>
        </thead>
        <tbody role="rowgroup">
          <tr v-for="gallery in galleries" :key="gallery.id" role="row">
            <td role="cell" :data-label="$t('admin.galleries.columns.event')" class="cell-strong">{{ gallery.eventTitle || $t('admin.galleries.untitled') }}</td>
            <td role="cell" :data-label="$t('admin.galleries.columns.description')" class="cell-muted">{{ gallery.description || '—' }}</td>
            <td role="cell" :data-label="$t('admin.galleries.columns.photos')">{{ $t('admin.galleries.photos', { count: gallery.images?.length ?? 0 }, gallery.images?.length ?? 0) }}</td>
            <td role="cell" :data-label="$t('admin.galleries.columns.created')" class="cell-muted"><time :datetime="gallery.createdAt">{{ format.shortDate(gallery.createdAt) }}</time></td>
            <td role="cell" :data-label="$t('admin.common.actions')">
              <span class="row-actions">
                <NuxtLinkLocale :to="`/admin/galleries/${gallery.id}/edit`" class="btn btn--ghost btn--sm">{{ $t('admin.common.edit') }}<span class="sr-only"> : {{ gallery.eventTitle }}</span></NuxtLinkLocale>
                <button type="button" class="btn btn--danger-outline btn--sm" :disabled="busyId === gallery.id" @click="deleteGallery(gallery)">{{ $t('admin.common.delete') }}<span class="sr-only"> : {{ gallery.eventTitle }}</span></button>
              </span>
            </td>
          </tr>
          <tr v-if="!pending && !error && !galleries.length" role="row"><td role="cell" colspan="5" class="empty-row">{{ $t('admin.galleries.empty') }}</td></tr>
        </tbody>
      </table>
    </div>
  </div>
</template>

<script setup lang="ts">
/** Galeries photo des événements : liste, modification, suppression confirmée. */
definePageMeta({ layout: 'admin' })

interface GalleryRow { id: string, eventTitle: string | null, description: string | null, images: string[] | null, createdAt: string }

const { t } = useI18n()
const format = useLocaleFormat()
const confirm = useConfirm()
const toast = useToast()

const { data: response, pending, error, refresh } = await useFetch<{ data: GalleryRow[] }>('/api/admin/galleries')
const galleries = computed(() => response.value?.data ?? [])

const busyId = ref<string | null>(null)
async function deleteGallery(gallery: GalleryRow) {
  const confirmed = await confirm({
    title: t('admin.galleries.delete_dialog.title'),
    message: t('admin.galleries.delete_dialog.message', { title: gallery.eventTitle ?? t('admin.galleries.untitled') }),
    confirmLabel: t('admin.galleries.delete_dialog.confirm'),
    tone: 'danger',
  })
  if (!confirmed) return
  busyId.value = gallery.id
  try {
    await $fetch(`/api/admin/galleries/${gallery.id}`, { method: 'DELETE' })
    toast.success(t('admin.galleries.deleted'))
    await refresh()
  }
  catch (failure) {
    toast.error(apiErrorMessage(failure, t('admin.common.action_failed')))
  }
  finally {
    busyId.value = null
  }
}
</script>
