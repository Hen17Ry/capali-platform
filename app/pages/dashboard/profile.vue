<template>
  <div class="profile-page">
    <div v-if="requireCompletion" class="alert-box alert-box--warning mb-6" role="status">
      <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>
      <div>
        <h2 class="alert-box__title">Complétez votre profil pour commencer</h2>
        <p v-if="isMentor">Pour être visible des mentorés, renseignez votre profession, une présentation et votre parcours.</p>
        <p v-else>Pour être mis en relation avec un mentor, renseignez votre niveau d'études, votre date d'arrivée en France et une courte présentation.</p>
      </div>
    </div>

    <form class="profile-form" @submit.prevent="saveProfile">
      <!-- SECTION: Identité -->
      <div class="form-section">
        <h3 class="section-title">Identité & Photo de profil</h3>
        <div class="section-body">
          <div class="avatar-upload">
            <img v-if="form.avatarUrl" :src="form.avatarUrl" alt="Avatar" class="avatar-preview" >
            <div v-else class="avatar-placeholder">{{ form.name?.[0] }}</div>
            
            <div class="avatar-actions">
              <label class="btn btn--outline btn--sm" :class="{ 'is-loading': uploadingAvatar }">
                <input type="file" accept="image/*" class="hidden-input" @change="handleAvatarUpload" >
                {{ uploadingAvatar ? 'Upload en cours...' : 'Changer la photo' }}
              </label>
              <p class="help-text">Image recommandée : carré, max 2Mo.</p>
            </div>
          </div>

          <div class="form-grid">
            <div class="form-group">
              <label for="profile-name" class="form-label">Nom complet</label>
              <input id="profile-name" v-model="form.name" type="text" class="form-input" required >
            </div>
            <div class="form-group">
              <label for="profile-cityCurrentFr" class="form-label">Ville actuelle (France)</label>
              <input id="profile-cityCurrentFr" v-model="form.cityCurrentFr" type="text" class="form-input" placeholder="Ex: Paris" >
            </div>
            <div class="form-group">
              <label class="form-label" for="profile-country">Pays d'origine</label>
              <input id="profile-country" v-model="form.countryOrigin" type="text" class="form-input" maxlength="100" placeholder="Ex: Bénin" >
            </div>
            <div class="form-group">
              <label class="form-label" for="profile-domain">Domaine d'études ou d'activité</label>
              <input id="profile-domain" v-model="form.domain" type="text" class="form-input" maxlength="100" placeholder="Ex: Informatique, Santé…" >
            </div>
          </div>

          <div class="form-group mt-4">
            <label class="form-label" for="profile-bio">Bio courte</label>
            <textarea id="profile-bio" v-model="form.bio" class="form-textarea" rows="2" maxlength="280" aria-describedby="profile-bio-count" />
            <p id="profile-bio-count" class="help-text">{{ form.bio.length }}/280 caractères</p>
          </div>
        </div>
      </div>

      <!-- SECTION: Mentor -->
      <template v-if="isMentor">
        <div class="form-section">
          <h3 class="section-title">Informations Professionnelles</h3>
          <div class="section-body">
            <div class="form-grid">
              <div class="form-group">
                <label for="profile-currentProfession" class="form-label">Profession actuelle *</label>
                <input id="profile-currentProfession" v-model="form.currentProfession" type="text" class="form-input" placeholder="Ex: Développeur Senior, Chef de Projet..." required >
              </div>
              <div class="form-group">
                <label for="profile-linkedinUrl" class="form-label">Lien LinkedIn *</label>
                <input id="profile-linkedinUrl" v-model="form.linkedinUrl" type="url" class="form-input" placeholder="https://linkedin.com/in/..." required >
              </div>
              <div class="form-group">
                <label for="profile-yearsExperience" class="form-label">Années d'expérience *</label>
                <input id="profile-yearsExperience" v-model="form.yearsExperience" type="number" min="0" class="form-input" required >
              </div>
            </div>

            <div class="form-group mt-4">
              <label for="profile-topicsInput" class="form-label">Centres d'intérêt / Domaines d'expertise</label>
              <input
                id="profile-topicsInput"
                v-model="topicsInput" 
                type="text" 
                class="form-input" 
                placeholder="Ex: Tech, Management, Entrepreneuriat (séparés par des virgules)"
                @blur="parseTopics"
              >
              <div class="tags-container mt-2">
                <span v-for="(topic, idx) in form.helpTopics" :key="idx" class="tag">
                  {{ topic }}
                  <button type="button" @click="form.helpTopics.splice(idx, 1)">&times;</button>
                </span>
              </div>
            </div>
            
            <div class="form-group mt-4">
              <label for="profile-presentation-mentor" class="form-label">À propos de moi *</label>
              <p id="profile-presentation-mentor-help" class="help-text mb-2">Décrivez votre parcours, vos passions et ce que vous souhaitez apporter en tant que mentor.</p>
              <textarea id="profile-presentation-mentor" v-model="form.presentation" class="form-textarea" rows="5" required aria-describedby="profile-presentation-mentor-help"/>
            </div>
          </div>
        </div>

        <!-- SECTION: Parcours / CV -->
        <div class="form-section">
          <div class="section-header-flex">
            <h3 class="section-title mb-0">Parcours (Expériences) *</h3>
            <button type="button" class="btn btn--outline btn--sm" @click="addExperience">+ Ajouter une expérience</button>
          </div>
          <div class="section-body">
            <p v-if="form.experiences.length === 0" class="help-text italic text-center py-4">
              Aucune expérience ajoutée. Il est obligatoire d'en ajouter au moins une (la plus récente).
            </p>

            <div v-for="(exp, idx) in form.experiences" :key="idx" class="experience-card">
              <div class="experience-card__header">
                <h4>Expérience {{ idx + 1 }}</h4>
                <button type="button" class="btn-remove" @click="form.experiences.splice(idx, 1)">Supprimer</button>
              </div>
              
              <div class="form-grid mt-3">
                <div class="form-group">
                  <label :for="`profile-title-${idx}`" class="form-label">Titre du poste / Formation *</label>
                  <input :id="`profile-title-${idx}`" v-model="exp.title" type="text" class="form-input" required >
                </div>
                <div class="form-group">
                  <label :for="`profile-company-${idx}`" class="form-label">Entreprise / École *</label>
                  <input :id="`profile-company-${idx}`" v-model="exp.company" type="text" class="form-input" required >
                </div>
              </div>

              <div class="form-grid mt-3">
                <div class="form-group">
                  <label :for="`profile-startDate-${idx}`" class="form-label">Date de début *</label>
                  <input :id="`profile-startDate-${idx}`" v-model="exp.startDate" type="month" class="form-input" required >
                </div>
                <div class="form-group">
                  <label :for="`profile-endDate-${idx}`" class="form-label">Date de fin</label>
                  <input :id="`profile-endDate-${idx}`" v-model="exp.endDate" type="month" class="form-input" :disabled="exp.current" >
                  <label class="checkbox-label mt-2">
                    <input
                      v-model="exp.current"
                      type="checkbox"
                      @change="handleCurrentExperienceChange(exp)"
                    >
                    C'est mon poste actuel
                  </label>
                </div>
              </div>

              <div class="form-group mt-3">
                <label :for="`profile-description-${idx}`" class="form-label">Description (optionnel)</label>
                <textarea :id="`profile-description-${idx}`" v-model="exp.description" class="form-textarea" rows="2"/>
              </div>
            </div>
          </div>
        </div>
      </template>

      <!-- SECTION: Étudiant / Mentoré -->
      <template v-else-if="user?.status && user.status !== 'mentor'">
        <div class="form-section">
          <h3 class="section-title">Mon Projet d'Études / d'Installation</h3>
          <div class="section-body">
            <div class="form-grid">
              <div class="form-group">
                <label for="profile-educationLevel" class="form-label">Niveau d'études *</label>
                <select id="profile-educationLevel" v-model="form.educationLevel" class="form-input" required>
                  <option value="" disabled>Sélectionnez un niveau</option>
                  <option value="Baccalauréat">Baccalauréat / Lycée</option>
                  <option value="Licence">Licence / Bachelor</option>
                  <option value="Master">Master / Ingénieur</option>
                  <option value="Doctorat">Doctorat</option>
                  <option value="Autre">Autre</option>
                </select>
              </div>
              <div class="form-group">
                <label for="profile-schoolName" class="form-label">École ciblée ou actuelle</label>
                <input id="profile-schoolName" v-model="form.schoolName" type="text" class="form-input" placeholder="Ex: Sorbonne Université, INSA Lyon..." >
              </div>
              <div class="form-group">
                <label for="profile-arrivalDate" class="form-label">Date d'arrivée prévue ou réelle en France *</label>
                <input id="profile-arrivalDate" v-model="form.arrivalDate" type="month" class="form-input" required >
              </div>
              <div class="form-group">
                <label for="profile-targetedCitiesInput" class="form-label">Villes ciblées en France</label>
                <input
                  id="profile-targetedCitiesInput"
                  v-model="targetedCitiesInput" 
                  type="text" 
                  class="form-input" 
                  placeholder="Ex: Paris, Lyon, Toulouse (séparées par des virgules)"
                  @blur="parseTargetedCities"
                >
              </div>
            </div>

            <div class="form-group mt-4">
              <label class="form-label">Sur quels sujets avez-vous le plus besoin d'aide ? *</label>
              <div class="checkbox-group">
                <label class="checkbox-label"><input v-model="form.needsHelp" type="checkbox" value="Logement" > Logement</label>
                <label class="checkbox-label"><input v-model="form.needsHelp" type="checkbox" value="Études" > Études / Orientation</label>
                <label class="checkbox-label"><input v-model="form.needsHelp" type="checkbox" value="Emploi" > Emploi / Alternance</label>
                <label class="checkbox-label"><input v-model="form.needsHelp" type="checkbox" value="Administratif" > Démarches Administratives</label>
                <label class="checkbox-label"><input v-model="form.needsHelp" type="checkbox" value="Intégration" > Intégration sociale</label>
              </div>
            </div>

            <div class="form-group mt-4">
              <label for="profile-presentation-student" class="form-label">À propos de moi *</label>
              <p id="profile-presentation-student-help" class="help-text mb-2">Présentez-vous brièvement et expliquez vos objectifs. Cela aidera nos mentors à mieux vous accompagner.</p>
              <textarea id="profile-presentation-student" v-model="form.presentation" class="form-textarea" rows="4" required aria-describedby="profile-presentation-student-help"/>
            </div>
          </div>
        </div>
      </template>

      <!-- SECTION: Préférences -->
      <div class="form-section">
        <h3 class="section-title">Préférences d'email</h3>
        <div class="section-body">
          <label class="checkbox-label">
            <input v-model="form.notifEmail" type="checkbox" >
            Recevoir la newsletter, les nouvelles ressources, les nouveaux événements et les mentions sur le forum
          </label>
          <p class="help-text mt-2">Les emails liés à votre compte et à vos mentorats (demandes, réponses, sécurité) sont toujours envoyés.</p>
        </div>
      </div>

      <div class="form-actions">
        <button type="submit" class="btn btn--primary btn--lg" :disabled="isSaving" style="min-width: 200px">
          {{ isSaving ? 'Enregistrement...' : 'Enregistrer le profil' }}
        </button>
      </div>
    </form>

    <!-- SECTION: Données personnelles (RGPD) -->
    <section class="form-section data-section" aria-labelledby="data-title">
      <h3 id="data-title" class="section-title">Mes données personnelles</h3>
      <div class="section-body data-section__body">
        <div class="data-row">
          <div>
            <h4 class="data-row__title">Télécharger mes données</h4>
            <p class="help-text">Un fichier JSON avec votre profil, vos mentorats, vos messages, vos publications et vos inscriptions.</p>
          </div>
          <a href="/api/user/export" class="btn btn--outline btn--sm" download>Télécharger (JSON)</a>
        </div>
        <div class="data-row data-row--danger">
          <div>
            <h4 class="data-row__title">Supprimer mon compte</h4>
            <p class="help-text">Vos données personnelles seront effacées définitivement. Vos messages sur le forum resteront visibles, sans votre nom.</p>
          </div>
          <button type="button" class="btn btn--danger btn--sm" @click="openDeleteModal">Supprimer mon compte</button>
        </div>
      </div>
    </section>

    <UiBaseModal v-model="showDeleteModal" title="Supprimer définitivement votre compte ?">
      <form id="delete-account-form" class="delete-form" @submit.prevent="deleteAccount">
        <p>Cette action est <strong>irréversible</strong> :</p>
        <ul class="delete-form__list">
          <li>votre profil, vos préférences et vos demandes de mentorat en cours sont supprimés ;</li>
          <li>vos mentorats actifs sont clôturés ;</li>
          <li>vos publications sur le forum deviennent anonymes ;</li>
          <li>les paiements (dons, billets) sont conservés sans lien avec votre compte, comme la loi l'exige.</li>
        </ul>
        <p class="help-text">Pensez à <a href="/api/user/export" download>télécharger vos données</a> avant de continuer.</p>
        <div class="form-group mt-4">
          <label class="form-label" for="delete-password">Mot de passe</label>
          <input id="delete-password" v-model="deleteForm.password" type="password" class="form-input" autocomplete="current-password" required >
        </div>
        <div class="form-group mt-3">
          <label class="form-label" for="delete-confirmation">Pour confirmer, saisissez <strong>SUPPRIMER</strong></label>
          <input id="delete-confirmation" v-model="deleteForm.confirmation" type="text" class="form-input" autocomplete="off" autocapitalize="characters" required >
        </div>
        <p v-if="deleteError" class="delete-form__error" role="alert">{{ deleteError }}</p>
      </form>
      <template #footer>
        <button type="button" class="btn btn--outline" @click="showDeleteModal = false">Annuler</button>
        <button type="submit" form="delete-account-form" class="btn btn--danger" :disabled="!canDelete || deleting">
          {{ deleting ? 'Suppression…' : 'Supprimer définitivement' }}
        </button>
      </template>
    </UiBaseModal>

    <!-- Modals -->
    <UiBaseModal v-model="showValidationModal" title="Information manquante">
      <p>Veuillez ajouter au moins une expérience professionnelle (votre parcours).</p>
      <template #footer>
        <button class="btn btn--primary" @click="showValidationModal = false">Compris</button>
      </template>
    </UiBaseModal>

    <UiBaseModal v-model="showSuccessModal" title="Succès">
      <p>Votre profil a été mis à jour avec succès.</p>
      <template #footer>
        <button class="btn btn--primary" @click="showSuccessModal = false">Fermer</button>
      </template>
    </UiBaseModal>

    <UiBaseModal v-model="showErrorModal" title="Erreur">
      <p>{{ errorMessage }}</p>
      <template #footer>
        <button class="btn btn--outline" @click="showErrorModal = false">Fermer</button>
      </template>
    </UiBaseModal>
  </div>
