<template>
  <div class="mentor-profile-page" :class="embedded ? 'mentor-profile-page--embedded' : 'container'">
    <div class="back-link">
      <NuxtLinkLocale :to="backPath" class="btn btn--outline btn--sm">
        <span aria-hidden="true">&larr;</span> {{ embedded ? $t('mentoring.profile.back_member') : $t('mentoring.profile.back') }}
      </NuxtLinkLocale>
    </div>

    <UiSkeletonList v-if="pending" variant="rows" :count="2" :label="$t('mentoring.profile.loading')" />
    <div v-else-if="!mentor" class="error" role="alert">{{ $t('mentoring.profile.not_found') }}</div>

    <div v-else class="profile-container">
      <p v-if="preview" class="preview-notice" role="note">
        {{ $t('mentoring.profile.preview') }}
        <NuxtLinkLocale :to="loginLink">{{ $t('mentoring.directory.preview_login') }}</NuxtLinkLocale>
      </p>
      <p v-else-if="isSelf" class="request-notice" role="note">{{ $t('mentoring.profile.own_profile') }}</p>
      <p v-else-if="activeRequest" class="request-notice" role="note">
        {{ activeRequest.mentor.id === mentor.id ? $t('mentoring.profile.active_here', { status: statusLabel(activeRequest.status) }) : $t('mentoring.profile.active_elsewhere') }}
        <NuxtLinkLocale to="/dashboard/requests">{{ $t('mentoring.profile.see_requests') }}</NuxtLinkLocale>
      </p>
      <p v-else-if="user && !user.emailVerified" class="request-notice" role="note">{{ $t('mentoring.profile.verify_first') }}</p>

      <div class="profile-header">
        <div class="profile-cover" />
        <div class="profile-header-content">
          <div class="header-top-row">
            <div class="avatar-wrapper">
              <UiUserAvatar :src="mentor.avatarUrl" :name="mentor.name" :size="120" decorative />
            </div>
            <div class="header-actions">
              <template v-if="mentor.hasCapacity">
                <NuxtLinkLocale v-if="preview" :to="loginLink" class="btn btn--primary">{{ $t('mentoring.profile.login_to_request') }}</NuxtLinkLocale>
                <button v-else-if="canRequest" type="button" class="btn btn--primary" :disabled="isRequesting" @click="showConfirmModal = true">
                  {{ isRequesting ? $t('mentoring.profile.requesting') : $t('mentoring.profile.request') }}
                </button>
              </template>
              <p v-else class="full-notice">{{ $t('mentoring.directory.full') }}</p>
              <a v-if="mentor.linkedinUrl" :href="mentor.linkedinUrl" target="_blank" rel="noopener noreferrer" class="btn btn--outline" :aria-label="$t('mentoring.profile.linkedin', { name: mentor.name })">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M16 8a6 6 0 0 1 6 6v7h-4v-7a2 2 0 0 0-2-2 2 2 0 0 0-2 2v7h-4v-7a6 6 0 0 1 6-6z" /><rect x="2" y="9" width="4" height="12" /><circle cx="4" cy="4" r="2" /></svg>
                LinkedIn
              </a>
            </div>
          </div>

          <div class="header-info">
            <h1 class="mentor-name">{{ mentor.name }}</h1>
            <p v-if="mentor.currentProfession" class="profession">{{ mentor.currentProfession }}</p>
            <div class="mentor-badges mt-3">
              <span class="badge" :class="mentor.hasCapacity ? 'badge--open' : 'badge--full'">
                {{ mentor.hasCapacity ? $t('mentoring.directory.available') : $t('mentoring.directory.full') }}
              </span>
              <span v-if="mentor.yearsExperience" class="badge badge--experience">
                {{ $t('mentoring.directory.experience_short', { n: mentor.yearsExperience }, mentor.yearsExperience) }}
              </span>
              <span v-if="mentor.cityCurrentFr" class="badge badge--location">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z" /><circle cx="12" cy="10" r="3" /></svg>
                {{ mentor.cityCurrentFr }}
              </span>
            </div>
          </div>
        </div>
      </div>

      <div class="profile-body">
        <div class="main-column">
          <section class="content-section">
            <h2 class="section-title">{{ $t('mentoring.profile.about') }}</h2>
            <div class="presentation-text">{{ mentor.presentation || $t('mentoring.profile.no_presentation') }}</div>
          </section>

          <section v-if="mentor.experiences?.length" class="content-section">
            <h2 class="section-title">{{ $t('mentoring.profile.background') }}</h2>
            <div class="timeline">
              <div v-for="(exp, idx) in mentor.experiences" :key="idx" class="timeline-item">
                <div class="timeline-marker" />
                <div class="timeline-content">
                  <h3 class="exp-title">{{ exp.title }}</h3>
                  <p class="exp-company">{{ exp.company }}</p>
                  <p class="exp-dates">{{ monthYear(exp.startDate) }} – {{ exp.current ? $t('mentoring.profile.today') : monthYear(exp.endDate) }}</p>
                  <p v-if="exp.description" class="exp-desc">{{ exp.description }}</p>
                </div>
              </div>
            </div>
          </section>
        </div>

        <div class="side-column">
          <section class="content-section">
            <h2 class="section-title">{{ $t('mentoring.profile.practical') }}</h2>
            <dl class="facts">
              <div class="facts__row">
                <dt>{{ $t('mentoring.profile.format') }}</dt>
                <dd>{{ modesLabel }}</dd>
              </div>
              <div v-if="mentor.languages?.length" class="facts__row">
                <dt>{{ $t('mentoring.profile.languages') }}</dt>
                <dd>{{ mentor.languages.join(', ') }}</dd>
              </div>
              <div v-if="mentor.availableHoursMonth" class="facts__row">
                <dt>{{ $t('mentoring.profile.hours') }}</dt>
                <dd>{{ $t('mentoring.profile.hours_value', { n: mentor.availableHoursMonth }) }}</dd>
              </div>
              <div v-if="mentor.countryOrigin" class="facts__row">
                <dt>{{ $t('mentoring.profile.country') }}</dt>
                <dd>{{ mentor.countryOrigin }}</dd>
              </div>
            </dl>
          </section>

          <section v-if="mentor.helpTopics?.length" class="content-section">
            <h2 class="section-title">{{ $t('mentoring.profile.can_help') }}</h2>
            <ul class="topics-list">
              <li v-for="topic in mentor.helpTopics" :key="topic" class="topic-tag">{{ topicLabel(topic) }}</li>
            </ul>
          </section>

          <section class="content-section how-it-works">
            <h2 class="section-title">{{ $t('mentoring.profile.how') }}</h2>
            <ol class="steps">
              <li>{{ $t('mentoring.profile.how_steps.one') }}</li>
              <li>{{ $t('mentoring.profile.how_steps.two', { name: firstName }) }}</li>
              <li>{{ $t('mentoring.profile.how_steps.three') }}</li>
            </ol>
            <p class="steps__note">{{ $t('mentoring.profile.rule') }}</p>
          </section>
        </div>
      </div>
    </div>

    <UiBaseModal v-model="showConfirmModal" :title="$t('mentoring.profile.modal_title')">
      <p>{{ $t('mentoring.profile.modal_intro', { name: mentor?.name }) }}</p>
      <label for="mentorship-message" class="form-label mt-2">{{ $t('mentoring.profile.message') }} <span aria-hidden="true">*</span></label>
      <textarea
        id="mentorship-message"
        v-model="requestMessage"
        class="form-textarea"
        rows="6"
        maxlength="2000"
        required
        aria-describedby="mentorship-message-hint"
        :placeholder="$t('mentoring.profile.message_placeholder')"
      />
      <p id="mentorship-message-hint" class="text-sm mt-2" :class="requestMessageValid ? 'text-neutral-500' : 'text-warning'">
        {{ $t('mentoring.profile.message_count', { n: requestMessage.trim().length }) }}
      </p>
      <template #footer>
        <button type="button" class="btn btn--outline" @click="showConfirmModal = false">{{ $t('common.actions.cancel') }}</button>
        <button type="button" class="btn btn--primary" :disabled="!requestMessageValid || isRequesting" @click="confirmRequest">{{ $t('mentoring.profile.send') }}</button>
      </template>
    </UiBaseModal>

    <UiBaseModal v-model="showSuccessModal" :title="$t('mentoring.profile.sent_title')">
      <p>{{ $t('mentoring.profile.sent_text', { name: mentor?.name }) }}</p>
      <p class="text-sm mt-2 text-neutral-500">{{ $t('mentoring.profile.sent_hint') }}</p>
      <template #footer>
        <NuxtLinkLocale to="/dashboard/requests" class="btn btn--primary">{{ $t('mentoring.profile.to_requests') }}</NuxtLinkLocale>
      </template>
    </UiBaseModal>

    <UiBaseModal v-model="showErrorModal" :title="$t('mentoring.profile.error_title')">
      <p role="alert">{{ errorMessage }}</p>
      <template #footer>
        <button type="button" class="btn btn--outline" @click="showErrorModal = false">{{ $t('common.actions.close') }}</button>
      </template>
    </UiBaseModal>
  </div>
