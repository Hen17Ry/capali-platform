<template>
  <form class="reg" novalidate @submit.prevent="submit">
    <div v-if="error || localError" class="reg__alert" role="alert">{{ localError || error }}</div>

    <ol class="reg__steps" :aria-label="$t('auth.register.step_progress', { step, total: steps.length })">
      <li v-for="(label, index) in steps" :key="label" class="reg__step" :class="{ 'reg__step--active': step === index + 1, 'reg__step--done': step > index + 1 }" :aria-current="step === index + 1 ? 'step' : undefined">
        <span class="reg__step-num" aria-hidden="true">{{ index + 1 }}</span>
        <span class="reg__step-label">{{ label }}</span>
      </li>
    </ol>

    <!-- Étape 1 : statut et identité -->
    <fieldset v-if="step === 1" class="reg__fields">
      <legend class="reg__label">{{ $t('auth.register.i_am') }} *</legend>
      <div class="reg__roles">
        <label v-for="role in roles" :key="role" class="reg__role" :class="{ 'reg__role--selected': form.status === role }">
          <input v-model="form.status" type="radio" name="status" :value="role" class="sr-only">
          <span class="reg__role-label">{{ $t(`auth.register.roles.${role}`) }}</span>
          <span class="reg__role-desc">{{ $t(`auth.register.roles.${role}_desc`) }}</span>
        </label>
      </div>
      <div class="reg__group">
        <label for="reg-name" class="reg__label">{{ $t('auth.register.name') }} *</label>
        <input id="reg-name" v-model="form.name" type="text" class="reg__input" :placeholder="$t('auth.register.name_placeholder')" autocomplete="name" required maxlength="100">
      </div>
      <div class="reg__row">
        <div class="reg__group">
          <label for="reg-country" class="reg__label">{{ $t('auth.register.country') }}</label>
          <input id="reg-country" v-model="form.countryOrigin" type="text" class="reg__input" :placeholder="$t('auth.register.country_placeholder')" autocomplete="country-name" maxlength="100">
        </div>
        <div class="reg__group">
          <label for="reg-city" class="reg__label">{{ $t('auth.register.city') }}</label>
          <input id="reg-city" v-model="form.cityCurrentFr" type="text" class="reg__input" :placeholder="$t('auth.register.city_placeholder')" autocomplete="address-level2" maxlength="100">
        </div>
      </div>
      <div class="reg__group">
        <label for="reg-domain" class="reg__label">{{ $t('auth.register.domain') }}{{ form.status === 'mentor' ? ' *' : '' }}</label>
        <input id="reg-domain" v-model="form.domain" type="text" class="reg__input" :placeholder="$t('auth.register.domain_placeholder')" :required="form.status === 'mentor'" maxlength="100">
      </div>
      <button type="button" class="btn btn--primary btn--lg reg__full" @click="nextStep">{{ $t('common.actions.continue') }}</button>
    </fieldset>

    <!-- Étape 2 : détails (mentor ou membre) -->
    <fieldset v-if="step === 2" class="reg__fields">
      <template v-if="form.status === 'mentor'">
        <fieldset class="reg__group">
          <legend class="reg__label">{{ $t('auth.register.help_topics') }} *</legend>
          <div class="reg__checks">
            <label v-for="topic in MENTOR_TOPICS" :key="topic.value" class="reg__check" :class="{ 'reg__check--on': form.helpTopics.includes(topic.value) }">
              <input v-model="form.helpTopics" type="checkbox" :value="topic.value" class="sr-only">
              <span><span aria-hidden="true">{{ topic.icon }}</span> {{ topicLabel(topic.value) }}</span>
            </label>
          </div>
        </fieldset>
        <div class="reg__row">
          <div class="reg__group">
            <label for="reg-hours" class="reg__label">{{ $t('auth.register.hours') }} *</label>
            <select id="reg-hours" v-model.number="form.availableHoursMonth" class="reg__input">
              <option v-for="hours in [2, 4, 6, 8, 10]" :key="hours" :value="hours">{{ $t('common.units.hours_month', { n: hours }) }}</option>
            </select>
          </div>
          <div class="reg__group">
            <label for="reg-max" class="reg__label">{{ $t('auth.register.max_mentees') }} *</label>
            <select id="reg-max" v-model.number="form.maxMentees" class="reg__input">
              <option v-for="count in [1, 2, 3]" :key="count" :value="count">{{ count }}</option>
            </select>
          </div>
        </div>
        <fieldset class="reg__group">
          <legend class="reg__label">{{ $t('auth.register.formats') }} *</legend>
          <div class="reg__checks">
            <label class="reg__check" :class="{ 'reg__check--on': form.acceptsRemote }">
              <input v-model="form.acceptsRemote" type="checkbox" class="sr-only">
              <span>{{ $t('auth.register.remote') }}</span>
            </label>
            <label class="reg__check" :class="{ 'reg__check--on': form.acceptsInperson }">
              <input v-model="form.acceptsInperson" type="checkbox" class="sr-only">
              <span>{{ $t('auth.register.inperson') }}</span>
            </label>
          </div>
        </fieldset>
        <div class="reg__row">
          <div class="reg__group">
            <label for="reg-years" class="reg__label">{{ $t('auth.register.years_in_france') }}</label>
            <input id="reg-years" v-model.number="form.yearsInFrance" type="number" min="0" max="80" inputmode="numeric" class="reg__input">
          </div>
          <div class="reg__group">
            <label for="reg-languages" class="reg__label">{{ $t('auth.register.languages') }}</label>
            <input id="reg-languages" v-model="languagesInput" type="text" class="reg__input" :placeholder="$t('auth.register.languages_placeholder')">
          </div>
        </div>
        <div class="reg__group">
          <label for="reg-motivation" class="reg__label">{{ $t('auth.register.motivation') }} *</label>
          <textarea id="reg-motivation" v-model="form.motivation" class="reg__input" rows="3" :placeholder="$t('auth.register.motivation_placeholder')" maxlength="500" required />
          <span class="reg__count" aria-live="polite">{{ form.motivation.length }}/500</span>
        </div>
        <div class="reg__group">
          <label for="reg-linkedin" class="reg__label">{{ $t('auth.register.linkedin') }} ({{ $t('common.states.optional') }})</label>
          <input id="reg-linkedin" v-model="form.linkedinUrl" type="url" class="reg__input" placeholder="https://www.linkedin.com/in/…">
        </div>
        <p class="reg__notice">{{ $t('auth.register.mentor_notice') }}</p>
      </template>
      <template v-else>
        <fieldset class="reg__group">
          <legend class="reg__label">{{ $t('auth.register.needs_help') }}</legend>
          <div class="reg__checks">
            <label v-for="topic in MENTOR_TOPICS" :key="topic.value" class="reg__check" :class="{ 'reg__check--on': form.needsHelp.includes(topic.value) }">
              <input v-model="form.needsHelp" type="checkbox" :value="topic.value" class="sr-only">
              <span><span aria-hidden="true">{{ topic.icon }}</span> {{ topicLabel(topic.value) }}</span>
            </label>
          </div>
        </fieldset>
        <div v-if="form.status === 'predeparture'" class="reg__group">
          <label for="reg-arrival" class="reg__label">{{ $t('auth.register.arrival_date') }}</label>
          <input id="reg-arrival" v-model="form.arrivalDate" type="month" class="reg__input">
        </div>
      </template>
      <div class="reg__actions">
        <button type="button" class="btn btn--outline" @click="step = 1">← {{ $t('common.actions.back') }}</button>
        <button type="button" class="btn btn--primary btn--lg reg__grow" @click="nextStep">{{ $t('common.actions.continue') }}</button>
      </div>
    </fieldset>

    <!-- Étape 3 : identifiants (inscription par email) ou consentement seul (Google) -->
    <fieldset v-if="step === 3" class="reg__fields">
      <template v-if="mode === 'password'">
        <div class="reg__group">
          <label for="reg-email" class="reg__label">{{ $t('auth.register.email') }} *</label>
          <input id="reg-email" v-model="form.email" type="email" class="reg__input" :placeholder="$t('auth.login.email_placeholder')" autocomplete="email" required>
        </div>
        <div class="reg__group">
          <label for="reg-password" class="reg__label">{{ $t('auth.register.password') }} *</label>
          <div class="reg__password">
            <input id="reg-password" v-model="form.password" :type="showPassword ? 'text' : 'password'" class="reg__input" :placeholder="$t('auth.register.password_placeholder')" autocomplete="new-password" required minlength="12" aria-describedby="reg-password-hint reg-password-strength">
            <button type="button" class="reg__toggle" :aria-label="showPassword ? $t('common.actions.hide_password') : $t('common.actions.show_password')" :aria-pressed="showPassword" @click="showPassword = !showPassword"><span aria-hidden="true">👁</span></button>
          </div>
          <div class="reg__strength" aria-hidden="true"><div class="reg__strength-bar" :style="{ width: `${strength.percent}%` }" :class="`reg__strength-bar--${strength.level}`" /></div>
          <p id="reg-password-strength" class="sr-only" aria-live="polite">{{ form.password ? $t('auth.register.password_strength', { level: $t(`auth.register.strength.${strength.level}`) }) : '' }}</p>
          <p id="reg-password-hint" class="reg__hint">{{ $t('auth.register.password_hint') }}</p>
        </div>
        <div class="reg__group">
          <label for="reg-confirm" class="reg__label">{{ $t('auth.register.confirm_password') }} *</label>
          <input id="reg-confirm" v-model="form.confirmPassword" :type="showPassword ? 'text' : 'password'" class="reg__input" :placeholder="$t('auth.register.confirm_placeholder')" autocomplete="new-password" required>
        </div>
      </template>
      <p v-else class="reg__notice reg__notice--info">{{ $t('auth.google_signup.no_password') }}</p>
      <label class="reg__consent">
        <input v-model="form.acceptTerms" type="checkbox" required>
        <span>
          {{ $t('auth.register.terms_before') }}
          <NuxtLinkLocale to="/conditions-utilisation" target="_blank">{{ $t('auth.register.terms_link') }}</NuxtLinkLocale>
          {{ $t('auth.register.terms_and') }}
          <NuxtLinkLocale to="/politique-confidentialite" target="_blank">{{ $t('auth.register.privacy_link') }}</NuxtLinkLocale>. *
        </span>
      </label>
      <div class="reg__actions">
        <button type="button" class="btn btn--outline" @click="step = 2">← {{ $t('common.actions.back') }}</button>
        <button type="submit" class="btn btn--primary btn--lg reg__grow" :disabled="loading" :aria-busy="loading">
          {{ loading ? $t('auth.register.submitting') : (submitLabel || $t('auth.register.submit')) }}
        </button>
      </div>
    </fieldset>
  </form>
