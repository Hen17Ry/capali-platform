<template>
  <UiBaseModal :model-value="isOpen" :title="$t('content.donation.title')" max-width="520px" @update:model-value="value => !value && close()">
    <p class="donation-modal__subtitle">{{ $t('content.donation.subtitle') }}</p>
    <p v-if="notice" class="donation-notice" role="status">{{ notice }}</p>

    <!-- Étape 1 : moyen de paiement (seuls ceux configurés sur le serveur sont proposés) -->
    <div v-if="step === 'method'" class="donation-modal__step">
      <h3 class="step-title">{{ $t('content.donation.method_title') }}</h3>
      <p v-if="!methods" class="donation-muted" role="status">{{ $t('content.donation.loading_methods') }}</p>
      <p v-else-if="!methods.stripe && !methods.kkiapay" class="donation-error" role="alert">{{ $t('content.donation.no_method') }}</p>
      <div v-else class="payment-methods">
        <button v-if="methods.stripe" type="button" class="payment-method-btn stripe" @click="selectMethod('stripe')">
          <span class="method-icon" aria-hidden="true">💳</span>
          <span class="method-info">
            <span class="method-name">{{ $t('content.donation.card') }}</span>
            <span class="method-desc">{{ $t('content.donation.card_desc') }}</span>
          </span>
        </button>
        <button v-if="methods.kkiapay" type="button" class="payment-method-btn kkiapay" @click="selectMethod('kkiapay')">
          <span class="method-icon" aria-hidden="true">📱</span>
          <span class="method-info">
            <span class="method-name">{{ $t('content.donation.mobile') }}</span>
            <span class="method-desc">{{ $t('content.donation.mobile_desc') }}</span>
            <span v-if="methods.kkiapaySandbox" class="method-desc method-desc--sandbox">{{ $t('content.donation.sandbox') }}</span>
          </span>
        </button>
      </div>
    </div>

    <!-- Étape 2 : coordonnées et montant -->
    <div v-else class="donation-modal__step">
      <button type="button" class="back-btn" @click="step = 'method'"><span aria-hidden="true">&larr;</span> {{ $t('content.donation.back') }}</button>
      <form id="donation-form" class="donation-form" novalidate @submit.prevent="submitDonation">
        <div class="form-row">
          <div class="form-group">
            <label for="donation-first-name">{{ $t('content.donation.first_name') }}</label>
            <input id="donation-first-name" v-model.trim="form.firstName" type="text" required maxlength="100" autocomplete="given-name">
          </div>
          <div class="form-group">
            <label for="donation-last-name">{{ $t('content.donation.last_name') }}</label>
            <input id="donation-last-name" v-model.trim="form.lastName" type="text" required maxlength="100" autocomplete="family-name">
          </div>
        </div>
        <div class="form-group">
          <label for="donation-email">{{ $t('content.donation.email') }}</label>
          <input id="donation-email" v-model.trim="form.email" type="email" required autocomplete="email" aria-describedby="donation-email-hint">
          <p id="donation-email-hint" class="donation-muted">{{ $t('content.donation.email_hint') }}</p>
        </div>
        <fieldset class="form-group mt-4">
          <legend class="amount-legend">{{ $t('content.donation.amount') }}</legend>
          <div class="amount-grid">
            <button
              v-for="amount in predefinedAmounts"
              :key="amount"
              type="button"
              class="amount-btn"
              :class="{ 'amount-btn--active': !isCustomAmount && form.amount === amount }"
              :aria-pressed="!isCustomAmount && form.amount === amount"
              @click="selectAmount(amount)"
            >
              {{ format.money(amount, 'EUR') }}
            </button>
            <button type="button" class="amount-btn amount-btn--custom" :class="{ 'amount-btn--active': isCustomAmount }" :aria-pressed="isCustomAmount" @click="isCustomAmount = true">
              {{ $t('content.donation.other') }}
            </button>
          </div>
          <div v-if="isCustomAmount" class="custom-amount-wrapper mt-3">
            <label for="donation-custom" class="donation-muted">{{ $t('content.donation.custom_label') }}</label>
            <input id="donation-custom" v-model.number="form.amount" type="number" min="1" max="10000" step="1" class="custom-amount-input" required>
          </div>
        </fieldset>
        <p v-if="error" class="donation-error" role="alert">{{ error }}</p>
      </form>
    </div>

    <template v-if="step === 'details'" #footer>
      <button type="submit" form="donation-form" class="btn btn--primary btn--full" :disabled="isLoading">
        {{ isLoading ? $t('content.donation.preparing') : $t('content.donation.submit', { amount: format.money(validAmount ? form.amount : 0, 'EUR') }) }}
      </button>
    </template>
  </UiBaseModal>
