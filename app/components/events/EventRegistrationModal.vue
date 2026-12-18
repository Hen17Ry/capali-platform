<template>
  <UiBaseModal :model-value="modelValue" :title="resumeToken ? $t('content.registration.resume_title') : $t('content.registration.title')" @update:model-value="value => !value && close()">
    <p class="modal-subtitle">{{ event.title }}</p>
    <p v-if="resumeToken" class="resume-hint">{{ $t('content.registration.resume_hint') }}</p>
    <p v-if="isPaid" class="price-banner">{{ $t('content.registration.price', { price: format.money(event.priceEur ?? 0, 'EUR') }) }}</p>

    <p v-if="done" class="feedback" role="status">{{ done }}</p>
    <template v-else>
      <form v-if="!paymentPending" id="event-registration-form" class="register-form" @submit.prevent="submitForm">
        <template v-if="!resumeToken">
          <div class="form-group">
            <label for="reg-name" class="form-label">{{ $t('content.registration.name') }} <span aria-hidden="true">*</span></label>
            <input id="reg-name" v-model="form.name" type="text" class="form-input" required maxlength="255" autocomplete="name">
          </div>
          <div class="form-group">
            <label for="reg-email" class="form-label">{{ $t('content.registration.email') }} <span aria-hidden="true">*</span></label>
            <input id="reg-email" v-model="form.email" type="email" class="form-input" required autocomplete="email">
          </div>
          <div class="form-group">
            <label for="reg-phone" class="form-label">{{ $t('content.registration.phone') }}</label>
            <input id="reg-phone" v-model="form.phone" type="tel" class="form-input" maxlength="50" autocomplete="tel">
          </div>
          <div class="form-group">
            <label for="reg-profession" class="form-label">{{ $t('content.registration.profession') }}</label>
            <input id="reg-profession" v-model="form.profession" type="text" class="form-input" maxlength="255">
          </div>
        </template>

        <fieldset v-if="isPaid" class="form-group payment-methods">
          <legend class="form-label">{{ $t('content.registration.method') }} <span aria-hidden="true">*</span></legend>
          <p v-if="methods && !methods.stripe && !methods.kkiapay" class="feedback feedback--error">{{ $t('content.registration.no_method') }}</p>
          <div class="payment-options">
            <label v-if="!methods || methods.stripe" class="payment-option" :class="{ 'is-active': form.paymentProvider === 'stripe' }">
              <input v-model="form.paymentProvider" type="radio" value="stripe" name="payment_method" required>
              <span class="option-content">
                <span class="option-title">{{ $t('content.registration.card') }}</span>
                <span class="option-desc">{{ $t('content.registration.card_desc') }}</span>
              </span>
            </label>
            <label v-if="methods?.kkiapay" class="payment-option" :class="{ 'is-active': form.paymentProvider === 'kkiapay' }">
              <input v-model="form.paymentProvider" type="radio" value="kkiapay" name="payment_method" required>
              <span class="option-content">
                <span class="option-title">{{ $t('content.registration.mobile') }}</span>
                <span class="option-desc">{{ $t('content.registration.mobile_desc') }}</span>
              </span>
            </label>
          </div>
          <p v-if="methods?.kkiapay && methods.kkiapaySandbox && form.paymentProvider === 'kkiapay'" class="sandbox-note">{{ $t('content.registration.sandbox') }}</p>
        </fieldset>
        <p v-if="error" class="feedback feedback--error" role="alert">{{ error }}</p>
      </form>
      <!-- Widget Kkiapay -->
      <div v-show="paymentPending && form.paymentProvider === 'kkiapay'" id="kkiapay-widget-container" />
    </template>

    <template #footer>
      <button type="button" class="btn btn--outline" @click="close">{{ done ? $t('common.actions.close') : $t('common.actions.cancel') }}</button>
      <button v-if="!done && !paymentPending" type="submit" form="event-registration-form" class="btn btn--primary" :disabled="loading || (isPaid && !form.paymentProvider)">
        {{ loading ? $t('content.registration.loading') : (isPaid ? $t('content.registration.pay', { price: format.money(event.priceEur ?? 0, 'EUR') }) : $t('content.registration.free_submit')) }}
      </button>
    </template>
  </UiBaseModal>
</template>

<script setup lang="ts">
/**
 * Inscription à un événement (cahier des charges §4.5) : gratuite, ou payante par carte (Stripe Checkout) ou Mobile
 * Money (Kkiapay). Seuls les moyens de paiement configurés sont proposés ; la place n'est confirmée qu'après le
 * paiement, vérifié par le serveur.
 */
const props = defineProps<{
  modelValue: boolean
  event: { id: string, title: string, isPaid: boolean, priceEur: number | null }
  /** Lien de reprise reçu par email (#resume=…) : seul le paiement reprend, les coordonnées ne changent pas. */
  resumeToken?: string
}>()
const emit = defineEmits<{ 'update:modelValue': [value: boolean], success: [], resumed: [] }>()

interface RegisterResponse {
  status: 'free' | 'pending' | 'check_email' | 'already_registered'
  message?: string
  provider?: 'stripe' | 'kkiapay'
  checkoutUrl?: string
  attendeeId: string
  amountXof: number
  partnerId: string
  publicKey: string
  sandbox: boolean
}

