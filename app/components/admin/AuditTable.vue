<template>
  <div class="audit">
    <form v-if="!compact" class="audit__filters" @submit.prevent>
      <label class="audit__filter">
        <span>{{ $t('admin.audit.filter_action') }}</span>
        <select v-model="action" class="form-select">
          <option value="">{{ $t('admin.audit.all_actions') }}</option>
          <option v-for="group in GROUPS" :key="group" :value="`${group}.`">{{ $t(`admin.audit.groups.${group}`) }}</option>
        </select>
      </label>
      <label class="audit__filter">
        <span>{{ $t('admin.audit.period') }}</span>
        <select v-model.number="days" class="form-select">
          <option :value="0">{{ $t('admin.audit.period_all') }}</option>
          <option v-for="n in [7, 30, 90]" :key="n" :value="n">{{ $t('admin.audit.period_days', { n }) }}</option>
        </select>
      </label>
    </form>

    <UiSkeletonList v-if="pending && !rows.length" variant="text" :count="3" :label="$t('common.states.loading')" />
    <p v-else-if="!rows.length" class="audit__empty">{{ $t('admin.audit.empty') }}</p>
    <div v-else class="audit__scroll" tabindex="0" role="region" :aria-label="$t('admin.nav.audit')">
      <table class="audit__table">
        <thead>
          <tr>
            <th scope="col">{{ $t('admin.audit.when') }}</th>
            <th scope="col">{{ $t('admin.audit.who') }}</th>
            <th scope="col">{{ $t('admin.audit.what') }}</th>
            <th v-if="!compact" scope="col">{{ $t('admin.audit.target') }}</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="row in rows" :key="row.id">
            <td><time :datetime="row.createdAt">{{ format.dateTime(row.createdAt) }}</time></td>
            <td>{{ row.actorName ?? (row.actorId ? $t('admin.audit.deleted_actor') : $t('admin.audit.system')) }}</td>
            <td>{{ actionLabel(row.action) }}</td>
            <td v-if="!compact">
              <NuxtLinkLocale v-if="row.targetType === 'user' && row.targetId" :to="`/admin/users/${row.targetId}`">{{ row.targetType }}</NuxtLinkLocale>
              <NuxtLinkLocale v-else-if="row.targetType === 'forum_thread' && row.targetId" :to="`/forum/${row.targetId}`">{{ row.targetType }}</NuxtLinkLocale>
              <span v-else>{{ row.targetType ?? '—' }}</span>
            </td>
          </tr>
        </tbody>
      </table>
    </div>

    <nav v-if="totalPages > 1" class="audit__pager" :aria-label="$t('common.pagination.label')">
      <button type="button" class="btn btn--outline btn--sm" :disabled="page <= 1" @click="page--">{{ $t('common.actions.previous') }}</button>
      <span>{{ $t('common.pagination.page_of', { page, total: totalPages }) }}</span>
      <button type="button" class="btn btn--outline btn--sm" :disabled="page >= totalPages" @click="page++">{{ $t('common.actions.next') }}</button>
    </nav>
  </div>
</template>

<script setup lang="ts">
/** Journal d'audit paginé et filtrable ; en mode compact, l'historique d'un seul élément (fiche membre). */
const props = defineProps<{ targetId?: string, compact?: boolean }>()

interface AuditRow { id: string, action: string, targetType: string | null, targetId: string | null, actorId: string | null, actorName: string | null, createdAt: string }

const GROUPS = ['admin', 'moderation', 'forum', 'account'] as const
const { tm, rt } = useI18n()
const format = useLocaleFormat()
const action = ref('')
const days = ref(0)
const page = ref(1)
watch([action, days], () => { page.value = 1 })

const { data, pending } = await useFetch<{ data: AuditRow[], meta: { totalPages: number } }>('/api/admin/audit', {
  key: `audit-${props.targetId ?? 'all'}`,
  query: computed(() => ({
    page: page.value,
    limit: props.compact ? 10 : 50,
    ...(props.targetId ? { targetId: props.targetId } : {}),
    ...(action.value ? { action: action.value } : {}),
    ...(days.value ? { days: days.value } : {}),
  })),
})
const rows = computed(() => data.value?.data ?? [])
const totalPages = computed(() => data.value?.meta.totalPages ?? 1)

/**
 * Les codes d'action contiennent un point (« admin.user_deleted ») : t() les lirait comme un chemin imbriqué et
 * ne les trouverait jamais. On lit donc la table des libellés telle quelle, avec le code brut en dernier recours.
 */
const actionLabels = computed(() => tm('admin.audit.actions') as Record<string, Parameters<typeof rt>[0]>)
function actionLabel(value: string) {
  const message = actionLabels.value?.[value]
  return message ? rt(message) : value
}
</script>

<style scoped>
.audit__filters { display: flex; gap: var(--space-4); flex-wrap: wrap; margin-bottom: var(--space-4); }
.audit__filter { display: flex; flex-direction: column; gap: var(--space-1); font-size: var(--text-sm); color: var(--neutral-600); }
.audit__empty { font-size: var(--text-sm); color: var(--neutral-500); }
.audit__scroll { overflow-x: auto; }
.audit__table { width: 100%; border-collapse: collapse; font-size: var(--text-sm); }
.audit__table th { text-align: left; font-weight: 600; color: var(--neutral-600); padding: var(--space-2) var(--space-3); border-bottom: 1px solid var(--neutral-200); white-space: nowrap; }
.audit__table td { padding: var(--space-2) var(--space-3); border-bottom: 1px solid var(--neutral-100); color: var(--neutral-800); vertical-align: top; }
.audit__table a { color: var(--green-700); text-decoration: underline; }
.audit__pager { display: flex; justify-content: center; align-items: center; gap: var(--space-4); margin-top: var(--space-4); font-size: var(--text-sm); }
</style>
