<template>
  <section class="settings-card" aria-labelledby="external-title">
    <h2 id="external-title" class="settings-card__title">{{ $t('account.external.title') }}</h2>
    <div class="settings-card__body">
      <p v-if="notice" class="settings-card__message" :class="{ 'settings-card__message--error': notice.error }" role="status">{{ notice.text }}</p>
      <div class="external-row">
        <div>
          <p class="external-row__name">{{ $t('account.external.google') }}</p>
          <p class="settings-card__hint">
            {{ google ? $t('account.external.linked_as', { email: google.email, date: format.date(google.linkedAt) }) : (available ? $t('account.external.not_linked') : $t('account.external.unavailable')) }}
          </p>
        </div>
        <button v-if="google" type="button" class="btn btn--outline btn--sm" :disabled="busy" @click="unlink">{{ $t('account.external.unlink') }}</button>
        <AccountGoogleButton v-else-if="available" mode="link" :label="$t('account.external.link')" class="external-row__link" />
      </div>
    </div>
  </section>
</template>

<script setup lang="ts">
/** Comptes externes associés (Google) : association, dissociation et résultat du retour de Google (?google=). */
const props = defineProps<{ google: { email: string | null, linkedAt: string } | null, available: boolean, hasPassword: boolean }>()
const emit = defineEmits<{ changed: [] }>()
const { t, te } = useI18n()
const confirm = useConfirm()
const format = useLocaleFormat()
const route = useRoute()
const busy = ref(false)
const localNotice = ref<{ text: string, error: boolean } | null>(null)

const notice = computed(() => {
  if (localNotice.value) return localNotice.value
  const code = route.query.google
  if (typeof code !== 'string' || !te(`auth.google.outcomes.${code}`)) return null
  return { text: t(`auth.google.outcomes.${code}`), error: code !== 'linked' }
})

async function unlink() {
  if (!props.hasPassword) {
    localNotice.value = { text: t('account.external.unlink_needs_password'), error: true }
    return
  }
  if (!(await confirm({ title: t('account.external.unlink_dialog.title'), message: t('account.external.unlink_confirm'), confirmLabel: t('account.external.unlink_dialog.confirm'), tone: 'danger' }))) return
  busy.value = true
  try {
    await $fetch('/api/auth/google/unlink', { method: 'POST' })
    localNotice.value = { text: t('account.external.unlinked'), error: false }
    emit('changed')
  }
  catch (failure) {
    localNotice.value = { text: apiErrorMessage(failure), error: true }
  }
  finally {
    busy.value = false
  }
}
</script>

<style scoped>
@import '~/assets/css/settings-card.css';
.external-row { display: flex; align-items: center; justify-content: space-between; gap: var(--space-4); flex-wrap: wrap; }
.external-row__name { font-weight: 700; color: var(--neutral-900); }
.external-row__link { flex: 0 1 300px; }
</style>
