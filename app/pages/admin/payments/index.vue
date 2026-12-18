<template>
  <div class="payments-page">
    <h1 class="page-title">Suivi des paiements</h1>
    <p class="page-intro">
      Chaque paiement est vérifié auprès de Stripe ou de Kkiapay, automatiquement toutes les deux minutes tant
      qu'il est en attente. Le bouton « Vérifier » interroge le prestataire : il ne permet pas de déclarer un paiement réussi.
    </p>

    <div class="toolbar">
      <label class="toolbar__field">
        <span>Statut</span>
        <select v-model="filters.status">
          <option value="">Tous</option>
          <option v-for="(label, value) in STATUS_LABELS" :key="value" :value="value">{{ label }}</option>
        </select>
      </label>
      <label class="toolbar__field">
        <span>Prestataire</span>
        <select v-model="filters.provider">
          <option value="">Tous</option>
          <option value="stripe">Stripe (carte)</option>
          <option value="kkiapay">Kkiapay (Mobile Money)</option>
        </select>
      </label>
      <label class="toolbar__field toolbar__field--grow">
        <span>Référence</span>
        <input v-model.trim="searchInput" type="search" placeholder="PAY-…, identifiant de transaction" @keyup.enter="applySearch">
      </label>
      <button type="button" class="btn btn--ghost" :disabled="reconciling" @click="reconcileNow">
        {{ reconciling ? 'Rapprochement…' : 'Lancer le rapprochement' }}
      </button>
    </div>

    <p v-if="notice" class="notice" role="status">{{ notice }}</p>

    <div class="stats-row">
      <span>{{ stats.total }} paiement(s)</span>
      <span>{{ stats.pending }} en attente</span>
      <span :class="{ 'stats-row__alert': stats.needsReview > 0 }">{{ stats.needsReview }} à examiner</span>
    </div>

    <div v-if="pending" class="loading-state">Chargement…</div>
    <div v-else class="table-container">
      <table class="data-table">
        <thead>
          <tr>
            <th>Référence</th>
            <th>Objet</th>
            <th>Montant</th>
            <th>Statut</th>
            <th>Créé le</th>
            <th>Dernière vérif.</th>
            <th>Confirmé le</th>
            <th><span class="sr-only">Actions</span></th>
          </tr>
        </thead>
        <tbody>
          <tr v-if="attempts.length === 0">
            <td colspan="8" class="empty-state">Aucun paiement.</td>
          </tr>
          <template v-for="attempt in attempts" :key="attempt.id">
            <tr>
              <td data-label="Référence">
                <div class="mono">{{ attempt.reference }}</div>
                <div class="muted mono">{{ attempt.provider }} · {{ attempt.providerReference || 'aucune transaction' }}</div>
              </td>
              <td data-label="Objet">{{ attempt.purpose === 'donation' ? 'Don' : 'Billet' }}</td>
              <td data-label="Montant" class="nowrap">
                {{ formatAmount(attempt.amount, attempt.currency) }}
                <div v-if="attempt.amountRefunded" class="muted">remboursé : {{ formatAmount(attempt.amountRefunded, attempt.currency) }}</div>
              </td>
              <td data-label="Statut">
                <span class="status-badge" :class="`status-badge--${attempt.status}`">{{ STATUS_LABELS[attempt.status] || attempt.status }}</span>
                <div v-if="attempt.failureReason" class="muted">{{ attempt.failureReason }}</div>
              </td>
              <td data-label="Créé le" class="nowrap">{{ formatDate(attempt.createdAt) }}</td>
              <td data-label="Dernière vérif." class="nowrap">
                {{ attempt.lastCheckedAt ? formatDate(attempt.lastCheckedAt) : '—' }}
                <div v-if="attempt.checkCount" class="muted">{{ attempt.checkCount }} vérif.</div>
              </td>
              <td data-label="Confirmé le" class="nowrap">{{ attempt.confirmedAt ? formatDate(attempt.confirmedAt) : '—' }}</td>
              <td class="actions">
                <button type="button" class="btn btn--small" :disabled="busy === attempt.id" @click="verify(attempt.id)">
                  {{ busy === attempt.id ? '…' : 'Vérifier' }}
                </button>
                <button type="button" class="btn btn--small btn--ghost" :aria-expanded="openId === attempt.id" @click="toggleHistory(attempt.id)">
                  {{ openId === attempt.id ? 'Masquer' : 'Historique' }}
                </button>
              </td>
            </tr>
            <tr v-if="openId === attempt.id" class="history-row">
              <td colspan="8">
                <p v-if="!history" class="muted">Chargement…</p>
                <ol v-else class="history">
                  <li v-for="entry in history" :key="entry.id">
                    <span class="nowrap">{{ formatDate(entry.createdAt) }}</span>
                    <strong>{{ entry.type }}</strong>
                    <span class="muted">({{ entry.source }})</span>
                    <span v-if="entry.providerReference" class="mono muted">{{ entry.providerReference }}</span>
                    <code v-if="entry.detail">{{ JSON.stringify(entry.detail) }}</code>
                  </li>
                </ol>
              </td>
            </tr>
          </template>
        </tbody>
      </table>
    </div>

    <div v-if="totalPages > 1" class="pagination">
      <button type="button" class="btn btn--small btn--ghost" :disabled="page <= 1" @click="page--">Précédent</button>
      <span>Page {{ page }} / {{ totalPages }}</span>
      <button type="button" class="btn btn--small btn--ghost" :disabled="page >= totalPages" @click="page++">Suivant</button>
    </div>

    <section v-if="unmatched.length" class="unmatched">
      <h2>Transactions sans paiement correspondant</h2>
      <p class="muted">
        Reçues du prestataire sans pouvoir être rattachées à un don ou à une inscription. Retentées automatiquement
        pendant deux heures ; au-delà, vérifier dans le tableau de bord du prestataire (docs/qa/PAYMENT_RECONCILIATION.md).
      </p>
      <ul>
        <li v-for="entry in unmatched" :key="entry.id">
          <span class="nowrap">{{ formatDate(entry.createdAt) }}</span>
          <strong>{{ entry.type }}</strong> <span class="mono">{{ entry.providerReference }}</span>
          <span class="muted">({{ entry.source }})</span>
        </li>
      </ul>
    </section>
  </div>
