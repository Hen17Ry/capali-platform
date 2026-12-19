<template>
  <div class="profile-page">
    <div v-if="requireCompletion" class="alert-box alert-box--warning mb-6" role="status">
      <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" /><line x1="12" y1="9" x2="12" y2="13" /><line x1="12" y1="17" x2="12.01" y2="17" /></svg>
      <div>
        <h2 class="alert-box__title">{{ $t('account.completion.title') }}</h2>
        <p>{{ isMentor ? $t('account.completion.mentor') : $t('account.completion.member') }}</p>
      </div>
    </div>

    <form class="profile-form" novalidate @submit.prevent="saveProfile">
      <!-- Identité -->
      <section class="form-section" aria-labelledby="identity-title">
        <h2 id="identity-title" class="section-title">{{ $t('account.identity.title') }}</h2>
        <div class="section-body">
          <AccountAvatarField v-model="form.avatarUrl" :name="form.name" :can-upload="emailVerified" />

          <div class="form-grid mt-4">
            <div class="form-group">
              <label for="profile-name" class="form-label">{{ $t('account.identity.name') }}</label>
              <input id="profile-name" v-model="form.name" type="text" class="form-input" autocomplete="name" required maxlength="100">
            </div>
            <div class="form-group">
              <label for="profile-email" class="form-label">{{ $t('account.identity.email') }}</label>
              <input id="profile-email" :value="email" type="email" class="form-input" disabled aria-describedby="profile-email-hint">
              <p id="profile-email-hint" class="help-text">{{ $t('account.identity.email_hint') }}</p>
            </div>
            <div class="form-group">
              <label for="profile-cityCurrentFr" class="form-label">{{ $t('account.identity.city') }}</label>
              <input id="profile-cityCurrentFr" v-model="form.cityCurrentFr" type="text" class="form-input" :placeholder="$t('account.identity.city_placeholder')" maxlength="100">
            </div>
            <div class="form-group">
              <label class="form-label" for="profile-country">{{ $t('account.identity.country') }}</label>
              <input id="profile-country" v-model="form.countryOrigin" type="text" class="form-input" maxlength="100" :placeholder="$t('account.identity.country_placeholder')">
            </div>
            <div class="form-group">
              <label class="form-label" for="profile-domain">{{ $t('account.identity.domain') }}</label>
              <input id="profile-domain" v-model="form.domain" type="text" class="form-input" maxlength="100" :placeholder="$t('account.identity.domain_placeholder')">
            </div>
            <div class="form-group">
              <label class="form-label" for="profile-whatsapp">{{ $t('account.identity.whatsapp') }}</label>
              <input id="profile-whatsapp" v-model="form.whatsapp" type="tel" class="form-input" inputmode="tel" autocomplete="tel" placeholder="+33 6 12 34 56 78" aria-describedby="profile-whatsapp-hint">
              <p id="profile-whatsapp-hint" class="help-text">{{ $t('account.identity.whatsapp_hint') }}</p>
            </div>
          </div>

          <div class="form-group mt-4">
            <label class="form-label" for="profile-bio">{{ $t('account.identity.bio') }}</label>
            <textarea id="profile-bio" v-model="form.bio" class="form-textarea" rows="2" maxlength="280" aria-describedby="profile-bio-count" />
            <p id="profile-bio-count" class="help-text">{{ $t('account.identity.bio_count', { n: form.bio.length }) }}</p>
          </div>
        </div>
      </section>

      <!-- Mentor : activité (pause, capacité, disponibilités) -->
      <section v-if="isMentor" class="form-section" aria-labelledby="mentoring-title">
        <h2 id="mentoring-title" class="section-title">{{ $t('account.mentor_settings.title') }}</h2>
        <div class="section-body">
          <div v-if="review" class="review" :class="`review--${review.status}`" role="status">
            <p>{{ $t(`account.mentor_settings.review.${review.status}`) }}</p>
            <p v-if="review.note && review.status !== 'validated'"><strong>{{ $t('account.mentor_settings.review.team_note') }}</strong> {{ review.note }}</p>
          </div>
          <label class="checkbox-label">
            <input v-model="form.isPaused" type="checkbox" aria-describedby="pause-hint">
            {{ $t('account.mentor_settings.pause') }}
          </label>
          <p id="pause-hint" class="help-text">{{ $t('account.mentor_settings.pause_hint') }}</p>
          <div class="form-grid mt-4">
            <div class="form-group">
              <label for="profile-maxMentees" class="form-label">{{ $t('account.mentor_settings.capacity') }}</label>
              <select id="profile-maxMentees" v-model.number="form.maxMentees" class="form-input" aria-describedby="capacity-hint">
                <option v-for="count in [1, 2, 3]" :key="count" :value="count">{{ count }}</option>
              </select>
              <p id="capacity-hint" class="help-text">{{ $t('account.mentor_settings.capacity_hint') }}</p>
            </div>
            <div class="form-group">
              <label for="profile-hours" class="form-label">{{ $t('account.mentor_settings.hours') }}</label>
              <input id="profile-hours" v-model.number="form.availableHoursMonth" type="number" min="1" max="40" inputmode="numeric" class="form-input">
            </div>
            <div class="form-group">
              <label for="profile-cityInFrance" class="form-label">{{ $t('account.mentor_settings.city') }}</label>
              <input id="profile-cityInFrance" v-model="form.cityInFrance" type="text" class="form-input" maxlength="100">
            </div>
            <div class="form-group">
              <label for="profile-languages" class="form-label">{{ $t('account.mentor_settings.languages') }}</label>
              <input id="profile-languages" v-model="languagesInput" type="text" class="form-input">
            </div>
          </div>
          <fieldset class="form-group mt-4">
            <legend class="form-label">{{ $t('account.mentor_settings.formats') }}</legend>
            <div class="checkbox-group">
              <label class="checkbox-label"><input v-model="form.acceptsRemote" type="checkbox"> {{ $t('account.mentor_settings.remote') }}</label>
              <label class="checkbox-label"><input v-model="form.acceptsInperson" type="checkbox"> {{ $t('account.mentor_settings.inperson') }}</label>
            </div>
          </fieldset>
        </div>
      </section>

      <!-- Mentor : informations professionnelles et parcours -->
      <template v-if="isMentor">
        <section class="form-section" aria-labelledby="pro-title">
          <h2 id="pro-title" class="section-title">{{ $t('account.mentor.title') }}</h2>
          <div class="section-body">
            <div class="form-grid">
              <div class="form-group">
                <label for="profile-currentProfession" class="form-label">{{ $t('account.mentor.profession') }} *</label>
                <input id="profile-currentProfession" v-model="form.currentProfession" type="text" class="form-input" :placeholder="$t('account.mentor.profession_placeholder')" required>
              </div>
              <div class="form-group">
                <label for="profile-linkedinUrl" class="form-label">{{ $t('account.mentor.linkedin') }}</label>
                <input id="profile-linkedinUrl" v-model="form.linkedinUrl" type="url" class="form-input" placeholder="https://www.linkedin.com/in/…">
              </div>
              <div class="form-group">
                <label for="profile-yearsExperience" class="form-label">{{ $t('account.mentor.years') }}</label>
                <input id="profile-yearsExperience" v-model.number="form.yearsExperience" type="number" min="0" max="70" inputmode="numeric" class="form-input">
              </div>
            </div>

            <fieldset class="form-group mt-4">
              <legend class="form-label">{{ $t('account.mentor.topics') }}</legend>
              <div class="checkbox-group">
                <label v-for="topic in MENTOR_TOPICS" :key="topic.value" class="checkbox-label"><input v-model="form.helpTopics" type="checkbox" :value="topic.value"> {{ topicLabel(topic.value) }}</label>
              </div>
            </fieldset>
            <div class="form-group mt-3">
              <label for="profile-topics-other" class="form-label">{{ $t('account.mentor.topics_other') }}</label>
              <input id="profile-topics-other" v-model="otherTopicsInput" type="text" class="form-input">
            </div>

            <div class="form-group mt-4">
              <label for="profile-presentation-mentor" class="form-label">{{ $t('account.mentor.about') }} *</label>
              <p id="profile-presentation-mentor-help" class="help-text">{{ $t('account.mentor.about_help') }}</p>
              <textarea id="profile-presentation-mentor" v-model="form.presentation" class="form-textarea" rows="5" maxlength="3000" required aria-describedby="profile-presentation-mentor-help" />
            </div>
          </div>
        </section>

        <section class="form-section" aria-labelledby="experiences-title">
          <div class="section-header-flex">
            <h2 id="experiences-title" class="section-title mb-0">{{ $t('account.mentor.experiences') }} *</h2>
            <button type="button" class="btn btn--outline btn--sm" @click="addExperience">{{ $t('account.mentor.add_experience') }}</button>
          </div>
          <div class="section-body">
            <p v-if="form.experiences.length === 0" class="help-text italic text-center py-4">{{ $t('account.mentor.no_experience') }}</p>
            <fieldset v-for="(exp, idx) in form.experiences" :key="idx" class="experience-card">
              <div class="experience-card__header">
                <legend class="experience-card__legend">{{ $t('account.mentor.experience_n', { n: idx + 1 }) }}</legend>
                <button type="button" class="btn-remove" @click="form.experiences.splice(idx, 1)">{{ $t('common.actions.delete') }}</button>
              </div>
              <div class="form-grid mt-3">
                <div class="form-group">
                  <label :for="`exp-title-${idx}`" class="form-label">{{ $t('account.mentor.exp_title') }} *</label>
                  <input :id="`exp-title-${idx}`" v-model="exp.title" type="text" class="form-input" required>
                </div>
                <div class="form-group">
                  <label :for="`exp-company-${idx}`" class="form-label">{{ $t('account.mentor.exp_company') }} *</label>
                  <input :id="`exp-company-${idx}`" v-model="exp.company" type="text" class="form-input" required>
                </div>
              </div>
              <div class="form-grid mt-3">
                <div class="form-group">
                  <label :for="`exp-start-${idx}`" class="form-label">{{ $t('account.mentor.exp_start') }} *</label>
                  <input :id="`exp-start-${idx}`" v-model="exp.startDate" type="month" class="form-input" required>
                </div>
                <div class="form-group">
                  <label :for="`exp-end-${idx}`" class="form-label">{{ $t('account.mentor.exp_end') }}</label>
                  <input :id="`exp-end-${idx}`" v-model="exp.endDate" type="month" class="form-input" :disabled="exp.current">
                  <label class="checkbox-label mt-2">
                    <input v-model="exp.current" type="checkbox" @change="exp.current && (exp.endDate = '')">
                    {{ $t('account.mentor.exp_current') }}
                  </label>
                </div>
              </div>
              <div class="form-group mt-3">
                <label :for="`exp-description-${idx}`" class="form-label">{{ $t('account.mentor.exp_description') }} ({{ $t('common.states.optional') }})</label>
                <textarea :id="`exp-description-${idx}`" v-model="exp.description" class="form-textarea" rows="2" maxlength="2000" />
              </div>
            </fieldset>
          </div>
        </section>
      </template>

      <!-- Membre : projet d'études ou d'installation -->
      <section v-else-if="status" class="form-section" aria-labelledby="student-title">
        <h2 id="student-title" class="section-title">{{ $t('account.student.title') }}</h2>
        <div class="section-body">
          <div class="form-grid">
            <div class="form-group">
              <label for="profile-educationLevel" class="form-label">{{ $t('account.student.level') }} *</label>
              <select id="profile-educationLevel" v-model="form.educationLevel" class="form-input" required>
                <option value="" disabled>{{ $t('account.student.level_choose') }}</option>
                <option v-for="level in EDUCATION_LEVELS" :key="level" :value="level">{{ $t(`account.student.levels.${level}`) }}</option>
              </select>
            </div>
            <div class="form-group">
              <label for="profile-schoolName" class="form-label">{{ $t('account.student.school') }}</label>
              <input id="profile-schoolName" v-model="form.schoolName" type="text" class="form-input" :placeholder="$t('account.student.school_placeholder')">
            </div>
            <div class="form-group">
              <label for="profile-arrivalDate" class="form-label">{{ $t('account.student.arrival') }} *</label>
              <input id="profile-arrivalDate" v-model="form.arrivalDate" type="month" class="form-input" required>
            </div>
            <div class="form-group">
              <label for="profile-targetedCities" class="form-label">{{ $t('account.student.cities') }}</label>
              <input id="profile-targetedCities" v-model="targetedCitiesInput" type="text" class="form-input" :placeholder="$t('account.student.cities_placeholder')">
            </div>
          </div>
          <fieldset class="form-group mt-4">
            <legend class="form-label">{{ $t('account.student.needs') }} *</legend>
            <div class="checkbox-group">
              <label v-for="topic in MENTOR_TOPICS" :key="topic.value" class="checkbox-label"><input v-model="form.needsHelp" type="checkbox" :value="topic.value"> {{ topicLabel(topic.value) }}</label>
            </div>
          </fieldset>
          <div class="form-group mt-4">
            <label for="profile-presentation-student" class="form-label">{{ $t('account.student.about') }} *</label>
            <p id="profile-presentation-student-help" class="help-text">{{ $t('account.student.about_help') }}</p>
            <textarea id="profile-presentation-student" v-model="form.presentation" class="form-textarea" rows="4" maxlength="3000" required aria-describedby="profile-presentation-student-help" />
          </div>
        </div>
      </section>

      <!-- Préférences -->
      <section class="form-section" aria-labelledby="preferences-title">
        <h2 id="preferences-title" class="section-title">{{ $t('account.preferences.title') }}</h2>
        <div class="section-body">
          <label class="checkbox-label"><input v-model="form.notifInApp" type="checkbox"> {{ $t('account.preferences.in_app') }}</label>
          <label class="checkbox-label mt-3"><input v-model="form.notifEmail" type="checkbox" aria-describedby="email-pref-hint"> {{ $t('account.preferences.email') }}</label>
          <p id="email-pref-hint" class="help-text">{{ $t('account.preferences.email_hint') }}</p>
          <div class="form-group mt-4 language-field">
            <label for="profile-locale" class="form-label">{{ $t('account.preferences.language') }}</label>
            <select id="profile-locale" v-model="form.locale" class="form-input">
              <option value="fr">Français</option>
              <option value="en">English</option>
            </select>
          </div>
        </div>
      </section>

      <p v-if="saveMessage" class="save-message" :class="{ 'save-message--error': saveFailed }" role="status" aria-live="polite">{{ saveMessage }}</p>
      <div class="form-actions">
        <button type="submit" class="btn btn--primary btn--lg" :disabled="isSaving" :aria-busy="isSaving">
          {{ isSaving ? $t('common.actions.saving') : $t('account.save') }}
        </button>
      </div>
    </form>

    <AccountPasswordSection :has-password="hasPassword" :email="email" />
    <AccountExternalAccounts :google="google" :available="googleAvailable" :has-password="hasPassword" @changed="refresh" />

    <!-- Données personnelles (RGPD) -->
    <section class="form-section data-section" aria-labelledby="data-title">
      <h2 id="data-title" class="section-title">{{ $t('account.data.title') }}</h2>
      <div class="section-body data-section__body">
        <div class="data-row">
          <div>
            <h3 class="data-row__title">{{ $t('account.data.export') }}</h3>
            <p class="help-text">{{ $t('account.data.export_hint') }}</p>
          </div>
          <a href="/api/user/export" class="btn btn--outline btn--sm" download>{{ $t('account.data.export_button') }}</a>
        </div>
        <div class="data-row data-row--danger">
          <div>
            <h3 class="data-row__title">{{ $t('account.data.delete') }}</h3>
            <p class="help-text">{{ $t('account.data.delete_hint') }}</p>
          </div>
          <button type="button" class="btn btn--danger btn--sm" @click="openDeleteModal">{{ $t('account.data.delete') }}</button>
        </div>
      </div>
    </section>

    <UiBaseModal v-model="showDeleteModal" :title="$t('account.data.delete_title')">
      <form id="delete-account-form" class="delete-form" @submit.prevent="deleteAccount">
        <p><strong>{{ $t('account.data.delete_intro') }}</strong></p>
        <ul class="delete-form__list">
          <li v-for="item in ['profile', 'mentorships', 'forum', 'payments']" :key="item">{{ $t(`account.data.delete_items.${item}`) }}</li>
        </ul>
        <p class="help-text"><a href="/api/user/export" download>{{ $t('account.data.delete_export_first') }}</a></p>
        <div v-if="hasPassword" class="form-group mt-4">
          <label class="form-label" for="delete-password">{{ $t('account.data.delete_password') }}</label>
          <input id="delete-password" v-model="deleteForm.password" type="password" class="form-input" autocomplete="current-password" required>
        </div>
        <p v-else class="help-text mt-4">{{ $t('account.data.delete_google') }}</p>
        <div class="form-group mt-3">
          <label class="form-label" for="delete-confirmation">{{ $t('account.data.delete_type', { word: deleteWord }) }}</label>
          <input id="delete-confirmation" v-model="deleteForm.confirmation" type="text" class="form-input" autocomplete="off" autocapitalize="characters" required>
        </div>
        <p v-if="deleteError" class="delete-form__error" role="alert">{{ deleteError }}</p>
      </form>
      <template #footer>
        <button type="button" class="btn btn--outline" @click="showDeleteModal = false">{{ $t('common.actions.cancel') }}</button>
        <button type="submit" form="delete-account-form" class="btn btn--danger" :disabled="!canDelete || deleting">
          {{ deleting ? $t('account.data.deleting') : $t('account.data.delete_submit') }}
        </button>
      </template>
    </UiBaseModal>
  </div>