</template>

<script setup lang="ts">
/**
 * Formulaire d'inscription en trois étapes, commun à l'inscription par email et à la fin de l'inscription avec
 * Google (sans email ni mot de passe). Statut obligatoire et consentement explicite jamais pré-coché (cahier des
 * charges §4.1) ; formulaire étendu pour les mentors. Émet `submit` avec les données attendues par l'API.
 */
const props = withDefaults(defineProps<{ mode?: 'password' | 'google', loading?: boolean, error?: string, initialName?: string, submitLabel?: string }>(), {
  mode: 'password',
  loading: false,
  error: '',
  initialName: '',
  submitLabel: undefined,
})
const emit = defineEmits<{ submit: [payload: Record<string, unknown>] }>()

const { t, locale } = useI18n()
const { topicLabel } = useLabels()
const roles = ['predeparture', 'newcomer', 'installed', 'mentor'] as const
const steps = computed(() => [t('auth.register.steps.profile'), t('auth.register.steps.details'), t('auth.register.steps.account')])
const step = ref(1)
const showPassword = ref(false)
const localError = ref('')
const languagesInput = ref(locale.value === 'en' ? 'French, English' : 'Français')

// Profil présélectionné par le lien d'origine (« Devenir mentor » → ?profil=mentor) ; modifiable à l'étape 1.
const queryProfile = useRoute().query.profil
const initialStatus = (roles as readonly string[]).includes(String(queryProfile)) ? (String(queryProfile) as (typeof roles)[number]) : 'predeparture'