</template>

<script setup lang="ts">
/**
 * Fiche d'un mentor (cahier des charges §4.2) : aperçu pour les visiteurs, fiche complète et demande de mentorat
 * pour les membres. La règle « une seule demande active » (PD-04) est expliquée avant l'envoi ; le serveur l'impose.
 */
const props = withDefaults(defineProps<{ mentorId: string, backPath?: string, embedded?: boolean }>(), { backPath: '/mentors', embedded: false })

interface MentorExperience { title: string, company: string, startDate: string, endDate?: string, current?: boolean, description?: string }
interface MentorProfile {
  id: string
  name: string
  avatarUrl: string | null
  cityCurrentFr: string | null
  countryOrigin: string | null
  currentProfession: string | null
  yearsExperience: number | null
  helpTopics: string[] | null
  presentation: string | null
  linkedinUrl: string | null
  experiences: MentorExperience[] | null
  availableHoursMonth: number | null
  acceptsRemote: boolean
  acceptsInperson: boolean
  languages: string[] | null
  hasCapacity: boolean
}
interface ActiveRequest { status: string, mentor: { id: string } }

const { t } = useI18n()
const { topicLabel } = useLabels()
const format = useLocaleFormat()
const route = useRoute()
const { user, isAuthenticated } = useAuth()

