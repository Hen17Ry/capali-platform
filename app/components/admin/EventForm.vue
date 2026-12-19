<template>
  <div>
    <div class="admin-page-header">
      <NuxtLinkLocale to="/admin/events" class="back-link"><span aria-hidden="true">←</span> {{ $t('admin.events.back') }}</NuxtLinkLocale>
      <h1 class="admin-page-title">{{ isEdit ? $t('admin.events.form.edit_title') : $t('admin.events.form.new_title') }}</h1>
    </div>

    <p v-if="loadFailed" class="form-error" role="alert">{{ $t('admin.events.form.load_error') }}</p>

    <form v-else class="admin-form" novalidate @submit.prevent="submitForm">
      <UiErrorSummary :items="issues" :field-ids="FIELD_IDS" />

      <div class="admin-form__grid">
        <div class="admin-form__main">
          <fieldset class="form-card">
            <legend class="form-card__title">{{ $t('admin.events.form.content') }}</legend>
            <div class="field">
              <label for="event-title">{{ $t('admin.events.form.title') }}</label>
              <input id="event-title" v-model="form.title" type="text" class="form-input" required minlength="3" maxlength="255" :aria-invalid="invalid('title')">
            </div>
            <div class="field">
              <label for="event-description">{{ $t('admin.events.form.description') }} <span class="form-optional">({{ $t('common.optional') }})</span></label>
              <textarea id="event-description" v-model="form.description" class="form-textarea" rows="8" :aria-invalid="invalid('description')" />
            </div>
          </fieldset>

          <fieldset class="form-card">
            <legend class="form-card__title">{{ $t('admin.events.form.tickets') }}</legend>
            <div class="field field--check">
              <input id="event-paid" v-model="form.isPaid" type="checkbox">
              <label for="event-paid">{{ $t('admin.events.form.paid') }}</label>
            </div>
            <div v-if="form.isPaid" class="field field--nested">
              <label for="event-price">{{ $t('admin.events.form.price') }}</label>
              <input id="event-price" v-model="form.priceEur" type="number" inputmode="numeric" min="1" step="1" class="form-input form-input--short" required :aria-invalid="invalid('priceEur')" aria-describedby="event-price-hint">
              <p id="event-price-hint" class="form-hint">{{ $t('admin.events.form.price_hint') }}</p>
            </div>
            <div class="field field--check">
              <input id="event-limited" v-model="form.isLimited" type="checkbox">
              <label for="event-limited">{{ $t('admin.events.form.limited') }}</label>
            </div>
            <div v-if="form.isLimited" class="field field--nested">
              <label for="event-seats">{{ $t('admin.events.form.seats') }}</label>
              <input id="event-seats" v-model="form.maxAttendees" type="number" inputmode="numeric" min="1" step="1" class="form-input form-input--short" required :aria-invalid="invalid('maxAttendees')">
            </div>
          </fieldset>
        </div>

        <div class="admin-form__side">
          <fieldset class="form-card">
            <legend class="form-card__title">{{ $t('admin.events.form.details') }}</legend>
            <div class="field">
              <label for="event-type">{{ $t('admin.events.form.type') }}</label>
              <select id="event-type" v-model="form.type" class="form-select" required>
                <option v-for="type in TYPES" :key="type" :value="type">{{ $t(`content.event_types.${type}`) }}</option>
              </select>
            </div>
            <div v-if="form.type !== 'online'" class="field">
              <label for="event-city">{{ $t('admin.events.form.city') }} <span class="form-optional">({{ $t('common.optional') }})</span></label>
              <input id="event-city" v-model="form.city" type="text" class="form-input" maxlength="100" autocomplete="off">
            </div>
            <div class="field">
              <label for="event-date">{{ $t('admin.events.form.date') }}</label>
              <input id="event-date" v-model="form.eventDate" type="datetime-local" class="form-input" required :aria-invalid="invalid('eventDate')" aria-describedby="event-tz-hint">
            </div>
            <div class="field">
              <label for="event-deadline">{{ $t('admin.events.form.deadline') }} <span class="form-optional">({{ $t('common.optional') }})</span></label>
              <input id="event-deadline" v-model="form.registrationDeadline" type="datetime-local" class="form-input" :aria-invalid="invalid('registrationDeadline')" aria-describedby="event-tz-hint">
              <p id="event-tz-hint" class="form-hint">{{ $t('admin.events.form.timezone_hint', { zone: timeZone }) }}</p>
            </div>
            <div class="field">
              <label for="event-url">{{ $t('admin.events.form.external_url') }} <span class="form-optional">({{ $t('common.optional') }})</span></label>
              <input id="event-url" v-model="form.registrationUrl" type="url" class="form-input" inputmode="url" placeholder="https://" :aria-invalid="invalid('registrationUrl')" aria-describedby="event-url-hint">
              <p id="event-url-hint" class="form-hint">{{ $t('admin.events.form.external_url_hint') }}</p>
            </div>
          </fieldset>

          <fieldset class="form-card">
            <legend class="form-card__title">{{ $t('admin.events.form.cover') }} <span class="form-optional">({{ $t('common.optional') }})</span></legend>
            <AdminImageUpload v-model="form.coverImage" folder="events" input-id="event-cover" />
          </fieldset>

          <div class="form-card form-card--actions">
            <button type="submit" class="btn btn--primary btn--full" :disabled="submitting" :aria-busy="submitting ? 'true' : undefined">
              {{ isEdit ? $t('admin.common.save') : $t('admin.events.form.create') }}
            </button>
            <NuxtLinkLocale to="/admin/events" class="btn btn--ghost btn--full">{{ $t('common.actions.cancel') }}</NuxtLinkLocale>
          </div>
        </div>
      </div>
    </form>
  </div>
