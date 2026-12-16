<template>
  <div class="mentor-profile-page container">
    <div class="back-link">
      <NuxtLink to="/mentors" class="btn btn--outline btn--sm">
        &larr; Retour à la liste des mentors
      </NuxtLink>
    </div>

    <UiSkeletonList v-if="pending" variant="rows" :count="2" label="Chargement du profil…" />
    
    <div v-else-if="!mentor" class="error">
      Ce mentor n'existe pas ou n'est plus disponible.
    </div>

    <div v-else class="profile-container">
      <!-- Header Section -->
      <div class="profile-header">
        <div class="profile-cover"/>
        <div class="profile-header-content">
          <div class="header-top-row">
            <div class="avatar-wrapper">
              <img v-if="mentor.avatarUrl" :src="mentor.avatarUrl" :alt="mentor.name" class="avatar" >
              <div v-else class="avatar-placeholder">{{ mentor.name[0] }}</div>
            </div>
            <div class="header-actions">
              <button v-if="mentor.hasCapacity" class="btn btn--primary" :disabled="isRequesting" @click="handleMentorshipRequest">
                {{ isRequesting ? 'Demande en cours…' : 'Demander un mentorat' }}
              </button>
              <p v-else class="full-notice">Complet pour le moment</p>
              <a v-if="mentor.linkedinUrl" :href="mentor.linkedinUrl" target="_blank" rel="noopener noreferrer" class="btn btn--outline">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M16 8a6 6 0 0 1 6 6v7h-4v-7a2 2 0 0 0-2-2 2 2 0 0 0-2 2v7h-4v-7a6 6 0 0 1 6-6z"/><rect x="2" y="9" width="4" height="12"/><circle cx="4" cy="4" r="2"/></svg>
                LinkedIn
              </a>
            </div>
          </div>
          
          <div class="header-info">
            <h1 class="mentor-name">{{ mentor.name }}</h1>
            <p class="profession">{{ mentor.currentProfession }}</p>
            
            <div class="mentor-badges mt-3">
              <span class="badge" :class="mentor.hasCapacity ? 'badge--open' : 'badge--full'">
                {{ mentor.hasCapacity ? 'Accepte de nouveaux mentorés' : 'Complet' }}
              </span>
              <span v-if="mentor.yearsExperience" class="badge badge--experience">
                {{ mentor.yearsExperience }} {{ mentor.yearsExperience > 1 ? 'ans' : 'an' }} d'expérience
              </span>
              <span v-if="mentor.cityCurrentFr" class="badge badge--location">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/></svg>
                {{ mentor.cityCurrentFr }}
              </span>
              <span v-if="mentor.availableHoursMonth" class="badge badge--hours">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>
                {{ mentor.availableHoursMonth }} h / mois
              </span>
            </div>
          </div>
        </div>
      </div>

      <!-- Main Content -->
      <div class="profile-body">
        <div class="main-column">
          <section class="content-section">
            <h2 class="section-title">À propos</h2>
            <div class="presentation-text">
              {{ mentor.presentation || 'Aucune présentation fournie.' }}
            </div>
          </section>

          <section v-if="mentor.experiences?.length" class="content-section">
            <h2 class="section-title">Parcours professionnel</h2>
            <div class="timeline">
              <div v-for="(exp, idx) in mentor.experiences" :key="idx" class="timeline-item">
                <div class="timeline-marker"/>
                <div class="timeline-content">
                  <h3 class="exp-title">{{ exp.title }}</h3>
                  <p class="exp-company">{{ exp.company }}</p>
                  <p class="exp-dates">
                    {{ formatMonthYear(exp.startDate) }} - {{ exp.current ? "Aujourd'hui" : formatMonthYear(exp.endDate) }}
                  </p>
                  <p v-if="exp.description" class="exp-desc">{{ exp.description }}</p>
                </div>
              </div>
            </div>
          </section>
        </div>

        <div class="side-column">
          <section class="content-section">
            <h2 class="section-title">En pratique</h2>
            <dl class="facts">
              <div class="facts__row">
                <dt>Format</dt>
                <dd>{{ mentorModesLabel(mentor) }}</dd>
              </div>
              <div v-if="mentor.languages?.length" class="facts__row">
                <dt>Langues</dt>
                <dd>{{ mentor.languages.join(', ') }}</dd>
              </div>
              <div v-if="mentor.countryOrigin" class="facts__row">
                <dt>Pays d'origine</dt>
                <dd>{{ mentor.countryOrigin }}</dd>
              </div>
            </dl>
          </section>

          <section v-if="mentor.helpTopics?.length" class="content-section">
            <h2 class="section-title">Peut vous aider sur</h2>
            <ul class="topics-list">
              <li v-for="topic in mentor.helpTopics" :key="topic" class="topic-tag">
                {{ mentorTopicLabel(topic) }}
              </li>
            </ul>
          </section>

          <section class="content-section how-it-works">
            <h2 class="section-title">Comment ça marche</h2>
            <ol class="steps">
              <li>Présentez-vous en quelques lignes (100 caractères minimum).</li>
              <li>{{ mentor.name.split(' ')[0] }} répond sous 5 jours ouvrés&nbsp;; sans réponse, la demande est annulée.</li>
              <li>Si la demande est acceptée, la messagerie s'ouvre dans votre espace.</li>
            </ol>
            <p class="steps__note">Gratuit. Vous pouvez avoir jusqu'à deux mentors en même temps.</p>
          </section>
        </div>
      </div>
    </div>

    <!-- Modals -->
    <UiBaseModal v-model="showConfirmModal" title="Confirmer la demande">
      <p>Présentez-vous à <strong>{{ mentor?.name }}</strong> : votre situation, ce que vous attendez de l'accompagnement.</p>
      <label for="mentorship-message" class="form-label mt-2">Votre message *</label>
      <textarea
        id="mentorship-message"
        v-model="requestMessage"
        class="form-textarea"
        rows="6"
        maxlength="2000"
        aria-describedby="mentorship-message-hint"
        placeholder="Bonjour, je suis étudiant(e) en... J'arrive à... en septembre et j'aurais besoin d'aide pour..."
      />
      <p id="mentorship-message-hint" class="text-sm mt-2" :class="requestMessageValid ? 'text-neutral-500' : 'text-warning'">
        {{ requestMessage.trim().length }} / 100 caractères minimum
      </p>
      <template #footer>
        <button class="btn btn--outline" @click="showConfirmModal = false">Annuler</button>
        <button class="btn btn--primary" :disabled="!requestMessageValid" @click="confirmRequest">Envoyer la demande</button>
      </template>
    </UiBaseModal>

    <UiBaseModal v-model="showSuccessModal" title="Demande envoyée !">
      <p>Votre demande de mentorat a bien été envoyée à <strong>{{ mentor?.name }}</strong>.</p>
      <p class="text-sm mt-2 text-neutral-500">Vous pouvez suivre l'état de votre demande dans votre Espace personnel.</p>
      <template #footer>
        <button class="btn btn--primary" @click="goToDashboard">Aller à mon espace</button>
      </template>
    </UiBaseModal>

    <UiBaseModal v-model="showErrorModal" title="Oups, une erreur est survenue">
      <p>{{ errorMessage }}</p>
      <template #footer>
        <button class="btn btn--outline" @click="showErrorModal = false">Fermer</button>
      </template>
    </UiBaseModal>

  </div>
