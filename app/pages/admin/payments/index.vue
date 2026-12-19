<template>
  <div>
    <div class="admin-list-header">
      <div class="admin-page-header">
        <h1 class="admin-page-title">{{ $t('admin.payments.title') }}</h1>
        <p class="admin-page-desc">{{ $t('admin.payments.intro') }}</p>
      </div>
      <button type="button" class="btn btn--secondary btn--sm" :disabled="reconciling" :aria-busy="reconciling ? 'true' : undefined" @click="reconcileNow">{{ $t('admin.payments.reconcile') }}</button>
    </div>

    <form class="admin-filters" role="search" :aria-label="$t('admin.payments.filters')" @submit.prevent="applySearch">
      <div class="field admin-filters__field">
        <label for="payments-status">{{ $t('admin.payments.columns.status') }}</label>
        <select id="payments-status" v-model="filters.status" class="form-select">
          <option value="">{{ $t('admin.users.list.all') }}</option>
          <option v-for="code in STATUSES" :key="code" :value="code">{{ $t(`admin.payments.status.${code}`) }}</option>
        </select>
      </div>
      <div class="field admin-filters__field">
        <label for="payments-provider">{{ $t('admin.payments.provider') }}</label>
        <select id="payments-provider" v-model="filters.provider" class="form-select">
          <option value="">{{ $t('admin.users.list.all') }}</option>
          <option value="stripe">{{ $t('admin.payments.providers.stripe') }}</option>
          <option value="kkiapay">{{ $t('admin.payments.providers.kkiapay') }}</option>
        </select>
      </div>
      <div class="field admin-filters__search">
        <label for="payments-search">{{ $t('admin.payments.columns.reference') }}</label>
        <span class="search-row">
          <input id="payments-search" v-model.trim="searchInput" type="search" class="form-input" :placeholder="$t('admin.payments.search_placeholder')" autocomplete="off">
          <button type="submit" class="btn btn--secondary">{{ $t('admin.payments.search') }}</button>
        </span>
      </div>
    </form>

    <p class="counts" aria-live="polite">
      {{ $t('admin.payments.count', { count: stats.total }, stats.total) }} · {{ $t('admin.payments.pending_count', { count: stats.pending }) }} ·
      <span :class="{ 'counts__alert': stats.needsReview > 0 }">{{ $t('admin.payments.review_count', { count: stats.needsReview }) }}</span>
    </p>

    <p v-if="error" class="form-error" role="alert">{{ $t('admin.common.load_failed') }} <button type="button" class="link" @click="refresh()">{{ $t('common.actions.retry') }}</button></p>

    <div class="admin-table-wrap">
      <table class="admin-table" role="table" :aria-busy="pending ? 'true' : 'false'">
        <caption class="sr-only">{{ $t('admin.payments.caption') }}</caption>
        <thead role="rowgroup">
          <tr role="row">
            <th scope="col" role="columnheader">{{ $t('admin.payments.columns.reference') }}</th>
            <th scope="col" role="columnheader">{{ $t('admin.payments.columns.purpose') }}</th>
            <th scope="col" role="columnheader">{{ $t('admin.payments.columns.amount') }}</th>
            <th scope="col" role="columnheader">{{ $t('admin.payments.columns.status') }}</th>
            <th scope="col" role="columnheader">{{ $t('admin.payments.columns.created') }}</th>
            <th scope="col" role="columnheader">{{ $t('admin.payments.columns.checked') }}</th>
            <th scope="col" role="columnheader">{{ $t('admin.payments.columns.confirmed') }}</th>
            <th scope="col" role="columnheader"><span class="sr-only">{{ $t('admin.common.actions') }}</span></th>
          </tr>
        </thead>
        <tbody role="rowgroup">
          <template v-for="attempt in attempts" :key="attempt.id">
            <tr role="row">
              <td role="cell" :data-label="$t('admin.payments.columns.reference')">
                <span class="mono">{{ attempt.reference }}</span>
                <span class="cell-sub mono">{{ $t(`admin.payments.providers_short.${attempt.provider}`) }} · {{ attempt.providerReference || $t('admin.payments.no_transaction') }}</span>
              </td>
              <td role="cell" :data-label="$t('admin.payments.columns.purpose')">{{ $t(`admin.payments.purpose.${attempt.purpose}`) }}</td>
              <td role="cell" :data-label="$t('admin.payments.columns.amount')" class="nowrap">
                {{ formatAmount(attempt.amount, attempt.currency) }}
                <span v-if="attempt.amountRefunded" class="cell-sub">{{ $t('admin.payments.refunded_amount', { amount: formatAmount(attempt.amountRefunded, attempt.currency) }) }}</span>
              </td>
              <td role="cell" :data-label="$t('admin.payments.columns.status')">
                <span class="status" :class="`status--${STATUS_TONE[attempt.status] ?? 'neutral'}`">{{ $t(`admin.payments.status.${attempt.status}`) }}</span>
                <span v-if="attempt.failureReason" class="cell-sub">{{ attempt.failureReason }}</span>
              </td>
              <td role="cell" :data-label="$t('admin.payments.columns.created')" class="nowrap cell-muted">{{ format.dateTime(attempt.createdAt) }}</td>
              <td role="cell" :data-label="$t('admin.payments.columns.checked')" class="nowrap cell-muted">
                {{ attempt.lastCheckedAt ? format.dateTime(attempt.lastCheckedAt) : '—' }}
                <span v-if="attempt.checkCount" class="cell-sub">{{ $t('admin.payments.checks', { count: attempt.checkCount }, attempt.checkCount) }}</span>
              </td>
              <td role="cell" :data-label="$t('admin.payments.columns.confirmed')" class="nowrap cell-muted">{{ attempt.confirmedAt ? format.dateTime(attempt.confirmedAt) : '—' }}</td>
              <td role="cell" :data-label="$t('admin.common.actions')">
                <span class="row-actions">
                  <button type="button" class="btn btn--secondary btn--sm" :disabled="busy === attempt.id" :aria-busy="busy === attempt.id ? 'true' : undefined" @click="verify(attempt.id)">{{ $t('admin.payments.verify') }}<span class="sr-only"> : {{ attempt.reference }}</span></button>
                  <button type="button" class="btn btn--ghost btn--sm" :aria-expanded="openId === attempt.id ? 'true' : 'false'" :aria-controls="`history-${attempt.id}`" @click="toggleHistory(attempt.id)">{{ $t('admin.payments.history') }}<span class="sr-only"> : {{ attempt.reference }}</span></button>
                </span>
              </td>
            </tr>
            <tr v-if="openId === attempt.id" :id="`history-${attempt.id}`" role="row" class="history-row">
              <td role="cell" colspan="8">
                <p v-if="!history" class="cell-muted">{{ $t('admin.common.loading') }}</p>
                <ol v-else class="history">
                  <li v-for="entry in history" :key="entry.id">
                    <span class="nowrap">{{ format.dateTime(entry.createdAt) }}</span>
                    <strong>{{ entry.type }}</strong>
                    <span class="cell-muted">({{ entry.source }})</span>
                    <span v-if="entry.providerReference" class="mono">{{ entry.providerReference }}</span>
                    <code v-if="entry.detail">{{ JSON.stringify(entry.detail) }}</code>
                  </li>
                </ol>
              </td>
            </tr>
          </template>
          <tr v-if="!pending && !attempts.length" role="row"><td role="cell" colspan="8" class="empty-row">{{ $t('admin.payments.empty') }}</td></tr>
        </tbody>
      </table>
    </div>

    <UiPagination v-model:page="page" :total="totalPages" :label="$t('admin.payments.pagination')" />

    <section v-if="unmatched.length" class="unmatched" aria-labelledby="unmatched-title">
      <h2 id="unmatched-title">{{ $t('admin.payments.unmatched_title') }}</h2>
      <p class="cell-muted">{{ $t('admin.payments.unmatched_intro') }}</p>
      <ul>
        <li v-for="entry in unmatched" :key="entry.id">
          <span class="nowrap">{{ format.dateTime(entry.createdAt) }}</span>
          <strong>{{ entry.type }}</strong> <span class="mono">{{ entry.providerReference }}</span>
          <span class="cell-muted">({{ entry.source }})</span>
        </li>
      </ul>
    </section>
  </div>