</template>

<script setup lang="ts">
definePageMeta({ layout: 'dashboard', title: 'Mon Profil' } as any)
const route = useRoute()
const router = useRouter()
const { user, forgetSession } = useAuth()

const requireCompletion = computed(() => route.query.require_completion === '1')
const isMentor = computed(() => user.value?.status === 'mentor')

const isSaving = ref(false)
const uploadingAvatar = ref(false)
const topicsInput = ref('')
const targetedCitiesInput = ref('')

const showValidationModal = ref(false)
const showSuccessModal = ref(false)
const showErrorModal = ref(false)
const errorMessage = ref('')

const form = reactive({
  name: '',
  avatarUrl: '',
  cityCurrentFr: '',
  countryOrigin: '',
  domain: '',
  bio: '',
  notifEmail: true,
  // Mentor specific
  currentProfession: '',
  presentation: '',
  linkedinUrl: '',
  yearsExperience: 0,
  helpTopics: [] as string[],
  experiences: [] as any[],
  
  // Student specific
  educationLevel: '',
  targetedCities: [] as string[],
  needsHelp: [] as string[],
  arrivalDate: '',
  schoolName: '',
})

// Fetch initial profile
const { data: response } = await useFetch<{ data: any }>('/api/user/profile')
if (response.value?.data) {
  const d = response.value.data
  form.name = d.name || ''
  form.avatarUrl = d.avatarUrl || ''
  form.cityCurrentFr = d.cityCurrentFr || ''
  form.countryOrigin = d.countryOrigin || ''
  form.domain = d.domain || ''
  form.bio = d.bio || ''
  form.notifEmail = d.notifEmail !== false
  
  if (d.mentorProfile) {
    const m = d.mentorProfile
    form.currentProfession = m.currentProfession || ''
    form.presentation = m.presentation || ''
    form.linkedinUrl = m.linkedinUrl || ''
    form.yearsExperience = m.yearsExperience || 0
    form.helpTopics = m.helpTopics || []
    form.experiences = m.experiences || []
    topicsInput.value = form.helpTopics.join(', ')
  }
  
  if (d.studentProfile) {
    const s = d.studentProfile
    form.educationLevel = s.educationLevel || ''
    form.targetedCities = s.targetedCities || []
    form.needsHelp = s.needsHelp || []
    form.arrivalDate = s.arrivalDate || ''
    form.schoolName = s.schoolName || ''
    form.presentation = s.presentation || form.presentation // reuse presentation field if it was set
    targetedCitiesInput.value = form.targetedCities.join(', ')
  }
}

