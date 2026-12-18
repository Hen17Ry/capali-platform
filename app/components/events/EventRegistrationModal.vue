<template>
  <div v-if="modelValue" class="modal-overlay" @click.self="close">
    <div class="modal-content">
      <button class="modal-close" @click="close">✕</button>
      
      <h2 class="modal-title">{{ resumeToken ? 'Reprendre votre inscription' : 'Inscription à l\'événement' }}</h2>
      <p class="modal-subtitle">{{ event.title }}</p>
      <p v-if="resumeToken" class="resume-hint">Votre inscription est enregistrée : il reste à choisir le moyen de paiement.</p>
      
      <div v-if="event.isPaid" class="price-banner">
        Tarif : <strong>{{ event.priceEur }} €</strong>
      </div>
      
      <form v-if="!paymentPending" class="register-form" @submit.prevent="submitForm">
        <template v-if="!resumeToken">
        <div class="form-group">
          <label for="event-registration-modal-name" class="form-label">Nom complet *</label>
          <input id="event-registration-modal-name" v-model="form.name" type="text" class="form-input" required placeholder="Jean Dupont">
        </div>
        
        <div class="form-group">
          <label for="event-registration-modal-email" class="form-label">Adresse Email *</label>
          <input id="event-registration-modal-email" v-model="form.email" type="email" class="form-input" required placeholder="jean.dupont@example.com">
        </div>
        
        <div class="form-group">
          <label for="event-registration-modal-phone" class="form-label">Téléphone (Optionnel)</label>
          <input id="event-registration-modal-phone" v-model="form.phone" type="tel" class="form-input" placeholder="+229 ...">
        </div>
        
        <div class="form-group">
          <label for="event-registration-modal-profession" class="form-label">Profession / Études (Optionnel)</label>
          <input id="event-registration-modal-profession" v-model="form.profession" type="text" class="form-input" placeholder="Ex: Développeur Web">
        </div>
        </template>
        
        <div v-if="event.isPaid" class="form-group payment-methods">
          <label class="form-label">Moyen de paiement *</label>
          <div class="payment-options">
            <label class="payment-option" :class="{ 'is-active': form.paymentProvider === 'stripe' }">
              <input v-model="form.paymentProvider" type="radio" value="stripe" name="payment_method" required>
              <div class="option-content">
                <span class="option-title">Carte Bancaire (Stripe)</span>
                <span class="option-desc">Paiement international sécurisé</span>
              </div>
            </label>
            <label class="payment-option" :class="{ 'is-active': form.paymentProvider === 'kkiapay' }">
              <input v-model="form.paymentProvider" type="radio" value="kkiapay" name="payment_method" required>
              <div class="option-content">
                <span class="option-title">Mobile Money (Kkiapay)</span>
                <span class="option-desc">MTN, Moov, Wave (Afrique)</span>
              </div>
            </label>
          </div>
        </div>
        
        <div class="form-actions">
          <button type="button" class="btn btn--outline" @click="close">Annuler</button>
          <button type="submit" class="btn btn--primary" :disabled="loading">
            {{ loading ? 'Chargement...' : (event.isPaid ? 'Payer ' + event.priceEur + ' €' : 'S\'inscrire gratuitement') }}
          </button>
        </div>
      </form>
      
      <!-- Widget Container Kkiapay -->
      <div v-show="paymentPending && form.paymentProvider === 'kkiapay'" id="kkiapay-widget-container" />
    </div>
  </div>
</template>

<script setup lang="ts">
const props = defineProps<{
  modelValue: boolean
  event: any
  /** Lien de reprise reçu par email (#resume=…) : seul le paiement reprend, les coordonnées ne changent pas. */
  resumeToken?: string
}>()

const emit = defineEmits(['update:modelValue', 'success', 'resumed'])

const { user } = useAuth()
const { openWidget } = useKkiapay()

const form = reactive({
  name: user.value?.name || '',
  email: user.value?.email || '',
  phone: '',
  profession: '',
  paymentProvider: 'stripe'
})

