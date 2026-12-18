<template>
  <div class="mentorship-page">
    <div class="page-header">
      <h1 class="page-title">{{ $t('mentoring.mentor_side.title') }}</h1>
      <p class="page-subtitle">{{ $t('mentoring.mentor_side.intro') }}</p>
      <p v-if="maxMentees" class="page-subtitle">{{ $t('mentoring.mentor_side.capacity', { active: acceptedRequests.length, max: maxMentees }) }}</p>
    </div>

    <div class="tabs" role="tablist" :aria-label="$t('mentoring.mentor_side.tabs_label')">
      <button
        v-for="tab in tabs"
        :id="`tab-${tab.key}`"
        :key="tab.key"
        type="button"
        role="tab"
        class="tab-btn"
        :class="{ active: currentTab === tab.key }"
        :aria-selected="currentTab === tab.key"
        aria-controls="mentorship-panel"
        @click="currentTab = tab.key"
      >
        {{ tab.label }}
      </button>
    </div>

    <p v-if="notice" class="notice" role="status">{{ notice }}</p>
    <p v-if="actionError" class="notice notice--error" role="alert">{{ actionError }}</p>

    <UiSkeletonList v-if="pending" :count="2" :label="$t('common.states.loading')" />

    <div v-else id="mentorship-panel" class="requests-list" role="tabpanel" :aria-labelledby="`tab-${currentTab}`">
      <template v-if="currentTab === 'pending'">
        <div v-if="pendingRequests.length === 0" class="empty-state">{{ $t('mentoring.mentor_side.empty_pending') }}</div>
        <div v-for="req in pendingRequests" v-else :key="req.id" class="request-card">
          <div class="card-header">
            <div class="user-info">
              <UiUserAvatar :src="req.mentee.avatarUrl" :name="req.mentee.name" :size="48" decorative />
              <div>
                <h3 class="mentee-name">{{ req.mentee.name }}</h3>
                <p v-if="req.studentProfile?.educationLevel" class="mentee-school">
                  {{ req.studentProfile.schoolName ? $t('mentoring.mentor_side.level_school', { level: levelLabel(req.studentProfile.educationLevel), school: req.studentProfile.schoolName }) : levelLabel(req.studentProfile.educationLevel) }}
                </p>
              </div>
            </div>
            <div class="request-date">
              <span>{{ $t('mentoring.mentor_side.received', { when: format.relative(req.createdAt) }) }}</span>
              <strong>{{ $t('mentoring.mentor_side.answer_before', { date: format.longDate(req.expiresAt) }) }}</strong>
            </div>
          </div>
          <div class="card-body">
            <p class="section-label">{{ $t('mentoring.mentor_side.motivation') }}</p>
            <p class="text-content request-message">{{ req.message }}</p>
            <template v-if="req.studentProfile?.arrivalDate || req.studentProfile?.targetedCities?.length">
              <p class="section-label mt-3">{{ $t('mentoring.mentor_side.project') }}</p>
              <p class="text-content">
                <template v-if="req.studentProfile?.arrivalDate">{{ $t('mentoring.mentor_side.arrival', { date: format.longDate(req.studentProfile.arrivalDate) }) }}<br></template>
                <template v-if="req.studentProfile?.targetedCities?.length">{{ $t('mentoring.mentor_side.cities', { cities: req.studentProfile.targetedCities.join(', ') }) }}</template>
              </p>
            </template>
            <template v-if="req.studentProfile?.needsHelp?.length">
              <p class="section-label mt-3">{{ $t('mentoring.mentor_side.needs') }}</p>
              <div class="tags">
                <span v-for="need in req.studentProfile.needsHelp" :key="need" class="tag">{{ topicLabel(need) }}</span>
              </div>
            </template>
          </div>
          <div class="card-footer">
            <button type="button" class="btn btn--outline btn--sm" @click="viewDetails(req)">{{ $t('mentoring.mentor_side.view_profile') }}</button>
            <div class="actions">
              <button type="button" class="btn btn--danger btn--sm" :disabled="isUpdating" @click="openRefuseModal(req)">{{ $t('mentoring.mentor_side.refuse') }}</button>
              <button type="button" class="btn btn--primary btn--sm" :disabled="isUpdating" @click="acceptRequest(req.id)">{{ $t('mentoring.mentor_side.accept') }}</button>
            </div>
          </div>
        </div>
      </template>

      <template v-if="currentTab === 'accepted'">
        <div v-if="acceptedRequests.length === 0" class="empty-state">{{ $t('mentoring.mentor_side.empty_active') }}</div>
        <div v-for="req in acceptedRequests" v-else :key="req.id" class="request-card">
          <div class="card-header">
            <div class="user-info">
              <UiUserAvatar :src="req.mentee.avatarUrl" :name="req.mentee.name" :size="48" decorative />
              <div>
                <h3 class="mentee-name">{{ req.mentee.name }}</h3>
                <span class="badge badge--success">{{ $t('mentoring.mentor_side.active_badge') }}</span>
              </div>
            </div>
            <div v-if="req.acceptedAt" class="request-date">{{ $t('mentoring.requests.accepted_on', { date: format.longDate(req.acceptedAt) }) }}</div>
          </div>
          <div v-if="req.contact" class="card-body">
            <MentoringContactCard :title="$t('mentoring.mentor_side.contact_title')" :contact="req.contact" />
          </div>
          <div class="card-footer card-footer--start">
            <button type="button" class="btn btn--outline btn--sm" @click="viewDetails(req)">{{ $t('mentoring.mentor_side.view_profile') }}</button>
            <NuxtLinkLocale :to="`/dashboard/messages/${req.id}`" class="btn btn--primary btn--sm">{{ $t('mentoring.mentor_side.open_chat') }}</NuxtLinkLocale>
          </div>
        </div>
      </template>

      <template v-if="currentTab === 'history'">
        <div v-if="historyRequests.length === 0" class="empty-state">{{ $t('mentoring.mentor_side.empty_history') }}</div>
        <div v-for="req in historyRequests" v-else :key="req.id" class="request-card">
          <div class="card-header">
            <div class="user-info">
              <UiUserAvatar :src="req.mentee.avatarUrl" :name="req.mentee.name" :size="48" decorative />
              <div>
                <h3 class="mentee-name">{{ req.mentee.name }}</h3>
                <span class="badge" :class="`badge--${req.status}`">{{ $t(`mentoring.mentor_side.history.${req.status}`) }}</span>
              </div>
            </div>
            <div class="request-date">{{ format.longDate(req.closedAt || req.updatedAt || req.createdAt) }}</div>
          </div>
          <div v-if="req.closeReason" class="card-body">
            <p class="section-label">{{ $t('mentoring.mentor_side.close_reason') }}</p>
            <p class="text-content">{{ req.closeReason }}</p>
          </div>
          <div v-if="req.status === 'closed'" class="card-footer card-footer--start">
            <NuxtLinkLocale :to="`/dashboard/messages/${req.id}`" class="btn btn--outline btn--sm">{{ $t('mentoring.mentor_side.reread_chat') }}</NuxtLinkLocale>
          </div>
        </div>
      </template>
    </div>

    <UiBaseModal v-model="showDetailsModal" :title="$t('mentoring.mentor_side.details_title', { name: selectedReq?.mentee.name ?? '' })">
      <div v-if="selectedReq" class="profile-details">
        <h4 class="detail-title">{{ $t('mentoring.mentor_side.about') }}</h4>
        <p class="detail-text">{{ selectedReq.studentProfile?.presentation || $t('common.states.none') }}</p>
        <h4 class="detail-title mt-4">{{ $t('mentoring.mentor_side.academic') }}</h4>
        <ul class="detail-list">
          <li><strong>{{ $t('mentoring.mentor_side.level') }}</strong> {{ levelLabel(selectedReq.studentProfile?.educationLevel) || $t('mentoring.mentor_side.not_specified') }}</li>
          <li><strong>{{ $t('mentoring.mentor_side.school') }}</strong> {{ selectedReq.studentProfile?.schoolName || $t('mentoring.mentor_side.not_specified') }}</li>
          <li><strong>{{ $t('mentoring.mentor_side.arrival_label') }}</strong> {{ selectedReq.studentProfile?.arrivalDate ? format.longDate(selectedReq.studentProfile.arrivalDate) : $t('mentoring.mentor_side.not_specified') }}</li>
        </ul>
        <template v-if="selectedReq.studentProfile?.needsHelp?.length">
          <h4 class="detail-title mt-4">{{ $t('mentoring.mentor_side.specific_needs') }}</h4>
          <div class="tags">
            <span v-for="need in selectedReq.studentProfile.needsHelp" :key="need" class="tag">{{ topicLabel(need) }}</span>
          </div>
        </template>
      </div>
      <template #footer>
        <button type="button" class="btn btn--outline" @click="showDetailsModal = false">{{ $t('common.actions.close') }}</button>
        <template v-if="selectedReq?.status === 'pending'">
          <button type="button" class="btn btn--danger" @click="showDetailsModal = false; openRefuseModal(selectedReq)">{{ $t('mentoring.mentor_side.refuse') }}</button>
          <button type="button" class="btn btn--primary" @click="showDetailsModal = false; acceptRequest(selectedReq.id)">{{ $t('mentoring.mentor_side.accept') }}</button>
        </template>
      </template>
    </UiBaseModal>

    <UiBaseModal v-model="showRefuseModal" :title="$t('mentoring.mentor_side.refuse_title')">
      <p>{{ $t('mentoring.mentor_side.refuse_intro', { name: selectedReq?.mentee.name ?? '' }) }}</p>
      <label for="refuse-note" class="text-sm mt-2 text-neutral-500 refuse-label">{{ $t('mentoring.mentor_side.refuse_note') }}</label>
      <textarea id="refuse-note" v-model="mentorNote" class="form-textarea mt-2" rows="3" maxlength="1000" :placeholder="$t('mentoring.mentor_side.refuse_placeholder')" />
      <template #footer>
        <button type="button" class="btn btn--outline" @click="showRefuseModal = false">{{ $t('common.actions.cancel') }}</button>
        <button type="button" class="btn btn--danger" :disabled="isUpdating" @click="refuseRequest">{{ $t('mentoring.mentor_side.refuse_confirm') }}</button>
      </template>
    </UiBaseModal>
  </div>