</template>

<script setup lang="ts">
definePageMeta({ layout: 'dashboard', titleKey: 'account.title' })
const { t, setLocale } = useI18n()
useSeoMeta({ title: () => t('account.title') })
const route = useRoute()
const localePath = useLocalePath()
const { forgetSession, fetchSession } = useAuth()
const { topicLabel } = useLabels()

const EDUCATION_LEVELS = ['Baccalauréat', 'Licence', 'Master', 'Doctorat', 'Autre'] as const
// Anciennes valeurs enregistrées en toutes lettres (avant les codes de sujets) : cochées sous le bon sujet.
const LEGACY_NEEDS: Record<string, string> = { Logement: 'logement', Études: 'etudes', Emploi: 'emploi', Administratif: 'administratif', Intégration: 'integration' }
const KNOWN_TOPICS = new Set<string>(MENTOR_TOPICS.map(topic => topic.value))

interface Experience { title: string, company: string, startDate: string, endDate: string, current: boolean, description: string }
interface ProfileResponse {
  name: string | null
  email: string
  status: string
  avatarUrl: string | null
  cityCurrentFr: string | null
  countryOrigin: string | null
  domain: string | null
  bio: string | null
  whatsapp: string | null
  notifEmail: boolean
  notifInApp: boolean
  locale: 'fr' | 'en'
  emailVerified: boolean
  hasPassword: boolean
  externalAccounts: { google: { email: string | null, linkedAt: string } | null, googleAvailable: boolean }
  mentorProfile: Record<string, any> | null
  studentProfile: Record<string, any> | null
}