const { data: response, pending } = await useFetch<{ data: MentorProfile, meta: { preview: boolean } }>(() => `/api/mentors/${props.mentorId}`)
const mentor = computed(() => response.value?.data)
const preview = computed(() => !isAuthenticated.value || response.value?.meta.preview === true)
const isSelf = computed(() => Boolean(user.value && mentor.value && user.value.id === mentor.value.id))
const firstName = computed(() => mentor.value?.name.trim().split(/\s+/)[0] ?? '')
const loginLink = computed(() => `/auth/login?redirect=${encodeURIComponent(`${route.path}?action=request_mentorship`)}`)

// Demande active du membre (en attente ou acceptée) : la règle PD-04 est expliquée avant tout envoi.
const { data: myRequests, refresh: refreshMyRequests } = await useFetch<{ data: ActiveRequest[] }>('/api/mentorships/my-requests', {
  key: 'my-requests-summary',
  server: false,
  lazy: true,
  immediate: isAuthenticated.value,
})
const activeRequest = computed(() => myRequests.value?.data.find(request => request.status === 'pending' || request.status === 'accepted'))
const canRequest = computed(() => !preview.value && !isSelf.value && !activeRequest.value && user.value?.emailVerified !== false)

const modesLabel = computed(() => {
  if (mentor.value?.acceptsRemote && mentor.value.acceptsInperson) return t('mentoring.directory.both')
  return mentor.value?.acceptsInperson ? t('mentoring.directory.inperson') : t('mentoring.directory.remote')
})

function statusLabel(status: string) {
  return t(`mentoring.status.${status}`)
}

/** Dates de parcours au format AAAA-MM. */
function monthYear(value?: string) {
  if (!value) return ''
  const [year, month] = value.split('-').map(Number)
  if (!year || !month) return value
  return format.monthYear(new Date(Date.UTC(year, month - 1, 15)))
}