</template>

<script setup lang="ts">
definePageMeta({ layout: 'dashboard', titleKey: 'common.layout.mentees' })
const { t, te } = useI18n()
const format = useLocaleFormat()
const { topicLabel } = useLabels()
useSeoMeta({ title: () => t('mentoring.mentor_side.title') })

interface MentorRequest {
  id: string
  status: 'pending' | 'accepted' | 'refused' | 'cancelled' | 'closed'
  message: string
  createdAt: string
  updatedAt?: string
  expiresAt: string
  acceptedAt: string | null
  closedAt: string | null
  closeReason: string | null
  contact: { email: string, whatsapp: string | null } | null
  mentee: { id: string, name: string, avatarUrl: string | null }
  studentProfile: {
    educationLevel: string | null
    schoolName: string | null
    arrivalDate: string | null
    needsHelp: string[] | null
    targetedCities: string[] | null
    presentation: string | null
  } | null
}

type Tab = 'pending' | 'accepted' | 'history'
const currentTab = ref<Tab>('pending')
const { data: response, pending, refresh } = await useFetch<{ data: MentorRequest[] }>('/api/mentorships/mentor-requests')
const { data: profile } = await useFetch<{ data: { mentorProfile: { maxMentees: number } | null } }>('/api/user/profile', { key: 'mentor-capacity' })
const maxMentees = computed(() => profile.value?.data.mentorProfile?.maxMentees ?? null)

