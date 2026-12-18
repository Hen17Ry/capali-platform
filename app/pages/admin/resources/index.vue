<template>
  <div>
    <div class="admin-list-header">
      <div class="admin-page-header">
        <h1 class="admin-page-title">{{ $t('admin.resources.title') }}</h1>
        <p class="admin-page-desc" aria-live="polite">{{ $t('admin.resources.count', { count: meta?.total ?? 0 }, meta?.total ?? 0) }}</p>
      </div>
      <NuxtLinkLocale to="/admin/resources/new" class="btn btn--primary btn--sm">{{ $t('admin.resources.new') }}</NuxtLinkLocale>
    </div>

    <form class="admin-filters" role="search" :aria-label="$t('admin.resources.filters')" @submit.prevent>
      <div class="admin-filters__search">
        <label for="resources-search">{{ $t('admin.resources.search_label') }}</label>
        <input id="resources-search" v-model="filters.search" type="search" class="form-input" autocomplete="off">
      </div>
      <div class="field admin-filters__field">
        <label for="resources-status">{{ $t('admin.resources.columns.status') }}</label>
        <select id="resources-status" v-model="filters.status" class="form-select">
          <option value="">{{ $t('admin.users.list.all') }}</option>
          <option value="published">{{ $t('admin.resources.published') }}</option>
          <option value="draft">{{ $t('admin.resources.draft') }}</option>
        </select>
      </div>
      <div class="field admin-filters__field">
        <label for="resources-theme">{{ $t('admin.resources.columns.theme') }}</label>
        <select id="resources-theme" v-model="filters.theme" class="form-select">
          <option value="">{{ $t('admin.users.list.all') }}</option>
          <option v-for="theme in THEMES" :key="theme" :value="theme">{{ themeLabel(theme) }}</option>
        </select>
      </div>
      <div class="field admin-filters__field">
        <label for="resources-sort">{{ $t('admin.users.list.sort') }}</label>
        <select id="resources-sort" v-model="filters.sort" class="form-select">
          <option value="newest">{{ $t('admin.resources.sorts.newest') }}</option>
          <option value="oldest">{{ $t('admin.resources.sorts.oldest') }}</option>
          <option value="title">{{ $t('admin.resources.sorts.title') }}</option>
        </select>
      </div>
    </form>

    <p v-if="error" class="form-error" role="alert">{{ $t('admin.common.load_failed') }} <button type="button" class="link" @click="refresh()">{{ $t('common.actions.retry') }}</button></p>

    <div class="admin-table-wrap">
      <table class="admin-table" role="table" :aria-busy="pending ? 'true' : 'false'">
        <caption class="sr-only">{{ $t('admin.resources.caption') }}</caption>
        <thead role="rowgroup">
          <tr role="row">
            <th scope="col" role="columnheader">{{ $t('admin.resources.columns.title') }}</th>
            <th scope="col" role="columnheader">{{ $t('admin.resources.columns.theme') }}</th>
            <th scope="col" role="columnheader">{{ $t('admin.resources.columns.level') }}</th>
            <th scope="col" role="columnheader">{{ $t('admin.resources.columns.status') }}</th>
            <th scope="col" role="columnheader">{{ $t('admin.resources.columns.created') }}</th>
            <th scope="col" role="columnheader"><span class="sr-only">{{ $t('admin.common.actions') }}</span></th>
          </tr>
        </thead>
        <tbody role="rowgroup">
          <tr v-for="item in resourcesList" :key="item.id" role="row">
            <td role="cell" :data-label="$t('admin.resources.columns.title')">
              <span class="cell-strong">{{ item.title }}</span>
              <span class="resource-type">{{ resourceTypeLabel(item.type) }}</span>
            </td>
            <td role="cell" :data-label="$t('admin.resources.columns.theme')">{{ themeLabel(item.theme) }}</td>
            <td role="cell" :data-label="$t('admin.resources.columns.level')">{{ resourceLevelLabel(item.targetLevel) }}</td>
            <td role="cell" :data-label="$t('admin.resources.columns.status')">
              <span class="status" :class="item.isDraft ? 'status--neutral' : 'status--success'">{{ item.isDraft ? $t('admin.resources.draft') : $t('admin.resources.published') }}</span>
            </td>
            <td role="cell" :data-label="$t('admin.resources.columns.created')" class="cell-muted"><time :datetime="item.createdAt">{{ format.shortDate(item.createdAt) }}</time></td>
            <td role="cell" :data-label="$t('admin.common.actions')">
              <span class="row-actions">
                <NuxtLinkLocale v-if="!item.isDraft" :to="`/resources/${item.id}`" class="btn btn--ghost btn--sm">{{ $t('admin.common.view') }}<span class="sr-only"> : {{ item.title }}</span></NuxtLinkLocale>
                <NuxtLinkLocale :to="`/admin/resources/${item.id}/edit`" class="btn btn--ghost btn--sm">{{ $t('admin.common.edit') }}<span class="sr-only"> : {{ item.title }}</span></NuxtLinkLocale>
                <button type="button" class="btn btn--secondary btn--sm" :disabled="busyId === item.id" @click="togglePublish(item)">
                  {{ item.isDraft ? $t('admin.resources.publish') : $t('admin.resources.unpublish') }}<span class="sr-only"> : {{ item.title }}</span>
                </button>
                <button type="button" class="btn btn--danger-outline btn--sm" :disabled="busyId === item.id" @click="deleteResource(item)">{{ $t('admin.common.delete') }}<span class="sr-only"> : {{ item.title }}</span></button>
              </span>
            </td>
          </tr>
          <tr v-if="!pending && !resourcesList.length" role="row">
            <td role="cell" colspan="6" class="empty-row">{{ hasFilters ? $t('admin.resources.empty_filtered') : $t('admin.resources.empty') }}</td>
          </tr>
        </tbody>
      </table>
    </div>

    <UiPagination v-model:page="page" :total="meta?.totalPages ?? 1" :label="$t('admin.resources.pagination')" />
  </div>