const requireCompletion = computed(() => route.query.require_completion === '1')
const isSaving = ref(false)
const saveMessage = ref('')
const saveFailed = ref(false)
const languagesInput = ref('')
const otherTopicsInput = ref('')
const targetedCitiesInput = ref('')

const form = reactive({
  name: '',
  avatarUrl: '',
  cityCurrentFr: '',
  countryOrigin: '',
  domain: '',
  bio: '',
  whatsapp: '',
  notifEmail: true,
  notifInApp: true,
  locale: 'fr' as 'fr' | 'en',
  // Mentor
  currentProfession: '',
  presentation: '',
  linkedinUrl: '',
  yearsExperience: 0,
  helpTopics: [] as string[],
  experiences: [] as Experience[],
  isPaused: false,
  maxMentees: 2,
  availableHoursMonth: 4,
  acceptsRemote: true,
  acceptsInperson: false,
  cityInFrance: '',
  // Membre
  educationLevel: '',
  targetedCities: [] as string[],
  needsHelp: [] as string[],
  arrivalDate: '',
  schoolName: '',
})

const { data: response, refresh } = await useFetch<{ data: ProfileResponse }>('/api/user/profile')
const profile = computed(() => response.value?.data ?? null)
const status = computed(() => profile.value?.status ?? '')
const isMentor = computed(() => status.value === 'mentor')
const email = computed(() => profile.value?.email ?? '')
const emailVerified = computed(() => profile.value?.emailVerified === true)
const hasPassword = computed(() => profile.value?.hasPassword !== false)
const google = computed(() => profile.value?.externalAccounts.google ?? null)
const googleAvailable = computed(() => profile.value?.externalAccounts.googleAvailable === true)
const review = computed(() => {
  const mentor = profile.value?.mentorProfile
  return mentor ? { status: String(mentor.reviewStatus ?? 'pending'), note: mentor.reviewNote as string | null } : null
})