const requests = computed(() => response.value?.data || [])
const pendingRequests = computed(() => requests.value.filter(r => r.status === 'pending'))
const acceptedRequests = computed(() => requests.value.filter(r => r.status === 'accepted'))
const historyRequests = computed(() => requests.value.filter(r => ['closed', 'refused', 'cancelled'].includes(r.status)))
const tabs = computed<Array<{ key: Tab, label: string }>>(() => [
  { key: 'pending', label: t('mentoring.mentor_side.tab_pending', { n: pendingRequests.value.length }) },
  { key: 'accepted', label: t('mentoring.mentor_side.tab_active', { n: acceptedRequests.value.length }) },
  { key: 'history', label: t('mentoring.mentor_side.tab_history', { n: historyRequests.value.length }) },
])

/** Niveaux d'études enregistrés en français (valeurs historiques) : libellé traduit si connu. */
function levelLabel(value?: string | null) {
  if (!value) return ''
  return te(`account.student.levels.${value}`) ? t(`account.student.levels.${value}`) : value
}

const selectedReq = ref<MentorRequest | null>(null)
const showDetailsModal = ref(false)
const showRefuseModal = ref(false)
const mentorNote = ref('')
const isUpdating = ref(false)
const notice = ref('')
const actionError = ref('')

function viewDetails(req: MentorRequest) {
  selectedReq.value = req
  showDetailsModal.value = true
}

