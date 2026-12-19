<template>
  <div>
    <div class="admin-page-header">
      <div>
        <h1 class="admin-page-title">{{ $t('admin.mentors.title') }}</h1>
        <p class="admin-page-desc">{{ $t('admin.mentors.intro') }}</p>
      </div>
    </div>

    <div class="admin-tabs" role="group" :aria-label="$t('admin.mentors.tabs_label')">
      <button
        v-for="tab in TABS"
        :key="tab"
        type="button"
        class="admin-tab"
        :class="{ 'admin-tab--active': filter === tab }"
        :aria-pressed="filter === tab"
        @click="filter = tab"
      >
        {{ $t(`admin.mentors.tabs.${tab}`) }}
        <span v-if="filter === tab && !pending" class="admin-tab__count">{{ mentors.length }}</span>
      </button>
    </div>

    <p v-if="feedback" class="feedback" role="status">{{ feedback }}</p>
    <p v-if="actionError" class="feedback feedback--error" role="alert">{{ actionError }}</p>

    <UiSkeletonList v-if="pending" variant="cards" :count="2" :label="$t('admin.mentors.loading')" />
    <div v-else class="mentor-grid">
      <article v-for="mentor in mentors" :key="mentor.userId" class="mentor-card">
        <div class="mentor-card__header">
          <UiUserAvatar :src="mentor.userAvatar" :name="mentor.userName" :size="48" decorative />
          <div class="mentor-card__who">
            <h2 class="mentor-card__name">{{ mentor.userName }}</h2>
            <p class="mentor-card__email">{{ mentor.userEmail }}</p>
          </div>
          <span class="mentor-card__status" :class="`mentor-card__status--${statusOf(mentor)}`">{{ $t(`admin.mentors.status.${statusOf(mentor)}`) }}</span>
        </div>

        <dl class="mentor-card__details">
          <div class="mentor-card__detail"><dt>{{ $t('admin.mentors.profession') }}</dt><dd>{{ mentor.currentProfession || '—' }}</dd></div>
          <div class="mentor-card__detail"><dt>{{ $t('admin.mentors.city') }}</dt><dd>{{ mentor.cityInFrance || '—' }}</dd></div>
          <div class="mentor-card__detail"><dt>{{ $t('admin.mentors.domain') }}</dt><dd>{{ mentor.userDomain || '—' }}</dd></div>
          <div class="mentor-card__detail"><dt>{{ $t('admin.mentors.capacity') }}</dt><dd>{{ $t('admin.mentors.capacity_value', { active: mentor.activeMentees, max: mentor.maxMentees }) }}</dd></div>
          <div class="mentor-card__detail"><dt>{{ $t('admin.mentors.hours') }}</dt><dd>{{ mentor.availableHoursMonth ?? '—' }}</dd></div>
          <div class="mentor-card__detail"><dt>{{ $t('admin.mentors.formats') }}</dt><dd>{{ formats(mentor) }}</dd></div>
          <div v-if="mentor.languages?.length" class="mentor-card__detail"><dt>{{ $t('admin.mentors.languages') }}</dt><dd>{{ mentor.languages.join(', ') }}</dd></div>
        </dl>

        <ul v-if="mentor.helpTopics?.length" class="mentor-card__topics" :aria-label="$t('admin.mentors.topics')">
          <li v-for="topic in mentor.helpTopics" :key="topic">{{ topicLabel(topic) }}</li>
        </ul>

        <details v-if="mentor.presentation || mentor.motivation" class="mentor-card__more">
          <summary>{{ $t('admin.mentors.presentation') }} / {{ $t('admin.mentors.motivation') }}</summary>
          <p v-if="mentor.presentation"><strong>{{ $t('admin.mentors.presentation') }} :</strong> {{ mentor.presentation }}</p>
          <p v-if="mentor.motivation"><strong>{{ $t('admin.mentors.motivation') }} :</strong> {{ mentor.motivation }}</p>
        </details>
        <p v-if="mentor.reviewNote" class="mentor-card__note"><strong>{{ $t('admin.mentors.review_note') }} :</strong> {{ mentor.reviewNote }}</p>

        <p class="mentor-card__dates">
          {{ $t('admin.mentors.applied', { date: format.date(mentor.createdAt) }) }}
          <template v-if="mentor.reviewedAt"> · {{ $t('admin.mentors.reviewed', { date: format.date(mentor.reviewedAt) }) }}</template>
          · <NuxtLinkLocale :to="`/admin/users/${mentor.userId}`">{{ $t('admin.mentors.open_user') }}</NuxtLinkLocale>
          <template v-if="mentor.linkedinUrl"> · <a :href="mentor.linkedinUrl" target="_blank" rel="noopener noreferrer">{{ $t('admin.mentors.linkedin') }}</a></template>
        </p>

        <div class="mentor-card__actions">
          <template v-if="!mentor.isValidated">
            <button type="button" class="btn btn--primary btn--sm" :disabled="busy" @click="simpleAction(mentor, 'validate')">{{ $t('admin.mentors.validate') }}</button>
            <button type="button" class="btn btn--outline btn--sm" :disabled="busy" @click="openNote(mentor, 'request_info')">{{ $t('admin.mentors.request_info') }}</button>
            <button v-if="mentor.reviewStatus !== 'refused'" type="button" class="btn btn--warm btn--sm" :disabled="busy" @click="openNote(mentor, 'refuse')">{{ $t('admin.mentors.refuse') }}</button>
          </template>
          <button v-else-if="!mentor.isPaused" type="button" class="btn btn--outline btn--sm" :disabled="busy" @click="simpleAction(mentor, 'pause')">{{ $t('admin.mentors.pause') }}</button>
          <button v-else type="button" class="btn btn--primary btn--sm" :disabled="busy" @click="simpleAction(mentor, 'unpause')">{{ $t('admin.mentors.unpause') }}</button>
        </div>
      </article>

      <p v-if="!mentors.length" class="empty-state">{{ $t('admin.mentors.empty') }}</p>
    </div>

    <UiBaseModal v-model="noteModal.open" :title="noteModal.action === 'refuse' ? $t('admin.mentors.refuse_title') : $t('admin.mentors.info_title')">
      <p>{{ noteModal.action === 'refuse' ? $t('admin.mentors.refuse_intro', { name: noteModal.name }) : $t('admin.mentors.info_intro', { name: noteModal.name }) }}</p>
      <label for="mentor-note" class="note-label">{{ noteModal.action === 'refuse' ? $t('admin.mentors.refuse_note') : $t('admin.mentors.info_note') }}</label>
      <textarea id="mentor-note" v-model="noteModal.note" class="form-textarea" rows="4" maxlength="1000" :required="noteModal.action === 'request_info'" />
      <template #footer>
        <button type="button" class="btn btn--outline" @click="noteModal.open = false">{{ $t('common.actions.cancel') }}</button>
        <button
          type="button"
          class="btn"
          :class="noteModal.action === 'refuse' ? 'btn--warm' : 'btn--primary'"
          :disabled="busy || (noteModal.action === 'request_info' && noteModal.note.trim().length < 10)"
          @click="submitNote"
        >
          {{ noteModal.action === 'refuse' ? $t('admin.mentors.refuse') : $t('admin.mentors.request_info') }}
        </button>
      </template>
    </UiBaseModal>
  </div>