</template>

<script setup lang="ts">
/**
 * Don (cahier des charges §4.7) : carte bancaire (Stripe Checkout) ou Mobile Money (Kkiapay). Le montant est
 * enregistré et vérifié par le serveur ; la page de retour n'affiche un don confirmé qu'après cette vérification.
 */
const { isOpen, open, close } = useDonationModal()
const { t } = useI18n()
const format = useLocaleFormat()
const localePath = useLocalePath()
const route = useRoute()
const router = useRouter()
const { methods, load: loadMethods } = usePaymentMethods()

const step = ref<'method' | 'details'>('method')
const selectedMethod = ref<'stripe' | 'kkiapay' | null>(null)
const isLoading = ref(false)
const error = ref('')
const notice = ref('')
const predefinedAmounts = [2, 5, 10, 20, 50]
const isCustomAmount = ref(false)
const form = reactive({ firstName: '', lastName: '', email: '', amount: 10 })
const validAmount = computed(() => Number.isInteger(form.amount) && form.amount >= 1 && form.amount <= 10_000)

watch(isOpen, (value) => {
  if (!value) {
    notice.value = ''
    return
  }
  step.value = 'method'
  isLoading.value = false
  error.value = ''
  loadMethods()
})

// Retour d'un paiement Stripe annulé : on le dit, sans rien enregistrer.
onMounted(() => {
  if (route.query.donate_cancelled !== 'true') return
  notice.value = t('content.donation.cancelled')
  open()
  const { donate_cancelled: _cancelled, ...query } = route.query
  router.replace({ query })
})

function selectMethod(method: 'stripe' | 'kkiapay') {
  selectedMethod.value = method
  step.value = 'details'
}

function selectAmount(amount: number) {
  isCustomAmount.value = false
  form.amount = amount
}

async function submitDonation() {
  error.value = ''
  if (!validAmount.value) {
    error.value = t('content.donation.invalid_amount')
    return
  }
  const formElement = document.getElementById('donation-form') as HTMLFormElement | null
  if (formElement && !formElement.reportValidity()) return
  isLoading.value = true
  try {
    if (selectedMethod.value === 'stripe') await submitStripe()
    else if (selectedMethod.value === 'kkiapay') await submitKkiapay()
  }
  catch (err) {
    error.value = apiErrorMessage(err, t('content.donation.failed'))
  }
  finally {
    isLoading.value = false
  }
}

async function submitStripe() {
  const res = await $fetch<{ url: string | null }>('/api/donate/stripe', { method: 'POST', body: form })
  if (!res.url) throw new Error('checkout_unavailable')
  window.location.href = res.url
}

const { openWidget } = useKkiapay()
async function submitKkiapay() {
  // Le serveur enregistre le don en attente et calcule le montant en XOF.
  const res = await $fetch<{ id: string, amountXof: number, partnerId: string, publicKey: string, sandbox: boolean }>('/api/donate/kkiapay', { method: 'POST', body: form })
  await openWidget({
    amount: res.amountXof,
    key: res.publicKey,
    sandbox: res.sandbox,
    email: form.email,
    name: `${form.firstName} ${form.lastName}`,
    data: res.id,
    partnerId: res.partnerId,
    callback: `${window.location.origin}${localePath('/donate/success')}?method=kkiapay&donation_id=${res.id}`,
  })
  close()
}
</script>