</template>

<script setup lang="ts">
/**
 * Suivi des paiements : vérification auprès du prestataire (jamais de déclaration manuelle de réussite),
 * rapprochement, historique des événements reçus, transactions non rattachées.
 */
definePageMeta({ layout: 'admin' })

interface Attempt {
  id: string
  reference: string
  provider: 'stripe' | 'kkiapay'
  purpose: 'donation' | 'event_ticket'
  amount: number
  currency: string
  status: string
  providerReference: string | null
  amountRefunded: number
  failureReason: string | null
  checkCount: number
  createdAt: string
  lastCheckedAt: string | null
  nextCheckAt: string | null
  confirmedAt: string | null
}
interface HistoryEntry { id: string, source: string, type: string, providerReference: string | null, detail: unknown, createdAt: string }
interface UnmatchedEntry { id: string, type: string, source: string, providerReference: string | null, createdAt: string }
interface PaymentsResponse {
  data: Attempt[]
  stats: { total: number, pending: number, needsReview: number }
  unmatched: UnmatchedEntry[]
  page: number
  pageSize: number
}

const STATUSES = ['pending', 'succeeded', 'failed', 'expired', 'refunded', 'partially_refunded', 'needs_review'] as const
const STATUS_TONE: Record<string, string> = { pending: 'warning', succeeded: 'success', failed: 'danger', expired: 'neutral', refunded: 'info', partially_refunded: 'info', needs_review: 'danger' }
const VERIFY_RESULTS = ['succeeded', 'already_settled', 'failed', 'expired', 'pending', 'refunded', 'needs_review', 'no_transaction', 'unchanged', 'rejected']

