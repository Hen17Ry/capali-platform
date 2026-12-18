<template>
  <div class="emails-page">
    <h1 class="page-title">Envois d'emails</h1>
    <p class="page-intro">
      Rappels d'événement, billets, reçus de dons, expirations de mentorat et alertes passent par une file d'envoi :
      un email n'est compté comme envoyé qu'après l'accusé de réception de Resend. En cas d'erreur temporaire, il est
      renvoyé automatiquement (jusqu'à {{ MAX_ATTEMPTS }} essais). Les adresses sont masquées.
    </p>

    <div class="toolbar">
      <button type="button" class="btn btn--ghost" :disabled="running" @click="processNow">
        {{ running ? 'Envoi…' : 'Traiter la file maintenant' }}
      </button>
      <button type="button" class="btn btn--ghost" :disabled="pending" @click="() => refresh()">Actualiser</button>
    </div>

    <p v-if="notice" class="notice" role="status">{{ notice }}</p>

    <div class="stats-row">
      <span>{{ overview?.counts.pending ?? 0 }} en attente</span>
      <span>{{ overview?.counts.sending ?? 0 }} en cours</span>
      <span>{{ overview?.counts.sent ?? 0 }} envoyés (30 derniers jours)</span>
      <span :class="{ 'stats-row__alert': (overview?.counts.failed ?? 0) > 0 }">{{ overview?.counts.failed ?? 0 }} en échec</span>
      <span v-if="(overview?.oldestPendingMinutes ?? 0) > 10" class="stats-row__alert">
        Retard de la file : {{ overview?.oldestPendingMinutes }} min
      </span>
    </div>

    <div class="table-container">
      <table class="data-table">
        <thead>
          <tr>
            <th>Email</th>
            <th>Destinataire</th>
            <th>État</th>
            <th>Essais</th>
            <th>Dernière erreur</th>
            <th><span class="sr-only">Actions</span></th>
          </tr>
        </thead>
        <tbody>
          <tr v-if="!overview?.problems.length">
            <td colspan="6" class="empty-state">Aucun échec ni nouvel essai en cours.</td>
          </tr>
          <tr v-for="row in overview?.problems ?? []" :key="row.id">
            <td>{{ TEMPLATE_LABELS[row.template] ?? row.template }}<div class="muted nowrap">{{ formatDate(row.createdAt) }}</div></td>
            <td class="mono">{{ row.recipient }}</td>
            <td>
              <span class="status-badge" :class="`status-badge--${row.status}`">{{ STATUS_LABELS[row.status] ?? row.status }}</span>
              <div v-if="row.status === 'pending'" class="muted nowrap">prochain essai {{ formatDate(row.nextAttemptAt) }}</div>
            </td>
            <td>{{ row.attempts }}</td>
            <td class="mono">{{ row.lastError || '—' }}</td>
            <td>
              <button v-if="row.status === 'failed'" type="button" class="btn btn--small" :disabled="retrying === row.id" @click="retry(row.id)">
                Renvoyer
              </button>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  </div>
</template>

<script setup lang="ts">
definePageMeta({ layout: 'admin', title: 'Emails' })

interface OutboxProblem {
  id: string
  template: string
  recipient: string
  status: string
  attempts: number
  lastError: string | null
  nextAttemptAt: string
  createdAt: string
}
interface Overview {
  counts: Record<'pending' | 'sending' | 'sent' | 'failed', number>
  oldestPendingMinutes: number
  problems: OutboxProblem[]
}

const MAX_ATTEMPTS = 8
const TEMPLATE_LABELS: Record<string, string> = {
  eventReminder: 'Rappel d\'événement',
  eventRegistrationConfirmation: 'Billet d\'événement',
  donationConfirmation: 'Reçu de don',
  mentorshipExpired: 'Demande de mentorat expirée',
  adminAlert: 'Alerte à l\'équipe',
}
const STATUS_LABELS: Record<string, string> = { pending: 'Nouvel essai prévu', sending: 'En cours', sent: 'Envoyé', failed: 'Échec' }

const { data: overview, pending, refresh } = await useFetch<Overview>('/api/admin/emails')
const running = ref(false)
const retrying = ref('')
const notice = ref('')

const formatDate = (value: string) => new Date(value).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' })

async function processNow() {
  running.value = true
  try {
    const report = await $fetch<{ remindersQueued: number, sent: number, retried: number, failed: number }>('/api/admin/emails/process', { method: 'POST' })
    notice.value = `${report.sent} envoyé(s), ${report.retried} à renvoyer plus tard, ${report.failed} en échec ; ${report.remindersQueued} rappel(s) mis en file.`
    await refresh()
  }
  catch (error: any) {
    notice.value = error?.data?.message ?? 'Traitement impossible pour le moment.'
  }
  finally {
    running.value = false
  }
}

async function retry(id: string) {
  retrying.value = id
  try {
    await $fetch(`/api/admin/emails/${id}/retry`, { method: 'POST' })
    notice.value = 'Email remis dans la file.'
    await refresh()
  }
  catch (error: any) {
    notice.value = error?.data?.message ?? 'Impossible de renvoyer cet email.'
  }
  finally {
    retrying.value = ''
  }
}
</script>

<style scoped>
.page-title { font-size: var(--text-2xl); font-weight: 700; color: var(--neutral-900); margin-bottom: var(--space-2); }
.page-intro { color: var(--neutral-600); margin-bottom: var(--space-6); max-width: 70ch; }
.toolbar { display: flex; flex-wrap: wrap; gap: var(--space-4); margin-bottom: var(--space-4); }
.notice { padding: var(--space-3) var(--space-4); background: var(--neutral-50); border: 1px solid var(--neutral-200); border-radius: var(--radius-md); margin-bottom: var(--space-4); }
.stats-row { display: flex; flex-wrap: wrap; gap: var(--space-6); margin-bottom: var(--space-4); font-size: var(--text-sm); color: var(--neutral-600); }
.stats-row__alert { color: var(--red-800); font-weight: 600; }
.table-container { overflow-x: auto; background: var(--neutral-0); border: 1px solid var(--neutral-200); border-radius: var(--radius-xl); }
.data-table { width: 100%; border-collapse: collapse; text-align: left; font-size: var(--text-sm); }
.data-table th { padding: var(--space-3) var(--space-4); background: var(--neutral-50); color: var(--neutral-700); font-weight: 600; font-size: var(--text-xs); text-transform: uppercase; border-bottom: 1px solid var(--neutral-200); }
.data-table td { padding: var(--space-3) var(--space-4); border-bottom: 1px solid var(--neutral-100); color: var(--neutral-700); vertical-align: top; }
.empty-state { text-align: center; color: var(--neutral-500); padding: var(--space-8) !important; }
.mono { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: var(--text-xs); word-break: break-all; }
.muted { color: var(--neutral-500); font-size: var(--text-xs); }
.nowrap { white-space: nowrap; }
.sr-only { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
.btn { padding: 8px 14px; border-radius: var(--radius-md); border: 1px solid var(--green-600); background: var(--green-600); color: #fff; font-weight: 600; cursor: pointer; }
.btn:disabled { opacity: 0.6; cursor: not-allowed; }
.btn--ghost { background: var(--neutral-0); color: var(--neutral-800); border-color: var(--neutral-300); }
.btn--small { padding: 4px 10px; font-size: var(--text-xs); }
.status-badge { display: inline-flex; padding: 2px 10px; border-radius: var(--radius-full); font-size: var(--text-xs); font-weight: 600; background: var(--neutral-100); color: var(--neutral-700); }
.status-badge--pending, .status-badge--sending { background: #fef08a; color: #854d0e; }
.status-badge--failed { background: var(--red-100); color: var(--red-800); }
</style>
