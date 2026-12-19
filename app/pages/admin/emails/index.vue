<template>
  <div>
    <div class="admin-list-header">
      <div class="admin-page-header">
        <h1 class="admin-page-title">{{ $t('admin.emails.title') }}</h1>
        <p class="admin-page-desc">{{ $t('admin.emails.intro', { max: MAX_ATTEMPTS }) }}</p>
      </div>
      <span class="row-actions">
        <button type="button" class="btn btn--secondary btn--sm" :disabled="pending" @click="() => refresh()">{{ $t('admin.emails.refresh') }}</button>
        <button type="button" class="btn btn--primary btn--sm" :disabled="running" :aria-busy="running ? 'true' : undefined" @click="processNow">{{ $t('admin.emails.process') }}</button>
      </span>
    </div>

    <p v-if="error" class="form-error" role="alert">{{ $t('admin.common.load_failed') }}</p>

    <dl class="queue">
      <div class="queue__item"><dt>{{ $t('admin.emails.counts.pending') }}</dt><dd>{{ overview?.counts.pending ?? 0 }}</dd></div>
      <div class="queue__item"><dt>{{ $t('admin.emails.counts.sending') }}</dt><dd>{{ overview?.counts.sending ?? 0 }}</dd></div>
      <div class="queue__item"><dt>{{ $t('admin.emails.counts.sent') }}</dt><dd>{{ overview?.counts.sent ?? 0 }}</dd></div>
      <div class="queue__item" :class="{ 'queue__item--alert': (overview?.counts.failed ?? 0) > 0 }"><dt>{{ $t('admin.emails.counts.failed') }}</dt><dd>{{ overview?.counts.failed ?? 0 }}</dd></div>
    </dl>
    <p v-if="(overview?.oldestPendingMinutes ?? 0) > 10" class="status status--warning queue-delay" role="status">{{ $t('admin.emails.delay', { minutes: overview?.oldestPendingMinutes }) }}</p>

    <h2 class="section-heading">{{ $t('admin.emails.problems') }}</h2>
    <div class="admin-table-wrap">
      <table class="admin-table" role="table">
        <caption class="sr-only">{{ $t('admin.emails.problems') }}</caption>
        <thead role="rowgroup">
          <tr role="row">
            <th scope="col" role="columnheader">{{ $t('admin.emails.columns.email') }}</th>
            <th scope="col" role="columnheader">{{ $t('admin.emails.columns.recipient') }}</th>
            <th scope="col" role="columnheader">{{ $t('admin.emails.columns.status') }}</th>
            <th scope="col" role="columnheader">{{ $t('admin.emails.columns.attempts') }}</th>
            <th scope="col" role="columnheader">{{ $t('admin.emails.columns.error') }}</th>
            <th scope="col" role="columnheader"><span class="sr-only">{{ $t('admin.common.actions') }}</span></th>
          </tr>
        </thead>
        <tbody role="rowgroup">
          <tr v-for="row in overview?.problems ?? []" :key="row.id" role="row">
            <td role="cell" :data-label="$t('admin.emails.columns.email')">
              <span class="cell-strong">{{ templateLabel(row.template) }}</span>
              <span class="cell-sub"><time :datetime="row.createdAt">{{ format.dateTime(row.createdAt) }}</time></span>
            </td>
            <td role="cell" :data-label="$t('admin.emails.columns.recipient')" class="mono">{{ row.recipient }}</td>
            <td role="cell" :data-label="$t('admin.emails.columns.status')">
              <span class="status" :class="row.status === 'failed' ? 'status--danger' : 'status--warning'">{{ $t(`admin.emails.status.${row.status}`) }}</span>
              <span v-if="row.status === 'pending'" class="cell-sub">{{ $t('admin.emails.next_attempt', { date: format.dateTime(row.nextAttemptAt) }) }}</span>
            </td>
            <td role="cell" :data-label="$t('admin.emails.columns.attempts')">{{ row.attempts }}</td>
            <td role="cell" :data-label="$t('admin.emails.columns.error')" class="mono">{{ row.lastError || '—' }}</td>
            <td role="cell" :data-label="$t('admin.common.actions')">
              <button v-if="row.status === 'failed'" type="button" class="btn btn--secondary btn--sm" :disabled="retrying === row.id" @click="retry(row.id)">{{ $t('admin.emails.retry') }}</button>
            </td>
          </tr>
          <tr v-if="!overview?.problems.length" role="row"><td role="cell" colspan="6" class="empty-row">{{ $t('admin.emails.no_problems') }}</td></tr>
        </tbody>
      </table>
    </div>
  </div>
</template>

<script setup lang="ts">
/** File d'envoi des emails : état, échecs (adresses masquées), traitement et renvoi manuels. */
definePageMeta({ layout: 'admin' })

interface OutboxProblem { id: string, template: string, recipient: string, status: string, attempts: number, lastError: string | null, nextAttemptAt: string, createdAt: string }
interface Overview { counts: Record<'pending' | 'sending' | 'sent' | 'failed', number>, oldestPendingMinutes: number, problems: OutboxProblem[] }

/** server/utils/emailOutbox.ts, OUTBOX_MAX_ATTEMPTS. */
const MAX_ATTEMPTS = 8
const TEMPLATES = ['eventReminder', 'eventRegistrationConfirmation', 'donationConfirmation', 'mentorshipExpired', 'adminAlert']

const { t } = useI18n()
const format = useLocaleFormat()
const toast = useToast()
const templateLabel = (template: string) => (TEMPLATES.includes(template) ? t(`admin.emails.templates.${template}`) : template)

const { data: overview, pending, error, refresh } = await useFetch<Overview>('/api/admin/emails')
const running = ref(false)
const retrying = ref('')

async function processNow() {
  running.value = true
  try {
    const report = await $fetch<{ remindersQueued: number, sent: number, retried: number, failed: number }>('/api/admin/emails/process', { method: 'POST' })
    toast.success(t('admin.emails.report', { sent: report.sent, retried: report.retried, failed: report.failed, queued: report.remindersQueued }))
    await refresh()
  }
  catch (failure) {
    toast.error(apiErrorMessage(failure, t('admin.emails.process_failed')))
  }
  finally {
    running.value = false
  }
}

async function retry(id: string) {
  retrying.value = id
  try {
    await $fetch(`/api/admin/emails/${id}/retry`, { method: 'POST' })
    toast.success(t('admin.emails.requeued'))
    await refresh()
  }
  catch (failure) {
    toast.error(apiErrorMessage(failure, t('admin.emails.retry_failed')))
  }
  finally {
    retrying.value = ''
  }
}
</script>

<style scoped>
.queue { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: var(--space-3); margin-bottom: var(--space-4); }
.queue__item { padding: var(--space-3) var(--space-4); background: var(--color-surface); border: 1px solid var(--color-border); border-radius: var(--radius-md); }
.queue__item dt { font-size: var(--text-sm); color: var(--color-text-muted); }
.queue__item dd { margin: 0; font-size: var(--text-xl); font-weight: 700; color: var(--color-heading); }
.queue__item--alert { border-color: var(--color-danger-border); background: var(--color-danger-bg); }
.queue__item--alert dd { color: var(--color-danger); }
.queue-delay { margin-bottom: var(--space-4); }
.section-heading { font-size: var(--text-lg); font-weight: 700; color: var(--color-heading); margin: var(--space-6) 0 var(--space-3); }
.cell-sub { display: block; font-size: var(--text-xs); color: var(--color-text-muted); }
.mono { font-family: ui-monospace, monospace; font-size: var(--text-xs); overflow-wrap: anywhere; }
</style>
