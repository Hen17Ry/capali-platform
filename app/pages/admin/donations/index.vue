<template>
  <div>
    <div class="admin-page-header">
      <h1 class="admin-page-title">{{ $t('admin.donations.title') }}</h1>
      <p class="admin-page-desc">{{ $t('admin.donations.intro') }}</p>
    </div>

    <p v-if="error" class="form-error" role="alert">{{ $t('admin.common.load_failed') }} <button type="button" class="link" @click="refresh()">{{ $t('common.actions.retry') }}</button></p>

    <!-- Totaux : dons confirmés seulement (un paiement en attente ou échoué n'est jamais compté). -->
    <dl class="totals">
      <div class="totals__item">
        <dt>{{ $t('admin.donations.total_amount') }}</dt>
        <dd>{{ format.money(stats.totalAmount, 'EUR') }}</dd>
      </div>
      <div class="totals__item">
        <dt>{{ $t('admin.donations.total_completed') }}</dt>
        <dd>{{ format.number(stats.totalCompletedDonations) }}</dd>
      </div>
      <div class="totals__item">
        <dt>{{ $t('admin.donations.total_donors') }}</dt>
        <dd>{{ format.number(stats.totalDonors) }}</dd>
      </div>
    </dl>

    <form class="admin-filters" :aria-label="$t('admin.donations.filters')" @submit.prevent>
      <div class="field admin-filters__field">
        <label for="donations-status">{{ $t('admin.donations.columns.status') }}</label>
        <select id="donations-status" v-model="status" class="form-select">
          <option value="">{{ $t('admin.users.list.all') }}</option>
          <option v-for="code in STATUSES" :key="code" :value="code">{{ $t(`admin.donations.status.${code}`) }}</option>
        </select>
      </div>
    </form>

    <div class="admin-table-wrap">
      <table class="admin-table" role="table" :aria-busy="pending ? 'true' : 'false'">
        <caption class="sr-only">{{ $t('admin.donations.caption') }}</caption>
        <thead role="rowgroup">
          <tr role="row">
            <th scope="col" role="columnheader">{{ $t('admin.donations.columns.date') }}</th>
            <th scope="col" role="columnheader">{{ $t('admin.donations.columns.donor') }}</th>
            <th scope="col" role="columnheader">{{ $t('admin.donations.columns.amount') }}</th>
            <th scope="col" role="columnheader">{{ $t('admin.donations.columns.method') }}</th>
            <th scope="col" role="columnheader">{{ $t('admin.donations.columns.status') }}</th>
          </tr>
        </thead>
        <tbody role="rowgroup">
          <tr v-for="donation in pageRows" :key="donation.id" role="row">
            <td role="cell" :data-label="$t('admin.donations.columns.date')" class="cell-muted"><time :datetime="donation.createdAt">{{ format.dateTime(donation.createdAt) }}</time></td>
            <td role="cell" :data-label="$t('admin.donations.columns.donor')">
              <span class="cell-strong">{{ donation.firstName }} {{ donation.lastName }}</span>
              <span class="donor-email">{{ donation.email }}</span>
            </td>
            <td role="cell" :data-label="$t('admin.donations.columns.amount')" class="cell-strong">{{ format.money(donation.amount, 'EUR') }}</td>
            <td role="cell" :data-label="$t('admin.donations.columns.method')">{{ METHOD_NAMES[donation.method] ?? donation.method }}</td>
            <td role="cell" :data-label="$t('admin.donations.columns.status')"><span class="status" :class="`status--${STATUS_TONE[donation.status] ?? 'neutral'}`">{{ $t(`admin.donations.status.${donation.status}`) }}</span></td>
          </tr>
          <tr v-if="!pending && !filtered.length" role="row"><td role="cell" colspan="5" class="empty-row">{{ status ? $t('admin.donations.empty_filtered') : $t('admin.donations.empty') }}</td></tr>
        </tbody>
      </table>
    </div>

    <UiPagination v-model:page="page" :total="totalPages" :label="$t('admin.donations.pagination')" />
  </div>
</template>

<script setup lang="ts">
/** Dons : totaux des dons confirmés, liste filtrable par statut (1 000 derniers dons, 25 par page). */
definePageMeta({ layout: 'admin' })

interface Donation { id: string, firstName: string, lastName: string, email: string, amount: number, method: string, status: string, createdAt: string }
interface Stats { totalAmount: number, totalDonors: number, totalCompletedDonations: number }

const STATUSES = ['completed', 'pending', 'failed', 'refunded'] as const
const STATUS_TONE: Record<string, string> = { completed: 'success', pending: 'warning', failed: 'danger', refunded: 'info' }
const METHOD_NAMES: Record<string, string> = { stripe: 'Stripe', kkiapay: 'Kkiapay' }
const PER_PAGE = 25

const format = useLocaleFormat()
const { data: response, pending, error, refresh } = await useFetch<{ data: Donation[], stats: Stats }>('/api/admin/donations')
const stats = computed(() => response.value?.stats ?? { totalAmount: 0, totalDonors: 0, totalCompletedDonations: 0 })

const status = ref('')
const page = ref(1)
watch(status, () => {
  page.value = 1
})
const filtered = computed(() => (response.value?.data ?? []).filter(donation => !status.value || donation.status === status.value))
const totalPages = computed(() => Math.max(1, Math.ceil(filtered.value.length / PER_PAGE)))
const pageRows = computed(() => filtered.value.slice((page.value - 1) * PER_PAGE, page.value * PER_PAGE))
</script>

<style scoped>
.totals { display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: var(--space-4); margin-bottom: var(--space-6); }
.totals__item { padding: var(--space-4) var(--space-5); background: var(--color-surface); border: 1px solid var(--color-border); border-radius: var(--radius-lg); }
.totals__item dt { font-size: var(--text-sm); color: var(--color-text-muted); }
.totals__item dd { margin: var(--space-1) 0 0; font-size: var(--text-2xl); font-weight: 700; color: var(--color-heading); font-variant-numeric: tabular-nums; }
.donor-email { display: block; font-size: var(--text-xs); color: var(--color-text-muted); overflow-wrap: anywhere; }
</style>
