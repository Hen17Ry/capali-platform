<template>
  <section class="settings-card" aria-labelledby="password-title">
    <h2 id="password-title" class="settings-card__title">{{ $t('account.password.title') }}</h2>
    <div class="settings-card__body">
      <form v-if="hasPassword" class="password-form" @submit.prevent="change">
        <p class="settings-card__hint">{{ $t('account.password.sessions_note') }}</p>
        <div class="field">
          <label for="pw-current">{{ $t('account.password.current') }}</label>
          <input id="pw-current" v-model="form.currentPassword" type="password" autocomplete="current-password" required :aria-invalid="Boolean(fieldErrors.currentPassword)" :aria-describedby="fieldErrors.currentPassword ? 'pw-current-error' : undefined">
          <p v-if="fieldErrors.currentPassword" id="pw-current-error" class="field__error">{{ fieldErrors.currentPassword }}</p>
        </div>
        <div class="field">
          <label for="pw-new">{{ $t('account.password.new') }}</label>
          <input id="pw-new" v-model="form.newPassword" type="password" autocomplete="new-password" minlength="12" required aria-describedby="pw-new-hint" :aria-invalid="Boolean(fieldErrors.newPassword)">
          <p id="pw-new-hint" class="settings-card__hint">{{ fieldErrors.newPassword || $t('account.password.hint') }}</p>
        </div>
        <div class="field">
          <label for="pw-confirm">{{ $t('account.password.confirm') }}</label>
          <input id="pw-confirm" v-model="form.confirmPassword" type="password" autocomplete="new-password" required :aria-invalid="Boolean(fieldErrors.confirmPassword)">
          <p v-if="fieldErrors.confirmPassword" class="field__error">{{ fieldErrors.confirmPassword }}</p>
        </div>
        <p v-if="message" class="settings-card__message" :class="{ 'settings-card__message--error': failed }" role="status">{{ message }}</p>
        <div>
          <button type="submit" class="btn btn--primary btn--sm" :disabled="busy" :aria-busy="busy">{{ busy ? $t('account.password.submitting') : $t('account.password.submit') }}</button>
        </div>
      </form>
      <div v-else class="password-none">
        <p>{{ $t('account.password.none') }}</p>
        <p class="settings-card__hint">{{ $t('account.password.set_hint') }}</p>
        <p v-if="message" class="settings-card__message" role="status">{{ message }}</p>
        <div>
          <button type="button" class="btn btn--outline btn--sm" :disabled="busy" @click="sendSetLink">{{ $t('account.password.set') }}</button>
        </div>
      </div>
    </div>
  </section>
</template>

<script setup lang="ts">
/**
 * Changement du mot de passe depuis le profil (PD-07). Compte créé avec Google (sans mot de passe) : lien
 * « Définir un mot de passe » envoyé par email (même parcours que « mot de passe oublié »).
 */
const props = defineProps<{ hasPassword: boolean, email: string }>()
const { t } = useI18n()
const form = reactive({ currentPassword: '', newPassword: '', confirmPassword: '' })
const fieldErrors = reactive({ currentPassword: '', newPassword: '', confirmPassword: '' } as Record<string, string>)
const busy = ref(false)
const message = ref('')
const failed = ref(false)

function resetErrors() {
  for (const key of Object.keys(fieldErrors)) fieldErrors[key] = ''
  message.value = ''
  failed.value = false
}

async function change() {
  resetErrors()
  if (form.newPassword !== form.confirmPassword) {
    fieldErrors.confirmPassword = t('account.password.mismatch')
    return
  }
  busy.value = true
  try {
    await $fetch('/api/user/password', { method: 'POST', body: form })
    form.currentPassword = ''
    form.newPassword = ''
    form.confirmPassword = ''
    message.value = t('account.password.done')
  }
  catch (failure) {
    const issues = (failure as { data?: { data?: { issues?: Array<{ path: string, message: string }> } } }).data?.data?.issues ?? []
    for (const issue of issues) fieldErrors[issue.path] = translateApiMessage(issue.message)
    if (!issues.length) {
      failed.value = true
      message.value = apiErrorMessage(failure)
    }
  }
  finally {
    busy.value = false
  }
}

async function sendSetLink() {
  resetErrors()
  busy.value = true
  try {
    await $fetch('/api/auth/forgot-password', { method: 'POST', body: { email: props.email } })
    message.value = t('account.password.set_sent')
  }
  catch (failure) {
    message.value = apiErrorMessage(failure)
  }
  finally {
    busy.value = false
  }
}
</script>

<style scoped>
@import '~/assets/css/settings-card.css';
.password-form, .password-none { display: flex; flex-direction: column; gap: var(--space-4); max-width: 420px; font-size: var(--text-sm); color: var(--neutral-700); }
</style>