const form = reactive({
  name: props.initialName,
  email: '',
  password: '',
  confirmPassword: '',
  acceptTerms: false,
  status: initialStatus,
  countryOrigin: '',
  cityCurrentFr: '',
  domain: '',
  helpTopics: [] as string[],
  motivation: '',
  availableHoursMonth: 4,
  maxMentees: 2,
  acceptsRemote: true,
  acceptsInperson: false,
  yearsInFrance: undefined as number | undefined,
  linkedinUrl: '',
  needsHelp: [] as string[],
  arrivalDate: '',
})

// La longueur fait la solidité d'un mot de passe (NIST SP 800-63B), pas le mélange de types de caractères.
const strength = computed(() => {
  const length = [...form.password].length
  if (length < 12) return { percent: length ? 25 : 0, level: 'weak' }
  if (length < 16) return { percent: 50, level: 'fair' }
  if (length < 20) return { percent: 75, level: 'good' }
  return { percent: 100, level: 'strong' }
})

function nextStep() {
  localError.value = ''
  if (step.value === 1) {
    if (form.name.trim().length < 2) return (localError.value = t('auth.register.errors.name'))
    if (form.status === 'mentor' && !form.domain.trim()) return (localError.value = t('auth.register.errors.domain'))
  }
  if (step.value === 2 && form.status === 'mentor') {
    if (!form.helpTopics.length) return (localError.value = t('auth.register.errors.topics'))
    if (!form.motivation.trim()) return (localError.value = t('auth.register.errors.motivation'))
    if (!form.acceptsRemote && !form.acceptsInperson) return (localError.value = t('auth.register.errors.formats'))
  }
  step.value++
}