function load(data: ProfileResponse) {
  Object.assign(form, {
    name: data.name ?? '',
    avatarUrl: data.avatarUrl ?? '',
    cityCurrentFr: data.cityCurrentFr ?? '',
    countryOrigin: data.countryOrigin ?? '',
    domain: data.domain ?? '',
    bio: data.bio ?? '',
    whatsapp: data.whatsapp ?? '',
    notifEmail: data.notifEmail !== false,
    notifInApp: data.notifInApp !== false,
    locale: data.locale === 'en' ? 'en' : 'fr',
  })
  const mentor = data.mentorProfile
  if (mentor) {
    const topics: string[] = mentor.helpTopics ?? []
    Object.assign(form, {
      currentProfession: mentor.currentProfession ?? '',
      presentation: mentor.presentation ?? '',
      linkedinUrl: mentor.linkedinUrl ?? '',
      yearsExperience: mentor.yearsExperience ?? 0,
      helpTopics: topics.filter(topic => KNOWN_TOPICS.has(topic)),
      experiences: mentor.experiences ?? [],
      isPaused: Boolean(mentor.isPaused),
      maxMentees: mentor.maxMentees ?? 2,
      availableHoursMonth: mentor.availableHoursMonth ?? 4,
      acceptsRemote: mentor.acceptsRemote !== false,
      acceptsInperson: Boolean(mentor.acceptsInperson),
      cityInFrance: mentor.cityInFrance ?? '',
    })
    otherTopicsInput.value = topics.filter(topic => !KNOWN_TOPICS.has(topic)).join(', ')
    languagesInput.value = (mentor.languages ?? []).join(', ')
  }
  const student = data.studentProfile
  if (student) {
    Object.assign(form, {
      educationLevel: student.educationLevel ?? '',
      needsHelp: [...new Set<string>((student.needsHelp ?? []).map((need: string) => LEGACY_NEEDS[need] ?? need))],
      arrivalDate: student.arrivalDate ?? '',
      schoolName: student.schoolName ?? '',
      presentation: student.presentation ?? form.presentation,
    })
    targetedCitiesInput.value = (student.targetedCities ?? []).join(', ')
  }
}
watch(profile, data => data && load(data), { immediate: true })

