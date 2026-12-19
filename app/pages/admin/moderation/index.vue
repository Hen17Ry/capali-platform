<template>
  <div>
    <div class="admin-page-header">
      <div>
        <h1 class="admin-page-title">{{ $t('admin.moderation.title') }}</h1>
        <p class="admin-page-desc">{{ $t('admin.moderation.intro', { n: reports.length }, reports.length) }} {{ $t('admin.moderation.auto_hidden') }}</p>
      </div>
    </div>

    <p v-if="feedback" class="feedback" role="status">{{ feedback }}</p>
    <p v-if="actionError" class="feedback feedback--error" role="alert">{{ actionError }}</p>

    <div class="reports-list">
      <article v-for="report in reports" :key="report.id" class="report-card">
        <div class="report-card__header">
          <div class="report-card__user">
            <UiUserAvatar :name="report.authorName" :size="36" decorative />
            <div>
              <NuxtLinkLocale :to="`/admin/users/${report.authorId}`" class="report-card__name">{{ report.authorName }}</NuxtLinkLocale>
              <span class="report-card__email">{{ report.authorEmail }}</span>
            </div>
          </div>
          <div class="report-card__meta">
            <span class="report-card__type">{{ report.type === 'thread' ? $t('admin.moderation.thread') : $t('admin.moderation.post') }}</span>
            <span class="report-card__flag">{{ $t('admin.moderation.reports', { n: report.reportCount }, report.reportCount) }}</span>
            <span v-if="report.isHidden" class="report-card__hidden">{{ $t('admin.moderation.hidden') }}</span>
            <time class="report-card__date" :datetime="report.flaggedAt || report.createdAt">{{ format.dateTime(report.flaggedAt || report.createdAt) }}</time>
          </div>
        </div>
        <p class="report-card__thread">
          {{ $t('admin.moderation.in_thread', { title: report.threadTitle }) }}
          · <NuxtLinkLocale :to="`/forum/${report.threadId}`" target="_blank">{{ $t('admin.moderation.open_thread') }}</NuxtLinkLocale>
        </p>
        <div class="report-card__content"><p>{{ report.content }}</p></div>
        <ul v-if="report.reasons?.length" class="report-card__reasons">
          <li v-for="(reason, index) in report.reasons" :key="index">{{ $t('admin.moderation.reason', { reason }) }}</li>
        </ul>
        <div class="report-card__actions">
          <button type="button" class="btn btn--outline btn--sm" :disabled="busy" @click="moderate(report, 'dismiss')">{{ $t('admin.moderation.actions.dismiss') }}</button>
          <button type="button" class="btn btn--outline btn--sm" :disabled="busy" @click="moderate(report, 'hide')">{{ $t('admin.moderation.actions.hide') }}</button>
          <button type="button" class="btn btn--outline btn--sm" :disabled="busy" @click="openWarn(report)">{{ $t('admin.moderation.actions.warn_user') }}</button>
          <button type="button" class="btn btn--warm btn--sm" :disabled="busy" @click="moderate(report, 'delete_post')">{{ $t('admin.moderation.actions.delete_post') }}</button>
          <button type="button" class="btn btn--dark btn--sm" :disabled="busy" @click="moderate(report, 'suspend_user')">{{ $t('admin.moderation.actions.suspend_user') }}</button>
        </div>
      </article>

      <div v-if="!reports.length" class="empty-state">
        <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" /></svg>
        <h2>{{ $t('admin.moderation.empty_title') }}</h2>
        <p>{{ $t('admin.moderation.empty') }}</p>
      </div>
    </div>

    <UiBaseModal v-model="warnModal.open" :title="$t('admin.moderation.warn_title')">
      <p>{{ $t('admin.moderation.warn_intro') }}</p>
      <label for="warn-message" class="warn-label">{{ $t('admin.moderation.warn_message') }}</label>
      <textarea id="warn-message" v-model="warnModal.message" class="form-textarea" rows="5" maxlength="1000" />
      <template #footer>
        <button type="button" class="btn btn--outline" @click="warnModal.open = false">{{ $t('common.actions.cancel') }}</button>
        <button type="button" class="btn btn--primary" :disabled="busy" @click="sendWarn">{{ $t('admin.moderation.warn_send') }}</button>
      </template>
    </UiBaseModal>
  </div>
</template>

<script setup lang="ts">
/** File des contenus signalés du forum : chaque décision est journalisée (journal d'audit) et notifiée à l'auteur. */
definePageMeta({ layout: 'admin' })

type ModerationAction = 'dismiss' | 'hide' | 'warn_user' | 'delete_post' | 'suspend_user'
interface Report {
  id: string
  type: 'thread' | 'post'
  threadId: string
  threadTitle: string
  authorId: string
  authorName: string
  authorEmail: string
  content: string
  reportCount: number
  reasons: string[]
  isHidden: boolean
  flaggedAt?: string
  createdAt: string
}

const { t } = useI18n()
const confirm = useConfirm()
const format = useLocaleFormat()
useSeoMeta({ title: () => t('admin.moderation.title') })