function openRefuseModal(req: MentorRequest) {
  selectedReq.value = req
  mentorNote.value = ''
  showRefuseModal.value = true
}

async function acceptRequest(id: string) {
  isUpdating.value = true
  notice.value = ''
  actionError.value = ''
  try {
    await $fetch(`/api/mentorships/${id}/status`, { method: 'PATCH', body: { status: 'accepted' } })
    notice.value = t('mentoring.mentor_side.accepted_toast')
    await refresh()
    currentTab.value = 'accepted'
  }
  catch (err) {
    actionError.value = apiErrorMessage(err, t('mentoring.mentor_side.accept_failed'))
  }
  finally {
    isUpdating.value = false
  }
}

async function refuseRequest() {
  if (!selectedReq.value) return
  isUpdating.value = true
  notice.value = ''
  actionError.value = ''
  try {
    await $fetch(`/api/mentorships/${selectedReq.value.id}/status`, {
      method: 'PATCH',
      body: { status: 'refused', mentorNote: mentorNote.value.trim() || undefined },
    })
    showRefuseModal.value = false
    await refresh()
  }
  catch (err) {
    showRefuseModal.value = false
    actionError.value = apiErrorMessage(err, t('mentoring.mentor_side.refuse_failed'))
  }
  finally {
    isUpdating.value = false
  }
}
</script>

<style scoped>
.notice { margin-bottom: var(--space-4); padding: var(--space-3) var(--space-4); border-radius: var(--radius-md); background: var(--green-50); color: var(--green-700); font-size: var(--text-sm); }
.notice--error { background: var(--red-50); color: var(--red-700, var(--red-600)); }
.card-footer--start { justify-content: flex-start !important; }
.refuse-label { display: block; }
.request-date { display: flex; flex-direction: column; align-items: flex-end; gap: 2px; }
.page-header {
  margin-bottom: var(--space-6);
}

.page-title {
  font-family: var(--font-serif);
  font-size: var(--text-2xl);
  font-weight: 700;
  color: var(--neutral-900);
}

.page-subtitle {
  color: var(--neutral-600);
  margin-top: var(--space-2);
}

.tabs {
  display: flex;
  gap: var(--space-4);
  border-bottom: 1px solid var(--neutral-200);
  margin-bottom: var(--space-6);
  overflow-x: auto;
}