const splitList = (value: string) => [...new Set(value.split(',').map(item => item.trim()).filter(Boolean))]

function addExperience() {
  form.experiences.unshift({ title: '', company: '', startDate: '', endDate: '', current: false, description: '' })
}

async function saveProfile() {
  saveMessage.value = ''
  saveFailed.value = false
  if (isMentor.value && form.experiences.length === 0) {
    saveFailed.value = true
    saveMessage.value = t('account.mentor.experience_required')
    return
  }
  if (isMentor.value && !form.acceptsRemote && !form.acceptsInperson) {
    saveFailed.value = true
    saveMessage.value = t('account.mentor_settings.formats_required')
    return
  }
  isSaving.value = true
  try {
    const mentorFields = isMentor.value
      ? {
          currentProfession: form.currentProfession,
          presentation: form.presentation,
          linkedinUrl: form.linkedinUrl,
          yearsExperience: form.yearsExperience,
          helpTopics: [...form.helpTopics, ...splitList(otherTopicsInput.value)],
          experiences: form.experiences,
          isPaused: form.isPaused,
          maxMentees: form.maxMentees,
          availableHoursMonth: form.availableHoursMonth,
          acceptsRemote: form.acceptsRemote,
          acceptsInperson: form.acceptsInperson,
          cityInFrance: form.cityInFrance,
          languages: splitList(languagesInput.value),
        }
      : {
          educationLevel: form.educationLevel,
          targetedCities: splitList(targetedCitiesInput.value),
          needsHelp: form.needsHelp,
          arrivalDate: form.arrivalDate,
          schoolName: form.schoolName,
          presentation: form.presentation,
        }
    await $fetch('/api/user/profile', {
      method: 'PATCH',
      body: {
        name: form.name,
        avatarUrl: form.avatarUrl,
        cityCurrentFr: form.cityCurrentFr,
        countryOrigin: form.countryOrigin,
        domain: form.domain,
        bio: form.bio,
        whatsapp: form.whatsapp.trim(),
        notifEmail: form.notifEmail,
        notifInApp: form.notifInApp,
        locale: form.locale,
        ...mentorFields,
      },
    })
    await Promise.all([refresh(), fetchSession()])
    if (form.locale !== useNuxtApp().$i18n.locale.value) await setLocale(form.locale)
    if (requireCompletion.value) return navigateTo(localePath('/dashboard'))
    saveMessage.value = t('account.saved')
  }
  catch (failure) {
    saveFailed.value = true
    saveMessage.value = apiErrorMessage(failure, t('account.save_failed'))
  }
  finally {
    isSaving.value = false
  }
}