const loading = ref(false)
const paymentPending = ref(false)
const attendeeIdRef = ref<string>('')

watch(() => props.modelValue, (val) => {
  if (val && user.value) {
    form.name = user.value.name || ''
    form.email = user.value.email || ''
  }
  if (!val) {
    paymentPending.value = false
  }
})

function close() {
  emit('update:modelValue', false)
}

async function submitForm() {
  loading.value = true
  try {
    const res = props.resumeToken
      ? await $fetch<any>(`/api/events/${props.event.id}/resume`, {
          method: 'POST',
          body: { token: props.resumeToken, paymentProvider: form.paymentProvider },
        })
      : await $fetch<any>(`/api/events/${props.event.id}/register`, {
          method: 'POST',
          body: form
        })

    if (res.status === 'check_email' || res.status === 'already_registered') {
      // Inscription existante pour cette adresse : l'information (ou un lien de reprise) part par email.
      alert(res.message || 'Vous êtes déjà inscrit à cet événement.')
      emit('resumed')
      close()
    } else if (res.status === 'free') {
      alert('Inscription réussie ! Vous recevrez un email de confirmation.')
      emit('success')
      close()
    } else if (res.status === 'pending') {
      if (res.provider === 'stripe') {
        window.location.href = res.checkoutUrl
      } else if (res.provider === 'kkiapay') {
        attendeeIdRef.value = res.attendeeId
        paymentPending.value = true
        await openKkiapay(res)
      }
    }
  } catch (err: any) {
    alert(err?.data?.message || err?.message || 'Erreur lors de l\'inscription.')
    // Lien de reprise déjà utilisé ou expiré : il ne servira plus.
    if (props.resumeToken) emit('resumed')
  } finally {
    loading.value = false
  }
}

// Paiement Mobile Money : paramètres (montant XOF, clé, bac à sable) fournis par le serveur.
async function openKkiapay(res: { attendeeId: string, amountXof: number, partnerId: string, publicKey: string, sandbox: boolean }) {
  await openWidget({
    amount: res.amountXof,
    key: res.publicKey,
    sandbox: res.sandbox,
    email: form.email,
    phone: form.phone,
    name: form.name,
    data: res.attendeeId,
    partnerId: res.partnerId,
    callback: `${window.location.origin}/events/${props.event.id}?payment=kkiapay_success&attendeeId=${res.attendeeId}`,
  })
  close()
}
</script>

<style scoped>
.modal-overlay {
  position: fixed; top: 0; left: 0; right: 0; bottom: 0;
  background: rgba(0, 0, 0, 0.6);
  backdrop-filter: blur(4px);
  display: flex; align-items: center; justify-content: center;
  z-index: 9999;
  padding: var(--space-4);
}

.modal-content {
  background: white;
  border-radius: var(--radius-xl);
  width: 100%;
  max-width: 500px;
  padding: var(--space-8);
  position: relative;
  box-shadow: 0 20px 25px -5px rgba(0, 0, 0, 0.1), 0 10px 10px -5px rgba(0, 0, 0, 0.04);
  max-height: 90vh;
  overflow-y: auto;
}

.modal-close {
  position: absolute; top: var(--space-4); right: var(--space-4);
  background: var(--neutral-100); border: none;
  width: 32px; height: 32px; border-radius: 50%;
  display: flex; align-items: center; justify-content: center;
  cursor: pointer; color: var(--neutral-600);
  transition: all 0.2s;
}

.modal-close:hover { background: var(--neutral-200); color: var(--neutral-900); }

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
  border: 1px solid var(--neutral-200); border-radius: var(--radius-md); 
  transition: all 0.2s; 
}
.form-input:focus { outline: none; border-color: var(--green-500); box-shadow: 0 0 0 3px rgba(27,107,58,0.1); }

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

.form-actions { display: flex; gap: var(--space-3); margin-top: var(--space-8); }
.form-actions button { flex: 1; }
</style>