const { t } = useI18n()
const localePath = useLocalePath()
const format = useLocaleFormat()
const { user } = useAuth()
const { openWidget } = useKkiapay()
const { methods, load: loadMethods } = usePaymentMethods()
const isPaid = computed(() => props.event.isPaid && (props.event.priceEur ?? 0) > 0)

const form = reactive({ name: '', email: '', phone: '', profession: '', paymentProvider: '' as '' | 'stripe' | 'kkiapay' })
const loading = ref(false)
const paymentPending = ref(false)
const error = ref('')
const done = ref('')

// Moyen proposé par défaut : le seul disponible, ou la carte.
watch(methods, (value) => {
  if (!value || form.paymentProvider) return
  form.paymentProvider = value.stripe ? 'stripe' : value.kkiapay ? 'kkiapay' : ''
}, { immediate: true })

watch(() => props.modelValue, (open) => {
  if (open) {
    if (isPaid.value) loadMethods()
    form.name = user.value?.name ?? form.name
    form.email = user.value?.email ?? form.email
    error.value = ''
    done.value = ''
  }
  else {
    paymentPending.value = false
  }
}, { immediate: true })

function close() {
  emit('update:modelValue', false)
}

async function submitForm() {
  loading.value = true
  error.value = ''
  try {
    const body = isPaid.value ? form : { ...form, paymentProvider: undefined }
    const res = props.resumeToken
      ? await $fetch<RegisterResponse>(`/api/events/${props.event.id}/resume`, { method: 'POST', body: { token: props.resumeToken, paymentProvider: form.paymentProvider } })
      : await $fetch<RegisterResponse>(`/api/events/${props.event.id}/register`, { method: 'POST', body })

    if (res.status === 'check_email' || res.status === 'already_registered') {
      // Inscription existante pour cette adresse : l'information (ou un lien de reprise) part par email.
      done.value = res.message ? translateApiMessage(res.message) : t('content.registration.already')
      emit('resumed')
    }
    else if (res.status === 'free') {
      done.value = t('content.registration.done_free')
      emit('success')
    }
    else if (res.provider === 'stripe' && res.checkoutUrl) {
      window.location.href = res.checkoutUrl
    }
    else if (res.provider === 'kkiapay') {
      paymentPending.value = true
      await openKkiapay(res)
    }
  }
  catch (err) {
    error.value = apiErrorMessage(err, t('content.registration.failed'))
    // Lien de reprise déjà utilisé ou expiré : il ne servira plus.
    if (props.resumeToken) emit('resumed')
  }
  finally {
    loading.value = false
  }
}

// Paiement Mobile Money : paramètres (montant XOF, clé, bac à sable) fournis par le serveur.
async function openKkiapay(res: RegisterResponse) {
  const returnPath = localePath(`/events/${props.event.id}`)
  await openWidget({
    amount: res.amountXof,
    key: res.publicKey,
    sandbox: res.sandbox,
    email: form.email,
    phone: form.phone,
    name: form.name,
    data: res.attendeeId,
    partnerId: res.partnerId,
    callback: `${window.location.origin}${returnPath}?payment=kkiapay_success&attendeeId=${res.attendeeId}`,
  })
  close()
}
</script>

<style scoped>
.feedback { margin: var(--space-3) 0; padding: var(--space-3) var(--space-4); border-radius: var(--radius-md); background: var(--green-50); color: var(--green-700); font-size: var(--text-sm); }
.feedback--error { background: var(--red-50); color: var(--red-600); }
.payment-methods { border: none; padding: 0; margin: 0 0 var(--space-4); }
.sandbox-note { margin-top: var(--space-2); font-size: 12px; color: var(--gold-800); }




.modal-title { font-size: var(--text-xl); font-weight: 700; color: var(--neutral-900); margin-bottom: var(--space-1); }
.modal-subtitle { font-size: var(--text-sm); color: var(--neutral-500); margin-bottom: var(--space-6); font-family: var(--font-serif); }

.price-banner {
  background: var(--gold-50);
  border: 1px solid var(--gold-200);
  color: var(--gold-800);
  padding: var(--space-3);
  border-radius: var(--radius-md);
  margin-bottom: var(--space-6);
  text-align: center;
  font-size: var(--text-lg);
}

.form-group { margin-bottom: var(--space-5); }
.form-label { display: block; font-size: var(--text-sm); font-weight: 600; color: var(--neutral-700); margin-bottom: var(--space-2); }
.form-input { 
  width: 100%; padding: var(--space-3); 
  border: 1px solid var(--color-border-input); border-radius: var(--radius-md); 
  transition: all 0.2s; 
}
.form-input:focus { outline: var(--focus-ring);
  outline-offset: 1px; border-color: var(--green-500); box-shadow: 0 0 0 3px rgba(27,107,58,0.1); }

.payment-options { display: flex; flex-direction: column; gap: var(--space-3); }
.payment-option {
  display: flex; gap: var(--space-3); align-items: flex-start;
  padding: var(--space-4); border: 2px solid var(--neutral-200);
  border-radius: var(--radius-md); cursor: pointer; transition: all 0.2s;
}
.payment-option:hover { border-color: var(--neutral-300); }
.payment-option.is-active { border-color: var(--green-600); background: var(--green-50); }
.payment-option input { margin-top: 4px; accent-color: var(--green-600); }
.option-content { display: flex; flex-direction: column; }
.option-title { font-weight: 600; color: var(--neutral-900); }
.option-desc { font-size: 13px; color: var(--neutral-500); }

</style>