// ─── Suppression du compte (double confirmation : mot SUPPRIMER + mot de passe) ───
const showDeleteModal = ref(false)
const deleting = ref(false)
const deleteError = ref('')
const deleteForm = reactive({ password: '', confirmation: '' })
const canDelete = computed(() => deleteForm.confirmation.trim().toUpperCase() === 'SUPPRIMER' && deleteForm.password.length > 0)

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
    await $fetch('/api/user/delete-account', { method: 'POST', body: deleteForm })
    showDeleteModal.value = false
    forgetSession()
    await navigateTo('/account-deleted')
  }
  catch (error) {
    deleteError.value = apiErrorMessage(error, 'La suppression a échoué. Réessayez dans quelques instants.')
  }
  finally {
    deleting.value = false
  }
}

function parseTopics() {
  if (!topicsInput.value) return
  const topics = topicsInput.value.split(',').map(t => t.trim()).filter(Boolean)
  form.helpTopics = [...new Set([...form.helpTopics, ...topics])]
  topicsInput.value = form.helpTopics.join(', ')
}

function parseTargetedCities() {
  if (!targetedCitiesInput.value) {
    form.targetedCities = []
    return
  }
  const cities = targetedCitiesInput.value.split(',').map(c => c.trim()).filter(Boolean)
  form.targetedCities = [...new Set([...cities])]
  targetedCitiesInput.value = form.targetedCities.join(', ')
}