</template>

<script setup lang="ts">
/** Ressources : recherche, filtres (statut, thème), tri, pagination ; publication et suppression confirmées. */
definePageMeta({ layout: 'admin' })

interface ResourceRow { id: string, title: string, type: string, theme: string, targetLevel: string, isDraft: boolean, createdAt: string }

const THEMES = ['logement', 'banque', 'etudes', 'emploi', 'vie_quotidienne', 'sante', 'orientation', 'droits'] as const

const { t } = useI18n()
const format = useLocaleFormat()
const { themeLabel, resourceLevelLabel, resourceTypeLabel } = useLabels()
const confirm = useConfirm()
const toast = useToast()

const filters = reactive({ search: '', status: '', theme: '', sort: 'newest' })
const page = ref(1)
const debouncedSearch = ref('')
let searchTimer: ReturnType<typeof setTimeout> | undefined
watch(() => filters.search, (value) => {
  clearTimeout(searchTimer)
  searchTimer = setTimeout(() => {
    debouncedSearch.value = value
  }, 300)
})
onBeforeUnmount(() => clearTimeout(searchTimer))
watch(() => [debouncedSearch.value, filters.status, filters.theme, filters.sort], () => {
  page.value = 1
})
const hasFilters = computed(() => Boolean(filters.search || filters.status || filters.theme))

const query = computed(() => ({
  page: page.value,
  perPage: 20,
  sort: filters.sort,
  ...(debouncedSearch.value.trim() ? { search: debouncedSearch.value.trim() } : {}),
  ...(filters.status ? { status: filters.status } : {}),
  ...(filters.theme ? { theme: filters.theme } : {}),
}))
const { data: response, pending, error, refresh } = await useFetch<{ data: ResourceRow[], meta: { total: number, totalPages: number } }>('/api/admin/resources', { query })
const resourcesList = computed(() => response.value?.data ?? [])
const meta = computed(() => response.value?.meta)

const busyId = ref<string | null>(null)
async function run(item: ResourceRow, request: () => Promise<unknown>, success: string) {
  busyId.value = item.id
  try {
    await request()
    toast.success(success)
    await refresh()
  }
  catch (failure) {
    toast.error(apiErrorMessage(failure, t('admin.common.action_failed')))
  }
  finally {
    busyId.value = null
  }
}

async function togglePublish(item: ResourceRow) {
  const publish = item.isDraft
  if (!publish) {
    const confirmed = await confirm({
      title: t('admin.resources.unpublish_dialog.title'),
      message: t('admin.resources.unpublish_dialog.message', { title: item.title }),
      confirmLabel: t('admin.resources.unpublish'),
    })
    if (!confirmed) return
  }
  await run(item, () => $fetch(`/api/admin/resources/${item.id}`, { method: 'PATCH', body: { isDraft: !publish } }), t(publish ? 'admin.resources.published_done' : 'admin.resources.unpublished_done'))
}

async function deleteResource(item: ResourceRow) {
  const confirmed = await confirm({
    title: t('admin.resources.delete_dialog.title'),
    message: t('admin.resources.delete_dialog.message', { title: item.title }),
    confirmLabel: t('admin.resources.delete_dialog.confirm'),
    tone: 'danger',
  })
  if (!confirmed) return
  await run(item, () => $fetch(`/api/admin/resources/${item.id}`, { method: 'DELETE' }), t('admin.resources.deleted'))
}
</script>

<style scoped>
.resource-type { display: block; font-size: var(--text-xs); color: var(--color-text-muted); margin-top: 2px; }
</style>
