<template>
  <div>
    <div class="admin-page-header">
      <div>
        <NuxtLinkLocale to="/admin/events" class="back-link">← Retour aux événements</NuxtLinkLocale>
        <h1 class="admin-page-title">{{ isEdit ? 'Modifier l\'événement' : 'Nouvel événement' }}</h1>
      </div>
    </div>

    <form class="event-form" @submit.prevent="submitForm">
      <div class="form-grid">
        <div class="form-main">
          <div class="form-card">
            <div class="form-group">
              <label for="events-title" class="form-label">Titre *</label>
              <input id="events-title" v-model="form.title" type="text" class="form-input form-input--lg" placeholder="Titre de l'événement" required >
            </div>
            <div class="form-group">
              <label for="events-description" class="form-label">Description</label>
              <textarea id="events-description" v-model="form.description" class="form-textarea" rows="8" placeholder="Description détaillée de l'événement..." />
            </div>
          </div>
          
          <div class="form-card mt-6">
            <h3 class="form-card__title">Billetterie & Inscriptions</h3>
            <div class="form-group-row">
              <label class="form-checkbox">
                <input v-model="form.isPaid" type="checkbox" >
                <span>Événement payant</span>
              </label>
              
              <div v-if="form.isPaid" class="form-group mb-0" style="flex:1; margin-left: 1rem;">
                <label class="form-label">Prix (en EUR)</label>
                <div style="position: relative;">
                  <input v-model="form.priceEur" aria-label="Prix en euros" type="number" min="1" step="1" class="form-input" placeholder="Ex: 50" required>
                  <span style="position: absolute; right: 12px; top: 10px; color: var(--neutral-500);">€</span>
                </div>
              </div>
            </div>

            <div class="form-group-row mt-4">
              <label class="form-checkbox">
                <input v-model="form.isLimited" type="checkbox" >
                <span>Places limitées</span>
              </label>
              
              <div v-if="form.isLimited" class="form-group mb-0" style="flex:1; margin-left: 1rem;">
                <label for="events-maxAttendees" class="form-label">Nombre maximum de places</label>
                <input id="events-maxAttendees" v-model="form.maxAttendees" type="number" min="1" step="1" class="form-input" placeholder="Ex: 100" required>
              </div>
            </div>
          </div>
        </div>

        <div class="form-sidebar">
          <div class="form-card">
            <h3 class="form-card__title">Publication</h3>
            <div class="form-actions">
              <button type="submit" class="btn btn--primary btn--sm" style="width:100%" :disabled="submitting">
                {{ submitting ? 'Enregistrement...' : (isEdit ? 'Mettre à jour' : 'Créer l\'événement') }}
              </button>
            </div>
          </div>

          <!-- Cover image -->
          <div class="form-card">
            <h3 class="form-card__title">Image représentative</h3>
            <div v-if="form.coverImage" class="cover-preview">
              <img :src="form.coverImage" alt="Couverture de l'événement" >
              <button type="button" class="cover-preview__remove" title="Supprimer" @click="form.coverImage = ''">✕</button>
            </div>
            <label class="cover-upload-btn" :class="{ 'is-uploading': coverUploading }">
              <input type="file" accept="image/*" style="display:none" @change="uploadCover" >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="18" height="18" rx="2" ry="2"/><circle cx="8.5" cy="8.5" r="1.5"/><polyline points="21 15 16 10 5 21"/></svg>
              {{ coverUploading ? 'Upload...' : (form.coverImage ? 'Changer l\'image' : 'Ajouter une image') }}
            </label>
          </div>

          <div class="form-card">
            <h3 class="form-card__title">Détails</h3>
            <div class="form-group">
              <label for="events-type" class="form-label">Lieu / Type *</label>
              <select id="events-type" v-model="form.type" class="form-select" required>
                <option value="france">🇫🇷 France</option>
                <option value="benin">🇧🇯 Bénin</option>
                <option value="online">🌐 En ligne</option>
              </select>
            </div>
            <div v-if="form.type !== 'online'" class="form-group">
              <label for="events-city" class="form-label">Ville</label>
              <input id="events-city" v-model="form.city" type="text" class="form-input" placeholder="Ex: Paris, Cotonou..." >
            </div>
            <div class="form-group">
              <label class="form-label">Date et heure de l'événement *</label>
              <div class="date-time-grid">
                <input v-model="eventDateOnly" aria-label="Date de l'événement" type="date" class="form-input" required >
                <input v-model="eventTimeOnly" aria-label="Heure de l'événement" type="time" class="form-input" required >
              </div>
            </div>
            <div class="form-group">
              <label class="form-label">Date limite d'inscription</label>
              <div class="date-time-grid">
                <input v-model="deadlineDateOnly" aria-label="Date limite d'inscription" type="date" class="form-input" required >
                <input v-model="deadlineTimeOnly" aria-label="Heure limite d'inscription" type="time" class="form-input" required >
              </div>
            </div>
            <div class="form-group">
              <label for="events-registrationUrl" class="form-label">Lien d'inscription (externe)</label>
              <input id="events-registrationUrl" v-model="form.registrationUrl" type="url" class="form-input" placeholder="https://..." >
            </div>
          </div>
        </div>
      </div>
    </form>
  </div>