const { data: response, refresh } = await useFetch<{ data: Report[] }>('/api/admin/reports')
const reports = computed(() => response.value?.data ?? [])
const busy = ref(false)
const feedback = ref('')
const actionError = ref('')

async function run(report: Report, action: ModerationAction, message?: string) {
  busy.value = true
  feedback.value = ''
  actionError.value = ''
  try {
    const result = await $fetch<{ message?: string }>(`/api/admin/reports/${report.id}`, {
      method: 'PATCH',
      body: { action, type: report.type, ...(message ? { message } : {}) },
    })
    feedback.value = result?.message ? translateApiMessage(result.message) : t('admin.common.done')
    await refresh()
    return true
  }
  catch (error) {
    actionError.value = apiErrorMessage(error, t('admin.common.action_failed'))
    return false
  }
  finally {
    busy.value = false
  }
}

async function moderate(report: Report, action: Exclude<ModerationAction, 'warn_user'>) {
  const ok = await confirm({
    title: t(`admin.moderation.dialog.${action}.title`),
    message: t(`admin.moderation.confirm.${action}`),
    confirmLabel: t(`admin.moderation.dialog.${action}.confirm`),
    tone: action === 'dismiss' ? 'primary' : 'danger',
  })
  if (!ok) return
  void run(report, action)
}

const warnModal = reactive({ open: false, message: '', report: null as Report | null })
function openWarn(report: Report) {
  Object.assign(warnModal, { open: true, message: '', report })
}
async function sendWarn() {
  if (!warnModal.report) return
  if (await run(warnModal.report, 'warn_user', warnModal.message.trim() || undefined)) warnModal.open = false
}
</script>

<style scoped>
.feedback { margin-bottom: var(--space-4); padding: var(--space-3) var(--space-4); border-radius: var(--radius-md); background: var(--green-50); color: var(--green-700); font-size: var(--text-sm); }
.feedback--error { background: var(--red-50); color: var(--red-600); }
.report-card__type { font-size: 11px; font-weight: 700; text-transform: uppercase; color: var(--neutral-600); }
.report-card__thread a { color: var(--green-700); text-decoration: underline; }
.btn--dark { background: var(--neutral-800); color: var(--neutral-0); }
.warn-label { display: block; margin: var(--space-3) 0 var(--space-2); font-size: var(--text-sm); font-weight: 600; }
.form-textarea { width: 100%; }
.admin-page-header { margin-bottom: var(--space-6); }
.admin-page-title { font-family: var(--font-serif); font-size: var(--text-2xl); font-weight: 700; color: var(--neutral-900); margin-bottom: var(--space-1); }
.admin-page-desc { font-size: var(--text-sm); color: var(--neutral-600); }

.reports-list { display: flex; flex-direction: column; gap: var(--space-4); }

.report-card { background: var(--neutral-0); border-radius: var(--radius-xl); padding: var(--space-6); border: 1px solid var(--neutral-100); border-left: 4px solid var(--red-400); }

.report-card__header { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: flex-start; gap: var(--space-2) var(--space-4); margin-bottom: var(--space-4); }
.report-card__user { display: flex; align-items: center; gap: var(--space-3); }
.report-card__avatar { width: 36px; height: 36px; border-radius: var(--radius-full); color: white; display: flex; align-items: center; justify-content: center; font-weight: 600; font-size: var(--text-sm); flex-shrink: 0; }
.report-card__name { display: block; font-weight: 600; font-size: var(--text-sm); color: var(--neutral-900); }
.report-card__email { font-size: var(--text-xs); color: var(--neutral-500); }

.report-card__meta { text-align: right; }
.report-card__flag { display: block; font-size: var(--text-xs); font-weight: 600; color: var(--red-500); margin-bottom: 2px; }
.report-card__date { font-size: var(--text-xs); color: var(--neutral-500); }

.report-card__thread { display: flex; align-items: center; gap: var(--space-2); font-size: var(--text-sm); color: var(--neutral-500); margin-bottom: var(--space-3); padding: var(--space-2) var(--space-3); background: var(--neutral-50); border-radius: var(--radius-md); }

.report-card__content { padding: var(--space-4); background: var(--red-50); border-radius: var(--radius-md); margin-bottom: var(--space-4); }
.report-card__content p { font-size: var(--text-sm); color: var(--neutral-700); line-height: 1.6; }

.report-card__hidden { font-size: var(--text-xs); font-weight: 600; color: var(--neutral-600); background: var(--neutral-100); padding: 2px 8px; border-radius: var(--radius-full); }
.report-card__reasons { margin: 0 0 var(--space-4); padding-left: var(--space-5); font-size: var(--text-sm); color: var(--neutral-600); }
.report-card__actions { display: flex; gap: var(--space-2); flex-wrap: wrap; }

.empty-state { text-align: center; padding: var(--space-16); color: var(--neutral-500); }
.empty-state svg { margin: 0 auto var(--space-4); }
.empty-state h3 { font-size: var(--text-lg); font-weight: 600; color: var(--neutral-600); margin-bottom: var(--space-2); }
.empty-state p { font-size: var(--text-sm); }
</style>