function handleCurrentExperienceChange(exp: { current: boolean; endDate: string }) {
  if (exp.current) {
    exp.endDate = ''
  }
}

function addExperience() {
  form.experiences.unshift({
    title: '',
    company: '',
    startDate: '',
    endDate: '',
    current: false,
    description: '',
  })
}

async function handleAvatarUpload(event: Event) {
  const file = (event.target as HTMLInputElement).files?.[0]
  if (!file) return

  uploadingAvatar.value = true
  try {
    const formData = new FormData()
    formData.append('file', file)
    const res = await $fetch<{ data: { url: string } }>('/api/upload/image?folder=avatars', {
      method: 'POST',
      body: formData,
    })
    form.avatarUrl = res.data.url
  } catch (err: any) {
    errorMessage.value = err?.data?.message || "Erreur lors du téléchargement de l'image."
    showErrorModal.value = true
  } finally {
    uploadingAvatar.value = false
  }
}

async function saveProfile() {
  if (isMentor.value && form.experiences.length === 0) {
    showValidationModal.value = true
    return
  }

  isSaving.value = true
  try {
    await $fetch('/api/user/profile', {
      method: 'PATCH',
      body: form
    })
    
    if (requireCompletion.value) {
      router.push('/dashboard')
    } else {
      showSuccessModal.value = true
    }
  } catch (err: any) {
    errorMessage.value = err?.data?.message || 'Erreur lors de la sauvegarde.'
    showErrorModal.value = true
  } finally {
    isSaving.value = false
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
  border: 1px solid var(--neutral-200); border-radius: var(--radius-md);
  font-family: var(--font-sans); transition: border-color 0.2s;
}
.form-input:focus, .form-textarea:focus { outline: none; border-color: var(--green-400); box-shadow: 0 0 0 3px rgba(27,107,58,0.1); }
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