</template>

<script setup lang="ts">
definePageMeta({ layout: 'admin', title: 'Paiements' })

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

const STATUS_LABELS: Record<string, string> = {
  pending: 'En attente',
  succeeded: 'Réussi',
  failed: 'Échoué',
  expired: 'Expiré',
  refunded: 'Remboursé',
  partially_refunded: 'Remboursé en partie',
  needs_review: 'À examiner',
}
const VERIFY_LABELS: Record<string, string> = {
  succeeded: 'Paiement confirmé par le prestataire.',
  already_settled: 'Paiement déjà réglé, aucun changement.',
  failed: 'Le prestataire indique un échec.',
  expired: 'Session expirée sans paiement.',
  pending: 'Toujours en attente chez le prestataire : nouvelle vérification programmée.',
  refunded: 'Remboursement constaté chez le prestataire.',
  needs_review: 'Anomalie : examen manuel nécessaire (voir l\'historique).',
  no_transaction: 'Aucune transaction connue pour ce paiement : rien à vérifier chez le prestataire.',
  unchanged: 'Aucun changement.',
  rejected: 'La transaction connue ne correspond pas à ce paiement (voir l\'historique).',
}

const filters = reactive({ status: '', provider: '', search: '' })
const searchInput = ref('')
const page = ref(1)
const busy = ref<string | null>(null)
const reconciling = ref(false)
const notice = ref('')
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

const { data: response, pending, refresh } = await useFetch<PaymentsResponse>('/api/admin/payments', { query })
const attempts = computed(() => response.value?.data ?? [])
const stats = computed(() => response.value?.stats ?? { total: 0, pending: 0, needsReview: 0 })
const unmatched = computed(() => response.value?.unmatched ?? [])
const totalPages = computed(() => Math.max(1, Math.ceil(stats.value.total / (response.value?.pageSize ?? 50))))

function applySearch() {
  filters.search = searchInput.value
}

function errorMessage(error: unknown): string {
  const data = (error as { data?: { message?: string } })?.data
  return data?.message || 'La requête a échoué.'
}

async function loadHistory(id: string) {
  history.value = null
  const detail = await $fetch<{ history: HistoryEntry[] }>(`/api/admin/payments/${id}`)
  history.value = detail.history
}

async function verify(id: string) {
  busy.value = id
  notice.value = ''
  try {
    const { result } = await $fetch<{ result: string }>(`/api/admin/payments/${id}/verify`, { method: 'POST' })
    notice.value = VERIFY_LABELS[result] ?? result
    await refresh()
    if (openId.value === id) await loadHistory(id)
  }
  catch (error) {
    notice.value = errorMessage(error)
  }
  finally {
    busy.value = null
  }
}