</template>

<script setup lang="ts">
/** Examen des candidatures mentors (cahier des charges §4.2) : validation, refus motivé, demande de précisions, pause. */
definePageMeta({ layout: 'admin' })

const TABS = ['pending', 'info_requested', 'refused', 'validated', 'paused', 'all'] as const
type Tab = typeof TABS[number]
type MentorAction = 'validate' | 'refuse' | 'request_info' | 'pause' | 'unpause'

interface AdminMentor {
  userId: string
  userName: string
  userEmail: string
  userDomain: string | null
  userAvatar: string | null
  isSuspended: boolean
  cityInFrance: string | null
  currentProfession: string | null
  availableHoursMonth: number | null
  maxMentees: number
  activeMentees: number
  acceptsRemote: boolean
  acceptsInperson: boolean
  languages: string[] | null
  helpTopics: string[] | null
  linkedinUrl: string | null
  presentation: string | null
  motivation: string | null
  isValidated: boolean
  isPaused: boolean
  reviewStatus: 'pending' | 'info_requested' | 'refused' | 'validated'
  reviewNote: string | null
  reviewedAt: string | null
  createdAt: string
}

const { t } = useI18n()
const confirm = useConfirm()
const route = useRoute()
const format = useLocaleFormat()
const { topicLabel } = useLabels()
useSeoMeta({ title: () => t('admin.mentors.title') })