</template>

<script setup lang="ts">
const localePath = useLocalePath()
definePageMeta({ layout: 'admin' })
const route = useRoute()
const router = useRouter()
const isEdit = computed(() => !!route.params.id)

const submitting = ref(false)
const coverUploading = ref(false)

const form = reactive({
  title: '',
  description: '',
  coverImage: '',
  type: 'online',
  city: '',
  eventDate: '',
  registrationDeadline: '',
  registrationUrl: '',
  isPaid: false,
  priceEur: '',
  isLimited: false,
  maxAttendees: '',
})

const eventDateOnly = computed({
  get: () => form.eventDate ? form.eventDate.split('T')[0] : '',
  set: (val) => {
    const time = form.eventDate && form.eventDate.includes('T') ? form.eventDate.split('T')[1] : '00:00'
    form.eventDate = val ? `${val}T${time}` : ''
  }
})

const eventTimeOnly = computed({
  get: () => form.eventDate && form.eventDate.includes('T') ? (form.eventDate.split('T')[1]?.substring(0, 5) || '') : '',
  set: (val) => {
    const date = form.eventDate ? form.eventDate.split('T')[0] : new Date().toISOString().split('T')[0]
    form.eventDate = date ? `${date}T${val}` : ''
  }
})

const deadlineDateOnly = computed({
  get: () => form.registrationDeadline ? form.registrationDeadline.split('T')[0] : '',
  set: (val) => {
    const time = form.registrationDeadline && form.registrationDeadline.includes('T') ? form.registrationDeadline.split('T')[1] : '00:00'
    form.registrationDeadline = val ? `${val}T${time}` : ''
  }
})

const deadlineTimeOnly = computed({
  get: () => form.registrationDeadline && form.registrationDeadline.includes('T') ? (form.registrationDeadline.split('T')[1]?.substring(0, 5) || '') : '',
  set: (val) => {
    const date = form.registrationDeadline ? form.registrationDeadline.split('T')[0] : new Date().toISOString().split('T')[0]
    form.registrationDeadline = date ? `${date}T${val}` : ''
  }
})

// Les champs date/heure sont saisis en heure locale du navigateur ; l'API reçoit une date ISO (UTC).
function toLocalInput(value: string): string {
  const date = new Date(value)
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16)
}
function toIsoOrEmpty(local: string): string {
  return local ? new Date(local).toISOString() : ''
}

interface EventData {
  title?: string
  description?: string
  coverImage?: string
  type?: string
  city?: string
  eventDate?: string
  registrationDeadline?: string
  registrationUrl?: string
  isPaid?: boolean
  priceEur?: number
  isLimited?: boolean
  maxAttendees?: number
}

if (isEdit.value) {
  const { data } = await useFetch(`/api/admin/events/${route.params.id}`)
  if (data.value?.data) {
    const d = data.value.data as EventData
    Object.assign(form, {
      title: d.title || '',
      description: d.description || '',
      coverImage: d.coverImage || '',
      type: d.type || 'online',
      city: d.city || '',
      eventDate: d.eventDate ? toLocalInput(d.eventDate) : '',
      registrationDeadline: d.registrationDeadline ? toLocalInput(d.registrationDeadline) : '',
      registrationUrl: d.registrationUrl || '',
      isPaid: !!d.isPaid,
      priceEur: d.priceEur || '',
      isLimited: !!d.isLimited,
      maxAttendees: d.maxAttendees || '',
    })
  }
}

// ── Cover image upload ──
async function uploadCover(event: Event) {
  const file = (event.target as HTMLInputElement).files?.[0]
  if (!file) return

  coverUploading.value = true
  try {
    const formData = new FormData()
    formData.append('file', file)
    const response = await $fetch<{ data: { url: string } }>('/api/upload/image?folder=events', {
      method: 'POST',
      body: formData,
    })
    form.coverImage = response.data.url
  } catch (err) {
    const error = err as { data?: { message?: string } }
    alert(error?.data?.message || 'Erreur lors de l\'upload.')
  } finally {
    coverUploading.value = false
  }
}