useSeoMeta({
  title: () => (mentor.value?.name ? t('mentoring.profile.seo_title', { name: mentor.value.name }) : t('mentoring.profile.seo_default')),
  description: () => (mentor.value ? t('mentoring.profile.seo_description', { name: [mentor.value.name, mentor.value.currentProfession].filter(Boolean).join(', ') }) : undefined),
})

const isRequesting = ref(false)
const showConfirmModal = ref(false)
const showSuccessModal = ref(false)
const showErrorModal = ref(false)
const errorMessage = ref('')
// Cahier des charges §4.2 : message de présentation d'au moins 100 caractères.
const requestMessage = ref('')
const requestMessageValid = computed(() => requestMessage.value.trim().length >= 100)

// Retour de connexion : la fenêtre de demande s'ouvre directement.
onMounted(() => {
  if (route.query.action === 'request_mentorship' && canRequest.value) showConfirmModal.value = true
})

async function confirmRequest() {
  if (!requestMessageValid.value || !mentor.value) return
  isRequesting.value = true
  try {
    await $fetch('/api/mentorships/request', { method: 'POST', body: { mentorId: mentor.value.id, message: requestMessage.value.trim() } })
    showConfirmModal.value = false
    requestMessage.value = ''
    showSuccessModal.value = true
    await refreshMyRequests()
  }
  catch (error) {
    showConfirmModal.value = false
    errorMessage.value = apiErrorMessage(error, t('mentoring.profile.failed'))
    showErrorModal.value = true
  }
  finally {
    isRequesting.value = false
  }
}
</script>