const initial = String(route.query.filter ?? 'pending')
const filter = ref<Tab>((TABS as readonly string[]).includes(initial) ? initial as Tab : 'pending')
const { data: response, pending, refresh } = await useFetch<{ data: AdminMentor[] }>('/api/admin/mentors', {
  query: computed(() => ({ filter: filter.value })),
})
const mentors = computed(() => response.value?.data ?? [])

const busy = ref(false)
const feedback = ref('')
const actionError = ref('')

function statusOf(mentor: AdminMentor) {
  if (mentor.isSuspended) return 'suspended'
  if (mentor.isValidated && mentor.isPaused) return 'paused'
  return mentor.reviewStatus
}

function formats(mentor: AdminMentor) {
  const list = [mentor.acceptsRemote && t('mentoring.directory.remote'), mentor.acceptsInperson && t('mentoring.directory.inperson')].filter(Boolean)
  return list.length ? list.join(', ') : '—'
}

async function run(mentor: AdminMentor, action: MentorAction, note?: string) {
  busy.value = true
  feedback.value = ''
  actionError.value = ''
  try {
    await $fetch(`/api/admin/mentors/${mentor.userId}`, { method: 'PATCH', body: { action, ...(note ? { note } : {}) } })
    feedback.value = t(`admin.mentors.done.${action}`)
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

async function simpleAction(mentor: AdminMentor, action: 'validate' | 'pause' | 'unpause') {
  const ok = await confirm({
    title: t(`admin.mentors.dialog.${action}.title`),
    message: t(`admin.mentors.${action}_confirm`, { name: mentor.userName }),
    confirmLabel: t(`admin.mentors.dialog.${action}.confirm`),
  })
  if (!ok) return
  void run(mentor, action)
}

const noteModal = reactive({ open: false, action: 'refuse' as 'refuse' | 'request_info', note: '', name: '', mentor: null as AdminMentor | null })

function openNote(mentor: AdminMentor, action: 'refuse' | 'request_info') {
  Object.assign(noteModal, { open: true, action, note: '', name: mentor.userName, mentor })
}

async function submitNote() {
  if (!noteModal.mentor) return
  if (await run(noteModal.mentor, noteModal.action, noteModal.note.trim() || undefined)) noteModal.open = false
}
</script>

<style scoped>
.feedback { margin-bottom: var(--space-4); padding: var(--space-3) var(--space-4); border-radius: var(--radius-md); background: var(--green-50); color: var(--green-700); font-size: var(--text-sm); }
.feedback--error { background: var(--red-50); color: var(--red-600); }
.mentor-card__who { flex: 1; min-width: 0; }
.mentor-card__status--pending, .mentor-card__status--info_requested { background: var(--gold-50); color: var(--gold-800); }
.mentor-card__status--refused, .mentor-card__status--suspended { background: var(--red-50); color: var(--red-600); }
.mentor-card__details dd { margin: 0; font-weight: 600; color: var(--neutral-800); }
.mentor-card__topics { display: flex; flex-wrap: wrap; gap: var(--space-2); list-style: none; padding: 0; margin: 0 0 var(--space-3); }
.mentor-card__topics li { font-size: 12px; padding: 2px 10px; border-radius: var(--radius-full); background: var(--green-50); color: var(--green-700); }
.mentor-card__more { font-size: var(--text-sm); color: var(--neutral-700); margin-bottom: var(--space-3); }
.mentor-card__more summary { cursor: pointer; font-weight: 600; }
.mentor-card__more p { margin-top: var(--space-2); white-space: pre-wrap; }
.mentor-card__note { font-size: var(--text-sm); padding: var(--space-2) var(--space-3); background: var(--neutral-50); border-radius: var(--radius-md); margin-bottom: var(--space-3); }
.mentor-card__dates { font-size: 12px; color: var(--neutral-500); margin-bottom: var(--space-3); }
.mentor-card__dates a { color: var(--green-700); text-decoration: underline; }
.note-label { display: block; margin: var(--space-3) 0 var(--space-2); font-size: var(--text-sm); font-weight: 600; }
.form-textarea { width: 100%; }
.admin-page-header { margin-bottom: var(--space-6); }
.admin-page-title { font-family: var(--font-serif); font-size: var(--text-2xl); font-weight: 700; color: var(--neutral-900); margin-bottom: var(--space-1); }
.admin-page-desc { font-size: var(--text-sm); color: var(--neutral-600); }

.admin-tabs { display: flex; gap: var(--space-1); margin-bottom: var(--space-6); background: var(--neutral-0); border-radius: var(--radius-lg); padding: 4px; border: 1px solid var(--neutral-200); width: fit-content; max-width: 100%; flex-wrap: wrap; }
.admin-tab { padding: var(--space-2) var(--space-4); font-size: var(--text-sm); font-weight: 500; color: var(--color-text-muted); border-radius: var(--radius-md); transition: color var(--transition-fast), background-color var(--transition-fast); min-height: 40px; display: flex; align-items: center; gap: var(--space-2); }
.admin-tab:hover { color: var(--neutral-700); }
.admin-tab--active { background: var(--green-500); color: var(--neutral-0); }
.admin-tab__count { font-size: 11px; background: rgba(255,255,255,0.2); padding: 0 6px; border-radius: var(--radius-full); }
.admin-tab--active .admin-tab__count { background: rgba(255,255,255,0.25); }

.mentor-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 420px), 1fr)); gap: var(--space-4); }