.tab-btn {
  padding: var(--space-3) var(--space-4);
  background: none;
  border: none;
  border-bottom: 2px solid transparent;
  font-size: var(--text-base);
  font-weight: 600;
  color: var(--neutral-500);
  cursor: pointer;
  transition: all 0.2s;
  margin-bottom: -1px;
  white-space: nowrap;
}

.tab-btn:hover {
  color: var(--neutral-900);
}

.tab-btn.active {
  color: var(--green-600);
  border-bottom-color: var(--green-600);
}

.requests-list {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
}

.request-card {
  background: white;
  border-radius: var(--radius-xl);
  border: 1px solid var(--neutral-200);
  padding: var(--space-5);
}

.card-header {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  margin-bottom: var(--space-4);
  padding-bottom: var(--space-4);
  border-bottom: 1px solid var(--neutral-100);
}

.user-info {
  display: flex;
  align-items: center;
  gap: var(--space-4);
}

.avatar, .avatar-placeholder {
  width: 50px;
  height: 50px;
  border-radius: 50%;
  object-fit: cover;
}

.avatar-placeholder {
  background: var(--green-100);
  color: var(--green-700);
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 20px;
  font-weight: 700;
  text-transform: uppercase;
}

.mentee-name {
  font-size: var(--text-lg);
  font-weight: 700;
  color: var(--neutral-900);
}

.mentee-school {
  font-size: var(--text-sm);
  color: var(--neutral-600);
}

.request-date {
  font-size: 12px;
  color: var(--neutral-500);
}

.section-label {
  font-size: 13px;
  font-weight: 600;
  color: var(--neutral-900);
  margin-bottom: 4px;
}

.text-content {
  font-size: 14px;
  color: var(--neutral-700);
  line-height: 1.5;
}

.mt-3 { margin-top: var(--space-3); }
.mt-4 { margin-top: var(--space-4); }

.tags {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.tag {
  background: var(--neutral-100);
  color: var(--neutral-700);
  font-size: 12px;
  padding: 4px 10px;
  border-radius: var(--radius-full);
}

.card-footer {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-top: var(--space-4);
  padding-top: var(--space-4);
  border-top: 1px dashed var(--neutral-200);
}

.actions {
  display: flex;
  gap: var(--space-3);
}

.empty-state {
  padding: var(--space-8);
  text-align: center;
  color: var(--neutral-500);
  background: white;
  border-radius: var(--radius-xl);
  border: 1px dashed var(--neutral-200);
}

/* Modal details */
.detail-title {
  font-size: var(--text-sm);
  font-weight: 700;
  color: var(--neutral-900);
  margin-bottom: 4px;
  text-transform: uppercase;
  letter-spacing: 0.05em;
}

.detail-text {
  font-size: var(--text-base);
  color: var(--neutral-700);
  line-height: 1.6;
  white-space: pre-wrap;
}

.detail-list {
  list-style: none;
  padding: 0;
  margin: 0;
}

.detail-list li {
  margin-bottom: 4px;
  color: var(--neutral-700);
}

.form-textarea {
  width: 100%;
  padding: var(--space-3);
  border: 1px solid var(--color-border-input);
  border-radius: var(--radius-md);
  font-family: var(--font-sans);
  font-size: var(--text-sm);
}

.btn--danger {
  background: #ef4444;
  color: white;
  border: 1px solid #dc2626;
}
.btn--danger:hover {
  background: #dc2626;
}

.badge--success, .badge--closed, .badge--refused, .badge--cancelled {
  background: #dcfce7;
  color: #166534;
  font-size: 12px;
  padding: 2px 8px;
  border-radius: var(--radius-full);
  font-weight: 600;
}
.badge--closed { background: var(--neutral-100); color: var(--neutral-700); }
.badge--refused { background: var(--red-50); color: var(--red-700); }
.badge--cancelled { background: var(--gold-50); color: var(--gold-800); }
.request-message { white-space: pre-line; }
</style>