async function submitForm() {
  submitting.value = true
  try {
    const payload = { ...form, eventDate: toIsoOrEmpty(form.eventDate), registrationDeadline: toIsoOrEmpty(form.registrationDeadline) }
    if (isEdit.value) {
      await $fetch(`/api/admin/events/${route.params.id}`, { method: 'PATCH', body: payload })
    } else {
      await $fetch('/api/admin/events', { method: 'POST', body: payload })
    }
    router.push(localePath('/admin/events'))
  } catch (e) {
    const error = e as { data?: { statusMessage?: string; message?: string } }
    alert(error?.data?.message || error?.data?.statusMessage || 'Erreur lors de la sauvegarde.')
  } finally {
    submitting.value = false
  }
}
</script>

<style scoped>
.admin-page-header { margin-bottom: var(--space-6); }
.admin-page-title { font-family: var(--font-serif); font-size: var(--text-2xl); font-weight: 700; color: var(--neutral-900); }
.back-link { font-size: var(--text-sm); color: var(--neutral-500); display: inline-block; margin-bottom: var(--space-2); }
.back-link:hover { color: var(--green-600); }

/* Form grid */
.form-grid { display: grid; grid-template-columns: 1fr 340px; gap: var(--space-6); align-items: flex-start; }
.form-main { display: flex; flex-direction: column; gap: var(--space-4); }
.form-sidebar { display: flex; flex-direction: column; gap: var(--space-4); position: sticky; top: 80px; }

.form-card { background: var(--neutral-0); border-radius: var(--radius-xl); padding: var(--space-6); border: 1px solid var(--neutral-100); }
.form-card__title { font-size: var(--text-sm); font-weight: 600; color: var(--neutral-900); margin-bottom: var(--space-4); padding-bottom: var(--space-3); border-bottom: 1px solid var(--neutral-100); }

.form-group { margin-bottom: var(--space-4); }
.form-label { display: block; font-size: var(--text-sm); font-weight: 500; color: var(--neutral-700); margin-bottom: var(--space-2); }

.form-input, .form-select, .form-textarea { width: 100%; padding: var(--space-3); font-size: var(--text-sm); border: 1px solid var(--color-border-input); border-radius: var(--radius-md); background: var(--neutral-0); color: var(--neutral-800); font-family: var(--font-sans); transition: border-color var(--transition-fast); }
.form-input:focus, .form-select:focus, .form-textarea:focus { outline: var(--focus-ring);
  outline-offset: 1px; border-color: var(--green-400); box-shadow: 0 0 0 3px rgba(27,107,58,0.1); }
.form-input--lg {
  font-size: var(--text-lg);
  font-weight: 600;
  padding: var(--space-4);
}

/* Grid for separating Date and Time inputs */
.date-time-grid {
  display: grid;
  grid-template-columns: 3fr 2fr;
  gap: var(--space-2);
}

.form-textarea { resize: vertical; line-height: 1.6; }

/* Cover image */
.cover-preview { position: relative; margin-bottom: var(--space-3); border-radius: var(--radius-lg); overflow: hidden; }
.cover-preview img { width: 100%; aspect-ratio: 16/9; object-fit: cover; display: block; }
.cover-preview__remove { position: absolute; top: 8px; right: 8px; width: 28px; height: 28px; border-radius: 50%; background: rgba(0,0,0,0.5); color: white; display: flex; align-items: center; justify-content: center; font-size: 14px; cursor: pointer; border: none; transition: background 0.2s; }
.cover-preview__remove:hover { background: rgba(239,68,68,0.8); }

.cover-upload-btn { display: flex; align-items: center; justify-content: center; gap: var(--space-2); padding: var(--space-3); border: 2px dashed var(--neutral-200); border-radius: var(--radius-md); font-size: var(--text-sm); color: var(--neutral-500); cursor: pointer; transition: all 0.2s; }
.cover-upload-btn:hover { border-color: var(--green-400); color: var(--green-600); background: var(--green-50); }
.cover-upload-btn.is-uploading { pointer-events: none; opacity: 0.6; }

@media (max-width: 1024px) { .form-grid { grid-template-columns: 1fr; } .form-sidebar { position: static; } }
.form-group-row { display: flex; align-items: center; justify-content: space-between; }
.form-checkbox { display: flex; align-items: center; gap: 0.5rem; cursor: pointer; user-select: none; }
.form-checkbox input { width: 1.2rem; height: 1.2rem; accent-color: var(--primary-600); }
.form-checkbox span { font-weight: 500; color: var(--neutral-700); }
.mt-4 { margin-top: 1rem; }
.mt-6 { margin-top: 1.5rem; }
.mb-0 { margin-bottom: 0; }
</style>