function submit() {
  localError.value = ''
  if (step.value < 3) return nextStep()
  if (props.mode === 'password' && form.password !== form.confirmPassword) return (localError.value = t('auth.register.errors.password_mismatch'))
  if (!form.acceptTerms) return (localError.value = t('auth.register.errors.terms'))
  const { confirmPassword: _confirm, email, password, ...profile } = form
  const isMentor = form.status === 'mentor'
  emit('submit', {
    ...profile,
    ...(props.mode === 'password' ? { email, password } : {}),
    locale: locale.value,
    languages: languagesInput.value.split(',').map(language => language.trim()).filter(Boolean),
    linkedinUrl: form.linkedinUrl || undefined,
    arrivalDate: form.arrivalDate || undefined,
    // Champs propres aux mentors : envoyés seulement pour un mentor.
    helpTopics: isMentor ? form.helpTopics : undefined,
    motivation: isMentor ? form.motivation : undefined,
    availableHoursMonth: isMentor ? form.availableHoursMonth : undefined,
    maxMentees: isMentor ? form.maxMentees : undefined,
    acceptsRemote: isMentor ? form.acceptsRemote : undefined,
    acceptsInperson: isMentor ? form.acceptsInperson : undefined,
    needsHelp: isMentor ? undefined : form.needsHelp,
  })
}
</script>

<style scoped>
.reg { display: flex; flex-direction: column; gap: var(--space-5); }
.reg__alert { padding: var(--space-3) var(--space-4); border-radius: var(--radius-md); font-size: var(--text-sm); background: var(--red-50); color: var(--red-600); border: 1px solid rgba(199,55,47,0.15); }
.reg__steps { display: flex; gap: var(--space-2); list-style: none; padding: 0; margin: 0 0 var(--space-2); }
.reg__step { display: flex; align-items: center; gap: var(--space-2); flex: 1; }
.reg__step-num { width: 28px; height: 28px; border-radius: var(--radius-full); border: 2px solid var(--neutral-200); display: flex; align-items: center; justify-content: center; font-size: var(--text-xs); font-weight: 600; color: var(--neutral-500); }
.reg__step--active .reg__step-num { border-color: var(--green-500); background: var(--green-500); color: white; }
.reg__step--done .reg__step-num { border-color: var(--green-500); background: var(--green-50); color: var(--green-600); }
.reg__step-label { font-size: var(--text-xs); font-weight: 500; color: var(--neutral-500); }
.reg__step--active .reg__step-label { color: var(--neutral-900); }
.reg__fields { display: flex; flex-direction: column; gap: var(--space-5); border: 0; padding: 0; margin: 0; min-width: 0; }
.reg__group { display: flex; flex-direction: column; gap: var(--space-2); border: 0; padding: 0; margin: 0; min-width: 0; }
.reg__label { font-size: var(--text-sm); font-weight: 500; color: var(--neutral-700); padding: 0; }
.reg__input { width: 100%; padding: var(--space-3) var(--space-4); font-size: var(--text-sm); border: 1px solid var(--color-border-input); border-radius: var(--radius-md); background: var(--neutral-0); color: var(--neutral-800); font-family: var(--font-sans); }
.reg__input:focus { outline: var(--focus-ring);
  outline-offset: 1px; border-color: var(--green-400); box-shadow: 0 0 0 3px rgba(27,107,58,0.15); }