// ─── Suppression du compte (double confirmation : mot saisi + mot de passe, ou connexion Google récente) ───
const showDeleteModal = ref(false)
const deleting = ref(false)
const deleteError = ref('')
const deleteForm = reactive({ password: '', confirmation: '' })
const deleteWord = computed(() => t('account.data.delete_word'))
const canDelete = computed(() => deleteForm.confirmation.trim().toUpperCase() === deleteWord.value && (!hasPassword.value || deleteForm.password.length > 0))

function openDeleteModal() {
  deleteForm.password = ''
  deleteForm.confirmation = ''
  deleteError.value = ''
  showDeleteModal.value = true
}

async function deleteAccount() {
  if (!canDelete.value) return
  deleting.value = true
  deleteError.value = ''
  try {
    await $fetch('/api/user/delete-account', { method: 'POST', body: { ...deleteForm, confirmation: deleteForm.confirmation.trim().toUpperCase() } })
    showDeleteModal.value = false
    forgetSession()
    await navigateTo(localePath('/account-deleted'))
  }
  catch (failure) {
    deleteError.value = apiErrorMessage(failure, t('account.data.delete_failed'))
  }
  finally {
    deleting.value = false
  }
}
</script>

<style scoped>
.mb-6 { margin-bottom: var(--space-6); }
.mt-4 { margin-top: var(--space-4); }
.mt-3 { margin-top: var(--space-3); }
.mt-2 { margin-top: var(--space-2); }
.mb-0 { margin-bottom: 0 !important; }
.italic { font-style: italic; }
.text-center { text-align: center; }
.py-4 { padding-top: var(--space-4); padding-bottom: var(--space-4); }