<style scoped>
.mentor-profile-page--embedded { padding-top: 0; }
.preview-notice, .request-notice { margin-bottom: var(--space-5); padding: var(--space-3) var(--space-4); border-radius: var(--radius-md); font-size: var(--text-sm); line-height: 1.5; }
.preview-notice { background: var(--gold-50); color: var(--gold-800); }
.request-notice { background: var(--blue-50, #eff6ff); color: var(--neutral-800); }
.preview-notice a, .request-notice a { color: var(--green-700); font-weight: 600; text-decoration: underline; margin-left: var(--space-1); }
.text-warning { color: var(--red-600); }
.form-textarea { width: 100%; margin-top: var(--space-2); }
.mentor-profile-page {
  padding-top: 64px;
  padding-bottom: 96px;
  max-width: 1000px;
  margin: 0 auto;
}

.back-link { margin-bottom: var(--space-6); }
.loading, .error { text-align: center; padding: 60px; color: var(--neutral-500); }

.profile-container {
  background: white;
  border-radius: var(--radius-2xl);
  overflow: hidden;
  box-shadow: 0 4px 20px rgba(0,0,0,0.03);
  border: 1px solid var(--neutral-200);
}

.profile-cover {
  height: 160px;
  background: linear-gradient(135deg, var(--green-600) 0%, var(--green-800) 100%);
  position: relative;
}

.profile-header-content {
  padding: 0 var(--space-8) var(--space-6);
  position: relative;
  z-index: 2;
}

.header-top-row { display: flex; justify-content: space-between; align-items: flex-end; margin-top: -70px; margin-bottom: var(--space-4); }
.avatar-wrapper { border: 4px solid white; border-radius: 50%; background: white; flex-shrink: 0; display: inline-block; }
.avatar, .avatar-placeholder { width: 140px; height: 140px; border-radius: 50%; object-fit: cover; }
.avatar-placeholder { background: var(--green-100); color: var(--green-700); display: flex; align-items: center; justify-content: center; font-size: 48px; font-weight: 700; text-transform: uppercase; }

.header-actions { display: flex; gap: var(--space-3); margin-bottom: var(--space-2); }
.header-actions .btn { display: inline-flex; align-items: center; gap: 8px; }

.header-info { padding-bottom: var(--space-2); }
.mentor-name { font-family: var(--font-serif); font-size: 32px; font-weight: 700; color: var(--neutral-900); line-height: 1.2; margin-bottom: 4px; }
.profession { font-size: var(--text-lg); color: var(--neutral-600); font-weight: 500; }

.mentor-badges { display: flex; flex-wrap: wrap; gap: var(--space-2); }
.mt-3 { margin-top: var(--space-3); }
.badge { display: inline-flex; align-items: center; gap: 6px; padding: 4px 10px; border-radius: var(--radius-full); font-size: 13px; font-weight: 600; }
.badge--experience { background: var(--neutral-100); color: var(--neutral-700); }
.badge--open { background: var(--green-50); color: var(--green-700); }
.badge--full { background: var(--neutral-100); color: var(--neutral-700); }
.full-notice { padding: 10px 18px; border-radius: var(--radius-full); background: var(--neutral-100); color: var(--neutral-700); font-weight: 600; font-size: var(--text-sm); }
.badge--location { background: var(--neutral-100); color: var(--neutral-700); }
.badge--hours { background: #eff6ff; color: #1d4ed8; }

.profile-body { display: grid; grid-template-columns: 2fr 1fr; gap: var(--space-8); padding: var(--space-8); border-top: 1px solid var(--neutral-100); background: var(--neutral-0); }
.content-section { margin-bottom: var(--space-8); }
.section-title { font-family: var(--font-serif); font-size: var(--text-xl); font-weight: 700; color: var(--neutral-900); margin-bottom: var(--space-4); padding-bottom: var(--space-2); border-bottom: 2px solid var(--neutral-100); }
.presentation-text { font-size: var(--text-base); line-height: 1.7; color: var(--neutral-700); white-space: pre-wrap; }

/* Timeline */
.timeline { position: relative; padding-left: 20px; }
.timeline::before { content: ''; position: absolute; top: 0; bottom: 0; left: 6px; width: 2px; background: var(--neutral-200); }
.timeline-item { position: relative; margin-bottom: var(--space-6); }
.timeline-item:last-child { margin-bottom: 0; }
.timeline-marker { position: absolute; left: -20px; top: 6px; width: 14px; height: 14px; border-radius: 50%; background: white; border: 3px solid var(--green-500); }
.timeline-content { background: var(--neutral-50); padding: var(--space-4); border-radius: var(--radius-lg); border: 1px solid var(--neutral-200); }
.exp-title { font-size: var(--text-base); font-weight: 700; color: var(--neutral-900); }
.exp-company { font-size: var(--text-sm); font-weight: 600; color: var(--neutral-700); margin-top: 2px; }
.exp-dates { font-size: 13px; color: var(--neutral-500); margin-top: 4px; margin-bottom: var(--space-2); text-transform: capitalize; }
.exp-desc { font-size: 14px; color: var(--neutral-600); line-height: 1.5; white-space: pre-wrap; }

.topics-list { display: flex; flex-wrap: wrap; gap: 8px; list-style: none; padding: 0; margin: 0; }
.side-column { display: flex; flex-direction: column; gap: var(--space-6); }
.facts { display: flex; flex-direction: column; gap: var(--space-3); margin: 0; }
.facts__row { display: flex; justify-content: space-between; gap: var(--space-4); font-size: var(--text-sm); }
.facts__row dt { color: var(--neutral-600); }
.facts__row dd { margin: 0; font-weight: 600; color: var(--neutral-900); text-align: right; }
.how-it-works { padding: var(--space-5); border-radius: var(--radius-xl); background: var(--neutral-50); }
.steps { list-style: decimal; margin: 0; padding-left: 1.25rem; display: flex; flex-direction: column; gap: var(--space-3); font-size: var(--text-sm); color: var(--neutral-700); line-height: 1.5; }
.steps__note { margin-top: var(--space-4); font-size: var(--text-xs); color: var(--neutral-600); }
.topic-tag { background: var(--green-50); color: var(--green-700); padding: 6px 14px; border-radius: var(--radius-full); font-size: 13px; font-weight: 600; }

@media (max-width: 768px) {
  .profile-header-content { flex-direction: column; align-items: center; text-align: center; margin-top: -70px; }
  .header-actions { justify-content: center; }
  .profile-body { grid-template-columns: 1fr; }
}
</style>