<style scoped>
.donation-notice { margin-bottom: var(--space-4); padding: var(--space-3) var(--space-4); border-radius: var(--radius-md); background: var(--gold-50, #fdf8e8); color: var(--neutral-800); font-size: var(--text-sm); }
.donation-error { margin-top: var(--space-3); color: var(--red-600); font-size: var(--text-sm); }
.donation-muted { margin-top: var(--space-1); font-size: 12px; color: var(--neutral-500); }
.method-desc--sandbox { color: var(--gold-800, #8a6d1a); }
.amount-legend { font-size: var(--text-sm); font-weight: 600; color: var(--neutral-700); margin-bottom: var(--space-2); }
fieldset.form-group { border: none; padding: 0; margin-left: 0; margin-right: 0; }


@keyframes modal-up {
  from { opacity: 0; transform: translateY(40px) scale(0.95); }
  to { opacity: 1; transform: translateY(0) scale(1); }
}




.donation-modal__subtitle {
  font-size: var(--text-sm);
  opacity: 0.9;
  line-height: 1.5;
}

.donation-modal__step {
  padding: var(--space-6) var(--space-8) var(--space-8);
  overflow-y: auto;
}

.step-title {
  font-size: var(--text-lg);
  font-weight: 600;
  color: var(--neutral-900);
  margin-bottom: var(--space-4);
  text-align: center;
}

/* Payment Methods */
.payment-methods {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
}

.payment-method-btn {
  display: flex;
  align-items: center;
  gap: var(--space-4);
  padding: var(--space-4);
  background: var(--neutral-0);
  border: 1px solid var(--neutral-200);
  border-radius: var(--radius-xl);
  text-align: left;
  transition: all 0.2s;
}
.payment-method-btn:hover {
  border-color: var(--green-500);
  box-shadow: 0 4px 12px rgba(0,0,0,0.05);
  transform: translateY(-2px);
}

.method-icon {
  font-size: 28px;
  width: 48px;
  height: 48px;
  display: flex;
  align-items: center;
  justify-content: center;
  background: var(--neutral-100);
  border-radius: 50%;
}

.method-name {
  display: block;
  font-weight: 600;
  color: var(--neutral-900);
  font-size: var(--text-base);
}

.method-desc {
  display: block;
  font-size: var(--text-xs);
  color: var(--neutral-500);
  margin-top: 2px;
}

/* Forms */
.back-btn {
  display: flex;
  align-items: center;
  gap: 4px;
  color: var(--neutral-500);
  font-size: var(--text-sm);
  font-weight: 500;
  margin-bottom: var(--space-4);
  transition: color 0.2s;
}
.back-btn:hover { color: var(--neutral-900); }

.form-row {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: var(--space-4);
}

.form-group {
  margin-bottom: var(--space-4);
}
.form-group label {
  display: block;
  font-size: var(--text-sm);
  font-weight: 600;
  color: var(--neutral-700);
  margin-bottom: 6px;
}
.form-group input {
  width: 100%;
  padding: 10px 14px;
  border: 1px solid var(--color-border-input);
  border-radius: var(--radius-lg);
  font-size: var(--text-base);
  transition: all 0.2s;
  outline: none;
}
.form-group input:focus {
  border-color: var(--green-500);
  box-shadow: 0 0 0 3px rgba(45, 106, 79, 0.1);
}

.amount-grid {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: var(--space-3);
}

.amount-btn {
  padding: 12px 8px;
  background: var(--neutral-50);
  border: 1px solid var(--neutral-200);
  border-radius: var(--radius-lg);
  font-weight: 600;
  color: var(--neutral-700);
  transition: all 0.2s;
}
.amount-btn:hover {
  background: var(--neutral-100);
}
.amount-btn--active {
  background: var(--green-600) !important;
  color: white !important;
  border-color: var(--green-700) !important;
}

.custom-amount-wrapper {
  position: relative;
  display: flex;
  align-items: center;
}
.currency-symbol {
  position: absolute;
  left: 14px;
  color: var(--neutral-500);
  font-weight: 600;
}
.custom-amount-input {
  padding-left: 32px !important;
}

.kkiapay-placeholder {
  text-align: center;
  padding: var(--space-8) 0;
  color: var(--neutral-500);
}

.btn--full {
  width: 100%;
  display: flex;
  justify-content: center;
  padding: 12px;
  font-size: var(--text-base);
}
</style>