textarea.reg__input { resize: vertical; }
.reg__row { display: grid; grid-template-columns: 1fr 1fr; gap: var(--space-4); }
.reg__roles { display: grid; grid-template-columns: 1fr 1fr; gap: var(--space-3); margin-top: var(--space-2); }
.reg__role { padding: var(--space-3); border: 2px solid var(--neutral-200); border-radius: var(--radius-lg); cursor: pointer; text-align: center; transition: border-color 0.2s, background 0.2s; }
.reg__role:hover { border-color: var(--green-300); }
.reg__role:focus-within { outline: 3px solid var(--green-400); outline-offset: 2px; }
.reg__role--selected { border-color: var(--green-500); background: var(--green-50); }
.reg__role-label { display: block; font-size: var(--text-sm); font-weight: 600; color: var(--neutral-800); }
.reg__role-desc { font-size: 12px; color: var(--neutral-600); }
.reg__checks { display: grid; grid-template-columns: 1fr 1fr; gap: var(--space-2); margin-top: var(--space-2); }
.reg__check { padding: var(--space-2) var(--space-3); border: 1.5px solid var(--neutral-200); border-radius: var(--radius-md); cursor: pointer; font-size: var(--text-sm); text-align: center; }
.reg__check:hover { border-color: var(--green-300); }
.reg__check:focus-within { outline: 3px solid var(--green-400); outline-offset: 2px; }
.reg__check--on { border-color: var(--green-500); background: var(--green-50); color: var(--green-700); font-weight: 500; }
.reg__password { position: relative; }
.reg__password .reg__input { padding-right: 44px; }
.reg__toggle { position: absolute; right: 8px; top: 50%; transform: translateY(-50%); min-width: 32px; min-height: 32px; font-size: 16px; }
.reg__strength { height: 4px; background: var(--neutral-100); border-radius: 2px; overflow: hidden; }
.reg__strength-bar { height: 100%; transition: width 0.3s; }
.reg__strength-bar--weak { background: var(--red-500); }
.reg__strength-bar--fair { background: var(--gold-500); }
.reg__strength-bar--good { background: #3b82f6; }
.reg__strength-bar--strong { background: var(--green-500); }
.reg__hint { font-size: var(--text-xs); color: var(--neutral-600); line-height: 1.4; }
.reg__count { font-size: 11px; color: var(--neutral-500); text-align: right; }
.reg__notice { padding: var(--space-3); background: var(--gold-50); border: 1px solid rgba(212,160,23,0.2); border-radius: var(--radius-md); font-size: var(--text-sm); color: var(--gold-800); line-height: 1.5; }
.reg__notice--info { background: var(--green-50); border-color: rgba(27,107,58,0.15); color: var(--green-800); }
.reg__consent { display: flex; gap: var(--space-3); align-items: flex-start; font-size: var(--text-sm); color: var(--neutral-700); line-height: 1.5; cursor: pointer; }
.reg__consent input { margin-top: 3px; width: 18px; height: 18px; accent-color: var(--green-600); flex-shrink: 0; }
.reg__consent a { color: var(--green-700); text-decoration: underline; }
.reg__actions { display: flex; gap: var(--space-3); }
.reg__grow { flex: 1; }
.reg__full { width: 100%; }
.sr-only { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip: rect(0,0,0,0); border: 0; }
@media (max-width: 768px) {
  .reg__roles, .reg__checks, .reg__row { grid-template-columns: 1fr; }
}
</style>