</template>

<script setup lang="ts">
/**
 * Formulaire d'événement du back-office, commun à la création (/admin/events/new) et à la modification
 * (/admin/events/:id/edit). Dates saisies à l'heure du navigateur, envoyées en ISO (UTC). Les erreurs (contrôles
 * locaux puis réponse du serveur) s'affichent en récapitulatif relié aux champs.
 */
const props = defineProps<{ eventId?: string }>()

interface EventData {
  title?: string
  description?: string | null
  coverImage?: string | null
  type?: string
  city?: string | null
  eventDate?: string
  registrationDeadline?: string | null
  registrationUrl?: string | null
  isPaid?: boolean
  priceEur?: number | null
  isLimited?: boolean
  maxAttendees?: number | null
}

const TYPES = ['france', 'benin', 'online'] as const
const FIELD_IDS: Record<string, string> = {
  title: 'event-title',
  description: 'event-description',
  type: 'event-type',
  city: 'event-city',
  eventDate: 'event-date',
  registrationDeadline: 'event-deadline',
  registrationUrl: 'event-url',
  priceEur: 'event-price',
  maxAttendees: 'event-seats',
  coverImage: 'event-cover',
}

const { t } = useI18n()
const toast = useToast()
const localePath = useLocalePath()
const isEdit = computed(() => Boolean(props.eventId))
const timeZone = ref('Europe/Paris')
onMounted(() => {
  timeZone.value = Intl.DateTimeFormat().resolvedOptions().timeZone
})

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
  priceEur: '' as string | number,
  isLimited: false,
  maxAttendees: '' as string | number,
})

/** Date ISO → valeur d'un champ datetime-local (heure du navigateur). */
function toLocalInput(value: string): string {
  const date = new Date(value)
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16)
}
function toIsoOrEmpty(local: string): string {
  return local ? new Date(local).toISOString() : ''
}

const loadFailed = ref(false)
if (props.eventId) {
  const { data, error } = await useFetch<{ data: EventData }>(`/api/admin/events/${props.eventId}`)
  const event = data.value?.data
  if (error.value || !event) loadFailed.value = true
  else {
    Object.assign(form, {
      title: event.title ?? '',
      description: event.description ?? '',
      coverImage: event.coverImage ?? '',
      type: event.type ?? 'online',
      city: event.city ?? '',
      // Conversion à l'heure locale côté navigateur seulement (le serveur ne connaît pas le fuseau de l'équipe).
      eventDate: event.eventDate ?? '',
      registrationDeadline: event.registrationDeadline ?? '',
      registrationUrl: event.registrationUrl ?? '',
      isPaid: Boolean(event.isPaid),
      priceEur: event.priceEur || '',
      isLimited: Boolean(event.isLimited),
      maxAttendees: event.maxAttendees || '',
    })
  }
}
onMounted(() => {
  if (form.eventDate.length > 16) form.eventDate = toLocalInput(form.eventDate)
  if (form.registrationDeadline.length > 16) form.registrationDeadline = toLocalInput(form.registrationDeadline)
})

const issues = ref<Array<{ path: string, message: string }>>([])
const invalid = (path: string) => (issues.value.some(issue => issue.path === path) ? 'true' : undefined)

/** Contrôles du navigateur avant l'envoi : mêmes règles que le serveur (server/utils/content.ts). */
function localIssues() {
  const list: Array<{ path: string, message: string }> = []
  if (form.title.trim().length < 3) list.push({ path: 'title', message: t('admin.events.form.errors.title') })
  if (!form.eventDate) list.push({ path: 'eventDate', message: t('admin.events.form.errors.date') })
  if (form.isPaid && !(Number(form.priceEur) >= 1)) list.push({ path: 'priceEur', message: t('admin.events.form.errors.price') })
  if (form.isLimited && !(Number(form.maxAttendees) >= 1)) list.push({ path: 'maxAttendees', message: t('admin.events.form.errors.seats') })
  if (form.eventDate && form.registrationDeadline && form.registrationDeadline > form.eventDate) {
    list.push({ path: 'registrationDeadline', message: t('admin.events.form.errors.deadline') })
  }
  return list
}

const submitting = ref(false)
async function submitForm() {
  issues.value = localIssues()
  if (issues.value.length) return
  submitting.value = true
  try {
    const payload = { ...form, eventDate: toIsoOrEmpty(form.eventDate), registrationDeadline: toIsoOrEmpty(form.registrationDeadline) }
    if (props.eventId) await $fetch(`/api/admin/events/${props.eventId}`, { method: 'PATCH', body: payload })
    else await $fetch('/api/admin/events', { method: 'POST', body: payload })
    toast.success(t(props.eventId ? 'admin.events.form.saved' : 'admin.events.form.created'))
    await navigateTo(localePath('/admin/events'))
  }
  catch (error) {
    const fieldIssues = apiErrorIssues(error)
    issues.value = fieldIssues.length ? fieldIssues : [{ path: '', message: apiErrorMessage(error, t('admin.common.save_failed')) }]
  }
  finally {
    submitting.value = false
  }
}
</script>