async function reconcileNow() {
  reconciling.value = true
  notice.value = ''
  try {
    const report = await $fetch<{ checked: number, succeeded: number, failed: number, expired: number }>('/api/admin/payments/reconcile', { method: 'POST' })
    notice.value = `Rapprochement terminé : ${report.checked} vérifié(s), ${report.succeeded} confirmé(s), ${report.failed} échoué(s), ${report.expired} expiré(s).`
    await refresh()
  }
  catch (error) {
    notice.value = errorMessage(error)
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
  await loadHistory(id).catch((error) => {
    notice.value = errorMessage(error)
  })
}

function formatAmount(amount: number, currency: string) {
  // Montants stockés en centimes pour l'euro, en francs pour le franc CFA (sans subdivision).
  const value = currency === 'EUR' ? amount / 100 : amount
  return new Intl.NumberFormat('fr-FR', { style: 'currency', currency }).format(value)
}

function formatDate(value: string) {
  return new Date(value).toLocaleString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })
}
</script>

<style scoped>
.page-title { font-size: var(--text-2xl); font-weight: 700; color: var(--neutral-900); margin-bottom: var(--space-2); }
.page-intro { color: var(--neutral-600); margin-bottom: var(--space-6); max-width: 70ch; }
.toolbar { display: flex; flex-wrap: wrap; gap: var(--space-4); align-items: flex-end; margin-bottom: var(--space-4); }
.toolbar__field { display: flex; flex-direction: column; gap: 4px; font-size: var(--text-sm); color: var(--neutral-700); }
.toolbar__field--grow { flex: 1; min-width: 220px; }
.toolbar select, .toolbar input { padding: 8px 10px; border: 1px solid var(--color-border-input); border-radius: var(--radius-md); background: var(--neutral-0); }
.notice { padding: var(--space-3) var(--space-4); background: var(--neutral-50); border: 1px solid var(--neutral-200); border-radius: var(--radius-md); margin-bottom: var(--space-4); }
.stats-row { display: flex; gap: var(--space-6); margin-bottom: var(--space-4); font-size: var(--text-sm); color: var(--neutral-600); }
.stats-row__alert { color: var(--red-800); font-weight: 600; }
.loading-state { text-align: center; padding: var(--space-10) 0; color: var(--neutral-500); }
.table-container { overflow-x: auto; background: var(--neutral-0); border: 1px solid var(--neutral-200); border-radius: var(--radius-xl); }
.data-table { width: 100%; border-collapse: collapse; text-align: left; font-size: var(--text-sm); }
.data-table th { padding: var(--space-3) var(--space-4); background: var(--neutral-50); color: var(--neutral-700); font-weight: 600; font-size: var(--text-xs); text-transform: uppercase; border-bottom: 1px solid var(--neutral-200); }
.data-table td { padding: var(--space-3) var(--space-4); border-bottom: 1px solid var(--neutral-100); color: var(--neutral-700); vertical-align: top; }
.empty-state { text-align: center; color: var(--neutral-500); padding: var(--space-8) !important; }
.mono { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: var(--text-xs); word-break: break-all; }
.muted { color: var(--neutral-500); font-size: var(--text-xs); }
.nowrap { white-space: nowrap; }
.actions { display: flex; gap: var(--space-2); }
.sr-only { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
.btn { padding: 8px 14px; border-radius: var(--radius-md); border: 1px solid var(--green-600); background: var(--green-600); color: #fff; font-weight: 600; cursor: pointer; }
.btn:disabled { opacity: 0.6; cursor: not-allowed; }
.btn--ghost { background: var(--neutral-0); color: var(--neutral-800); border-color: var(--neutral-300); }
.btn--small { padding: 4px 10px; font-size: var(--text-xs); }
.history-row td { background: var(--neutral-50); }
.history { display: flex; flex-direction: column; gap: 6px; padding-left: var(--space-4); }
.history li { display: flex; flex-wrap: wrap; gap: 8px; align-items: baseline; }
.history code { font-size: var(--text-xs); color: var(--neutral-600); word-break: break-all; }
.pagination { display: flex; gap: var(--space-4); align-items: center; justify-content: center; margin-top: var(--space-4); }
.unmatched { margin-top: var(--space-8); padding: var(--space-6); border: 1px solid var(--red-100); border-radius: var(--radius-xl); background: var(--neutral-0); }
.unmatched h2 { font-size: var(--text-lg); font-weight: 700; margin-bottom: var(--space-2); }
.unmatched ul { margin-top: var(--space-3); display: flex; flex-direction: column; gap: 6px; font-size: var(--text-sm); }
.status-badge { display: inline-flex; padding: 2px 10px; border-radius: var(--radius-full); font-size: var(--text-xs); font-weight: 600; background: var(--neutral-100); color: var(--neutral-700); }
.status-badge--succeeded { background: var(--green-100); color: var(--green-800); }
.status-badge--pending { background: #fef08a; color: #854d0e; }
.status-badge--failed, .status-badge--expired { background: var(--red-100); color: var(--red-800); }
.status-badge--needs_review { background: #fed7aa; color: #9a3412; }
.status-badge--refunded, .status-badge--partially_refunded { background: #dbeafe; color: #1e40af; }
</style>