.alert-box {
  display: flex;
  gap: var(--space-4);
  padding: var(--space-5);
  border-radius: var(--radius-xl);
  background: white;
}
.alert-box--warning {
  background: #fffbeb;
  border: 1px solid #fcd34d;
  color: #92400e;
}
.alert-box svg { flex-shrink: 0; color: #d97706; }
.alert-box__title { font-size: var(--text-base); font-weight: 700; margin-bottom: var(--space-1); }

.form-section {
  background: white;
  border-radius: var(--radius-2xl);
  border: 1px solid var(--neutral-200);
  margin-bottom: var(--space-8);
  overflow: hidden;
  box-shadow: 0 4px 12px rgba(0,0,0,0.02);
}

.section-title {
  padding: var(--space-5) var(--space-6);
  border-bottom: 1px solid var(--neutral-100);
  font-family: var(--font-serif);
  font-size: var(--text-lg);
  font-weight: 700;
  color: var(--neutral-900);
  background: var(--neutral-50);
}

.section-header-flex {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding-right: var(--space-6);
  background: var(--neutral-50);
  border-bottom: 1px solid var(--neutral-100);
}

.section-body {
  padding: var(--space-6);
}

.review { padding: var(--space-4); border-radius: var(--radius-lg); font-size: var(--text-sm); line-height: 1.5; margin-bottom: var(--space-4); background: var(--neutral-50); color: var(--neutral-800); display: flex; flex-direction: column; gap: var(--space-2); }
.review--validated { background: var(--green-50); color: var(--green-800); }
.review--refused { background: var(--red-50); color: var(--red-700); }
.review--info_requested, .review--pending { background: var(--gold-50); color: var(--gold-800); }
.save-message { margin-top: var(--space-4); padding: var(--space-3) var(--space-4); border-radius: var(--radius-md); background: var(--green-50); color: var(--green-800); font-size: var(--text-sm); }
.save-message--error { background: var(--red-50); color: var(--red-700); }
.language-field { max-width: 280px; }
.experience-card__legend { font-size: var(--text-sm); font-weight: 700; color: var(--neutral-900); padding: 0; }
fieldset.form-group, fieldset.experience-card { min-width: 0; }
fieldset.form-group { border: 0; padding: 0; margin-left: 0; margin-right: 0; }
.avatar-upload {
  display: flex;
  align-items: center;
  gap: var(--space-6);
  margin-bottom: var(--space-6);
}

.avatar-preview {
  width: 80px;
  height: 80px;
  border-radius: 50%;
  object-fit: cover;
  border: 2px solid var(--neutral-200);
}

.avatar-placeholder {
  width: 80px;
  height: 80px;
  border-radius: 50%;
  background: var(--green-100);
  color: var(--green-700);
  font-size: 32px;
  font-weight: 700;
  display: flex;
  align-items: center;
  justify-content: center;
  text-transform: uppercase;
}

.hidden-input { display: none; }

.form-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: var(--space-5);
}

