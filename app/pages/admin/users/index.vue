<template>
  <div>
    <div class="admin-page-header">
      <h1 class="admin-page-title">{{ $t('admin.users.list.title') }}</h1>
      <p class="admin-page-desc" aria-live="polite">{{ $t('admin.users.list.count', { count: meta?.total ?? 0 }, meta?.total ?? 0) }}</p>
    </div>

    <form class="admin-filters" role="search" :aria-label="$t('admin.users.list.filters')" @submit.prevent>
      <div class="admin-filters__search">
        <label for="users-search">{{ $t('admin.users.list.search_label') }}</label>
        <input id="users-search" v-model="filters.search" type="search" class="form-input" autocomplete="off">
      </div>
      <div class="field admin-filters__field">
        <label for="users-status">{{ $t('admin.users.status') }}</label>
        <select id="users-status" v-model="filters.status" class="form-select">
          <option value="">{{ $t('admin.users.list.all') }}</option>
          <option v-for="code in STATUSES" :key="code" :value="code">{{ statusLabel(code) }}</option>
        </select>
      </div>
      <div class="field admin-filters__field">
        <label for="users-state">{{ $t('admin.users.list.state') }}</label>
        <select id="users-state" v-model="filters.state" class="form-select">
          <option value="">{{ $t('admin.users.list.all') }}</option>
          <option v-for="code in STATES" :key="code" :value="code">{{ $t(`admin.users.list.states.${code}`) }}</option>
        </select>
      </div>
      <div class="field admin-filters__field">
        <label for="users-role">{{ $t('admin.users.list.role') }}</label>
        <select id="users-role" v-model="filters.role" class="form-select">
          <option value="">{{ $t('admin.users.list.all') }}</option>
          <option value="admin">{{ $t('admin.users.list.roles.admin') }}</option>
          <option value="member">{{ $t('admin.users.list.roles.member') }}</option>
        </select>
      </div>
      <div class="field admin-filters__field">
        <label for="users-sort">{{ $t('admin.users.list.sort') }}</label>
        <select id="users-sort" v-model="filters.sort" class="form-select">
          <option v-for="code in SORTS" :key="code" :value="code">{{ $t(`admin.users.list.sorts.${code}`) }}</option>
        </select>
      </div>
      <button v-if="hasFilters" type="button" class="btn btn--ghost btn--sm admin-filters__reset" @click="resetFilters">{{ $t('admin.users.list.reset') }}</button>
    </form>

    <p v-if="error" class="form-error" role="alert">{{ $t('admin.users.list.load_error') }} <button type="button" class="link" @click="refresh()">{{ $t('common.actions.retry') }}</button></p>

    <div class="admin-table-wrap" :aria-busy="pending ? 'true' : 'false'">
      <table class="admin-table" role="table">
        <caption class="sr-only">{{ $t('admin.users.list.caption') }}</caption>
        <thead role="rowgroup">
          <tr role="row">
            <th scope="col" role="columnheader">{{ $t('admin.users.list.columns.member') }}</th>
            <th scope="col" role="columnheader">{{ $t('admin.users.email') }}</th>
            <th scope="col" role="columnheader">{{ $t('admin.users.status') }}</th>
            <th scope="col" role="columnheader">{{ $t('admin.users.list.state') }}</th>
            <th scope="col" role="columnheader">{{ $t('admin.users.list.columns.joined') }}</th>
            <th scope="col" role="columnheader"><span class="sr-only">{{ $t('admin.users.list.columns.actions') }}</span></th>
          </tr>
        </thead>
        <tbody role="rowgroup">
          <tr v-for="user in usersList" :key="user.id" role="row">
            <td role="cell" :data-label="$t('admin.users.list.columns.member')">
              <span class="user-cell">
                <NuxtLinkLocale :to="`/admin/users/${user.id}`" class="user-cell__name">{{ user.name || $t('admin.users.fallback_name') }}</NuxtLinkLocale>
                <span v-if="user.isAdmin" class="status status--info">{{ $t('admin.users.list.roles.admin') }}</span>
              </span>
            </td>
            <td role="cell" :data-label="$t('admin.users.email')" class="cell-muted cell-email">{{ user.email }}</td>
            <td role="cell" :data-label="$t('admin.users.status')">{{ statusLabel(user.status) }}</td>
            <td role="cell" :data-label="$t('admin.users.list.state')">
              <span v-if="user.suspendedAt" class="status status--danger">{{ $t('admin.users.list.states.suspended') }}</span>
              <span v-else-if="!user.emailVerifiedAt" class="status status--warning">{{ $t('admin.users.list.states.unverified') }}</span>
              <span v-else class="status status--success">{{ $t('admin.users.list.states.active') }}</span>
            </td>
            <td role="cell" :data-label="$t('admin.users.list.columns.joined')" class="cell-muted"><time :datetime="user.createdAt">{{ format.shortDate(user.createdAt) }}</time></td>
            <td role="cell" :data-label="$t('admin.users.list.columns.actions')">
              <span class="row-actions">
                <NuxtLinkLocale :to="`/admin/users/${user.id}`" class="btn btn--ghost btn--sm">{{ $t('admin.users.list.open') }}<span class="sr-only"> : {{ user.name }}</span></NuxtLinkLocale>
                <template v-if="!user.isAdmin">
                  <button v-if="user.suspendedAt" type="button" class="btn btn--secondary btn--sm" :disabled="busyId === user.id" @click="setSuspended(user, false)">
                    {{ $t('admin.users.unsuspend') }}<span class="sr-only"> : {{ user.name }}</span>
                  </button>
                  <button v-else type="button" class="btn btn--danger-outline btn--sm" :disabled="busyId === user.id" @click="setSuspended(user, true)">
                    {{ $t('admin.users.suspend') }}<span class="sr-only"> : {{ user.name }}</span>
                  </button>
                </template>
              </span>
            </td>
          </tr>
          <tr v-if="!pending && !usersList.length" role="row">
            <td role="cell" colspan="6" class="empty-row">{{ hasFilters ? $t('admin.users.list.empty_filtered') : $t('admin.users.list.empty') }}</td>
          </tr>
        </tbody>
      </table>
    </div>

    <UiPagination v-model:page="page" :total="meta?.totalPages ?? 1" :label="$t('admin.users.list.pagination')" />
  </div>