</template>

<script setup lang="ts">

const route = useRoute()
const router = useRouter()
const { isAuthenticated } = useAuth()

const { data: response, pending } = await useFetch<{ data: any }>(`/api/mentors/${route.params.id}`)
const mentor = computed(() => response.value?.data)
useSeoMeta({
  title: () => mentor.value?.name ? `${mentor.value.name}, mentor` : 'Profil mentor',
  description: () => mentor.value ? `${mentor.value.name}${mentor.value.currentProfession ? `, ${mentor.value.currentProfession}` : ''} : mentor bénévole CAP ALI.` : undefined,
})

const isRequesting = ref(false)
const showConfirmModal = ref(false)
// Cahier des charges §4.2 : message de présentation d'au moins 100 caractères.
const requestMessage = ref('')
const requestMessageValid = computed(() => requestMessage.value.trim().length >= 100)
const showSuccessModal = ref(false)
const showErrorModal = ref(false)
const errorMessage = ref('')

function formatMonthYear(val: string) {
  if (!val) return ''
  const parts = val.split('-')
  if (parts.length < 2) return val
  
  const year = parseInt(parts[0]!)
  const month = parseInt(parts[1]!)
  
  if (isNaN(year) || isNaN(month)) return val
  
  const date = new Date(year, month - 1)
  return date.toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' })
}

function handleMentorshipRequest() {
  if (!isAuthenticated.value) {
    // Redirect to register if not authenticated
    router.push({
      path: '/auth/register',
      query: { redirect: `/mentors/${route.params.id}?action=request_mentorship` }
    })
    return
  }
  // If authenticated, open confirm modal
  showConfirmModal.value = true
}

// Automatically trigger modal if they just registered
onMounted(() => {
  if (isAuthenticated.value && route.query.action === 'request_mentorship') {
    showConfirmModal.value = true
  }
})

async function confirmRequest() {
  if (!requestMessageValid.value) return
  showConfirmModal.value = false
  isRequesting.value = true
  try {
    await $fetch('/api/mentorships/request', {
      method: 'POST',
      body: { mentorId: mentor.value?.id, message: requestMessage.value.trim() }
    })
    showSuccessModal.value = true
  } catch (err: any) {
    errorMessage.value = err?.data?.message || 'Une erreur est survenue lors de la demande.'
    showErrorModal.value = true
  } finally {
    isRequesting.value = false
  }
}

function goToDashboard() {
  showSuccessModal.value = false
  router.push('/dashboard')
}
</script>

<style scoped>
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