const { t, locale } = useI18n()
const format = useLocaleFormat()
const toast = useToast()

const filters = reactive({ status: '', provider: '', search: '' })
const searchInput = ref('')
const page = ref(1)
const busy = ref<string | null>(null)
const reconciling = ref(false)
const openId = ref<string | null>(null)
const history = ref<HistoryEntry[] | null>(null)

const query = computed(() => ({
  ...(filters.status ? { status: filters.status } : {}),
  ...(filters.provider ? { provider: filters.provider } : {}),
  ...(filters.search ? { search: filters.search } : {}),
  page: page.value,
}))
watch(() => [filters.status, filters.provider, filters.search], () => {
  page.value = 1
})

const { data: response, pending, error, refresh } = await useFetch<PaymentsResponse>('/api/admin/payments', { query })
const attempts = computed(() => response.value?.data ?? [])
const stats = computed(() => response.value?.stats ?? { total: 0, pending: 0, needsReview: 0 })
const unmatched = computed(() => response.value?.unmatched ?? [])
const totalPages = computed(() => Math.max(1, Math.ceil(stats.value.total / (response.value?.pageSize ?? 50))))

function applySearch() {
  filters.search = searchInput.value
}

async function loadHistory(id: string) {
  history.value = null
  const detail = await $fetch<{ history: HistoryEntry[] }>(`/api/admin/payments/${id}`)
  history.value = detail.history
}

async function verify(id: string) {
  busy.value = id
  try {
    const { result } = await $fetch<{ result: string }>(`/api/admin/payments/${id}/verify`, { method: 'POST' })
    const message = VERIFY_RESULTS.includes(result) ? t(`admin.payments.verify_results.${result}`) : result
    if (['failed', 'needs_review', 'rejected'].includes(result)) toast.error(message)
    else toast.info(message)
    await refresh()
    if (openId.value === id) await loadHistory(id)
  }
  catch (failure) {
    toast.error(apiErrorMessage(failure, t('admin.common.action_failed')))
  }
  finally {
    busy.value = null
  }
}

async function reconcileNow() {
  reconciling.value = true
  try {
    const report = await $fetch<{ checked: number, succeeded: number, failed: number, expired: number }>('/api/admin/payments/reconcile', { method: 'POST' })
    toast.info(t('admin.payments.reconcile_report', report))
    await refresh()
  }
  catch (failure) {
    toast.error(apiErrorMessage(failure, t('admin.common.action_failed')))
  }
  finally {
    reconciling.value = false
  }
}

async function toggleHistory(id: string) {
  if (openId.value === id) {
    openId.value = null
    return
  }
  openId.value = id
  await loadHistory(id).catch((failure) => {
    toast.error(apiErrorMessage(failure, t('admin.common.load_failed')))
  })
}

/** Montants stockés en centimes pour l'euro, en francs pour le franc CFA (sans subdivision). */
function formatAmount(amount: number, currency: string) {
  const value = currency === 'EUR' ? amount / 100 : amount
  return new Intl.NumberFormat(locale.value === 'en' ? 'en-GB' : 'fr-FR', { style: 'currency', currency }).format(value)
}
</script>

<style scoped>
.admin-filters__search { display: grid; gap: var(--space-1); margin: 0; }
.search-row { display: flex; gap: var(--space-2); }
.search-row .form-input { flex: 1; min-width: 0; }
.counts { margin-bottom: var(--space-4); font-size: var(--text-sm); color: var(--color-text-muted); }
.counts__alert { color: var(--color-danger); font-weight: 700; }
.cell-sub { display: block; font-size: var(--text-xs); color: var(--color-text-muted); margin-top: 2px; }
.mono { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: var(--text-xs); overflow-wrap: anywhere; }
.nowrap { white-space: nowrap; }
.history-row td { background: var(--color-surface-muted); }
.history { display: grid; gap: 6px; padding-left: var(--space-4); }
.history li { display: flex; flex-wrap: wrap; gap: 8px; align-items: baseline; }
.history code { font-size: var(--text-xs); color: var(--color-text-muted); overflow-wrap: anywhere; }
.unmatched { margin-top: var(--space-8); padding: var(--space-5); border: 1px solid var(--color-danger-border); border-radius: var(--radius-lg); background: var(--color-surface); }
.unmatched h2 { font-size: var(--text-lg); font-weight: 700; margin-bottom: var(--space-2); }
.unmatched ul { margin-top: var(--space-3); display: grid; gap: 6px; font-size: var(--text-sm); }
</style>