</template>

<script setup lang="ts">
/** Membres : recherche, filtres (situation, état du compte, rôle), tri et pagination côté serveur. */
definePageMeta({ layout: 'admin' })

interface UserRow { id: string, name: string, email: string, status: string, isAdmin: boolean, suspendedAt: string | null, emailVerifiedAt: string | null, createdAt: string }

const STATUSES = ['predeparture', 'newcomer', 'installed', 'mentor'] as const
const STATES = ['active', 'suspended', 'unverified'] as const
const SORTS = ['newest', 'oldest', 'name'] as const

const { t } = useI18n()
const { statusLabel } = useLabels()
const format = useLocaleFormat()
const confirm = useConfirm()
const toast = useToast()

const filters = reactive({ search: '', status: '', state: '', role: '', sort: 'newest' })
const page = ref(1)
// Recherche envoyée 300 ms après la dernière frappe.
const debouncedSearch = ref('')
let searchTimer: ReturnType<typeof setTimeout> | undefined
watch(() => filters.search, (value) => {
  clearTimeout(searchTimer)
  searchTimer = setTimeout(() => {
    debouncedSearch.value = value
  }, 300)
})
onBeforeUnmount(() => clearTimeout(searchTimer))
const hasFilters = computed(() => Boolean(filters.search || filters.status || filters.state || filters.role))

const query = computed(() => ({
  page: page.value,
  perPage: 20,
  sort: filters.sort,
  ...(debouncedSearch.value.trim() ? { search: debouncedSearch.value.trim() } : {}),
  ...(filters.status ? { status: filters.status } : {}),
  ...(filters.state ? { state: filters.state } : {}),
  ...(filters.role ? { role: filters.role } : {}),
}))
// Tout changement de filtre ramène à la première page.
watch(() => [debouncedSearch.value, filters.status, filters.state, filters.role, filters.sort], () => {
  page.value = 1
})

const { data: response, pending, error, refresh } = await useFetch<{ data: UserRow[], meta: { total: number, totalPages: number } }>('/api/admin/users', { query })
const usersList = computed(() => response.value?.data ?? [])
const meta = computed(() => response.value?.meta)

function resetFilters() {
  Object.assign(filters, { search: '', status: '', state: '', role: '' })
}

const busyId = ref<string | null>(null)
async function setSuspended(user: UserRow, suspend: boolean) {
  const kind = suspend ? 'suspend' : 'unsuspend'
  const confirmed = await confirm({
    title: t(`admin.users.dialog.${kind}.title`),
    message: t(`admin.users.${kind}_confirm`),
    confirmLabel: t(`admin.users.dialog.${kind}.confirm`),
    tone: suspend ? 'danger' : 'primary',
  })
  if (!confirmed) return
  busyId.value = user.id
  try {
    await $fetch(`/api/admin/users/${user.id}`, { method: 'PATCH', body: { action: kind } })
    toast.success(t(suspend ? 'admin.users.suspended' : 'admin.users.unsuspended'))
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

<style scoped>
.cell-email { overflow-wrap: anywhere; }
.user-cell { display: inline-flex; align-items: center; flex-wrap: wrap; gap: var(--space-2); }
.user-cell__name { font-weight: 600; color: var(--color-heading); text-decoration: underline; text-decoration-color: var(--color-border-strong); text-underline-offset: 3px; }
.user-cell__name:hover { color: var(--color-link); text-decoration-color: currentColor; }
</style>