.form-group { display: flex; flex-direction: column; gap: var(--space-2); }
.form-label { font-size: var(--text-sm); font-weight: 600; color: var(--neutral-700); }
.form-input, .form-textarea {
  width: 100%; padding: var(--space-3); font-size: var(--text-sm);
  border: 1px solid var(--color-border-input); border-radius: var(--radius-md);
  font-family: var(--font-sans); transition: border-color 0.2s;
}
.form-input:focus, .form-textarea:focus { outline: var(--focus-ring);
  outline-offset: 1px; border-color: var(--green-400); box-shadow: 0 0 0 3px rgba(27,107,58,0.1); }
.form-textarea { resize: vertical; }
.form-input:disabled { background: var(--neutral-50); color: var(--neutral-500); }

.help-text { font-size: 12px; color: var(--neutral-500); }

.checkbox-label {
  display: flex; align-items: center; gap: 8px; font-size: 13px; color: var(--neutral-700); cursor: pointer;
}

.tags-container { display: flex; flex-wrap: wrap; gap: 8px; }
.tag {
  background: var(--neutral-100); color: var(--neutral-700); font-size: 12px; font-weight: 500;
  padding: 4px 10px; border-radius: var(--radius-full); display: flex; align-items: center; gap: 6px;
}
.tag button { border: none; background: none; color: var(--neutral-500); cursor: pointer; font-size: 14px; display: flex; align-items: center; justify-content: center; padding: 0; }
.tag button:hover { color: var(--red-500); }

/* Experience Cards */
.experience-card {
  background: var(--neutral-0); border: 1px solid var(--neutral-200); border-radius: var(--radius-xl);
  padding: var(--space-5); margin-bottom: var(--space-4); position: relative;
}
.experience-card__header { display: flex; justify-content: space-between; align-items: center; margin-bottom: var(--space-2); padding-bottom: var(--space-3); border-bottom: 1px dashed var(--neutral-200); }
.experience-card__header h4 { font-size: var(--text-sm); font-weight: 700; color: var(--neutral-900); }
.btn-remove { font-size: 12px; color: var(--red-500); border: none; background: none; cursor: pointer; }
.btn-remove:hover { text-decoration: underline; }

.form-actions { display: flex; justify-content: flex-end; margin-top: var(--space-8); }

/* Données personnelles */
.data-section { margin-top: var(--space-10); }
.data-section__body { display: flex; flex-direction: column; gap: var(--space-5); }
.data-row { display: flex; align-items: center; justify-content: space-between; gap: var(--space-4); flex-wrap: wrap; }
.data-row > div { flex: 1 1 280px; }
.data-row--danger { padding-top: var(--space-5); border-top: 1px solid var(--neutral-100); }
.data-row__title { font-size: var(--text-sm); font-weight: 700; color: var(--neutral-900); margin-bottom: var(--space-1); }
.btn--danger { background: var(--red-600); color: var(--neutral-0); border: 1px solid var(--red-600); }
.btn--danger:hover:not(:disabled) { background: var(--red-700); border-color: var(--red-700); }
.btn--danger:disabled { opacity: 0.5; cursor: not-allowed; }
.delete-form { font-size: var(--text-sm); color: var(--neutral-700); line-height: 1.5; }
.delete-form__list { margin: var(--space-2) 0 var(--space-3); padding-left: 1.25rem; list-style: disc; }
.delete-form__list li { margin-bottom: var(--space-1); }
.delete-form__error { margin-top: var(--space-3); color: var(--red-600); font-weight: 600; }

@media (max-width: 768px) {
  .form-grid { grid-template-columns: 1fr; }
}
</style>