.mentor-card { background: var(--neutral-0); border-radius: var(--radius-xl); padding: var(--space-6); border: 1px solid var(--neutral-100); transition: box-shadow var(--transition-base), border-color var(--transition-base); min-width: 0; }
.mentor-card:hover { box-shadow: var(--shadow-md); }

.mentor-card__header { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-3); margin-bottom: var(--space-4); }
.mentor-card__avatar { width: 40px; height: 40px; border-radius: var(--radius-full); color: white; display: flex; align-items: center; justify-content: center; font-weight: 600; flex-shrink: 0; }
.mentor-card__name { font-weight: 600; font-size: var(--text-base); color: var(--neutral-900); }
.mentor-card__email { font-size: var(--text-xs); color: var(--neutral-500); overflow-wrap: anywhere; }
.mentor-card__status { margin-left: auto; font-size: 11px; font-weight: 600; padding: 2px 10px; border-radius: var(--radius-full); background: #fef3c7; color: #92400e; }
.mentor-card__status--validated { background: var(--green-50); color: var(--green-600); }
.mentor-card__status--paused { background: var(--neutral-100); color: var(--neutral-500); }

.mentor-card__details { display: grid; grid-template-columns: 1fr 1fr; gap: var(--space-2); margin-bottom: var(--space-4); }
.mentor-card__detail { font-size: var(--text-sm); color: var(--neutral-500); display: flex; justify-content: space-between; padding: var(--space-1) 0; }
.mentor-card__detail strong { color: var(--neutral-800); font-weight: 500; }

.mentor-card__pres { font-size: var(--text-sm); color: var(--neutral-600); line-height: 1.6; padding: var(--space-3); background: var(--neutral-50); border-radius: var(--radius-md); margin-bottom: var(--space-4); }

.mentor-card__actions { display: flex; gap: var(--space-2); flex-wrap: wrap; }

.empty-state { text-align: center; padding: var(--space-12); color: var(--neutral-500); grid-column: 1 / -1; }

@media (max-width: 640px) { .mentor-grid { grid-template-columns: minmax(0, 1fr); } .mentor-card { padding: var(--space-4); } .mentor-card__details { grid-template-columns: minmax(0, 1fr); } }
</style>
