<template>
  <div>
    <div class="admin-page-header">
      <div>
        <NuxtLinkLocale to="/admin/users" class="back-link"><span aria-hidden="true">←</span> {{ $t('admin.users.back') }}</NuxtLinkLocale>
        <h1 class="admin-page-title">{{ member?.name ?? $t('admin.users.fallback_name') }}</h1>
        <p class="admin-page-desc">{{ member?.email }}</p>
      </div>
      <div v-if="member && !isSelf" class="header-actions">
        <button type="button" class="btn btn--outline btn--sm" :disabled="busy" @click="warnModal.open = true">{{ $t('admin.users.warn') }}</button>
        <button v-if="!member.suspendedAt" type="button" class="btn btn--warm btn--sm" :disabled="busy" @click="setSuspended(true)">{{ $t('admin.users.suspend') }}</button>
        <button v-else type="button" class="btn btn--primary btn--sm" :disabled="busy" @click="setSuspended(false)">{{ $t('admin.users.unsuspend') }}</button>
        <!-- Un compte administrateur ne se supprime pas directement (PD-13) : retirer d'abord le rôle. -->
        <button v-if="!member.isAdmin" type="button" class="btn btn--danger-outline btn--sm" :disabled="busy" @click="openDelete">{{ $t('admin.users.delete') }}</button>
        <p v-else class="header-note">{{ $t('admin.users.admin_not_deletable') }}</p>
      </div>
    </div>

    <p v-if="feedback" class="feedback" role="status">{{ feedback }}</p>
    <p v-if="actionError" class="feedback feedback--error" role="alert">{{ actionError }}</p>

    <div v-if="member" class="detail-grid">
      <section class="detail-card">
        <h2 class="detail-card__title">{{ $t('admin.users.info') }}</h2>
        <dl>
          <div class="detail-row"><dt class="detail-label">{{ $t('admin.users.name') }}</dt><dd>{{ member.name || '—' }}</dd></div>
          <div class="detail-row"><dt class="detail-label">{{ $t('admin.users.email') }}</dt><dd>{{ member.email }}</dd></div>
          <div class="detail-row"><dt class="detail-label">{{ $t('admin.users.status') }}</dt><dd><span class="status-badge" :class="`status-badge--${member.status}`">{{ statusLabel(member.status) }}</span></dd></div>
          <div class="detail-row"><dt class="detail-label">{{ $t('admin.users.admin') }}</dt><dd>{{ member.isAdmin ? $t('admin.common.yes') : $t('admin.common.no') }}</dd></div>
          <div class="detail-row"><dt class="detail-label">{{ $t('admin.users.domain') }}</dt><dd>{{ member.domain || '—' }}</dd></div>
          <div class="detail-row"><dt class="detail-label">{{ $t('admin.users.city') }}</dt><dd>{{ member.cityCurrentFr || '—' }}</dd></div>
          <div class="detail-row"><dt class="detail-label">{{ $t('admin.users.joined') }}</dt><dd>{{ format.longDate(member.createdAt) }}</dd></div>
          <div v-if="member.suspendedAt" class="detail-row"><dt class="detail-label">{{ $t('admin.users.suspended_on') }}</dt><dd class="text-danger">{{ format.longDate(member.suspendedAt) }}</dd></div>
          <div class="detail-row"><dt class="detail-label">{{ $t('admin.users.verified') }}</dt><dd>{{ member.emailVerifiedAt ? $t('admin.common.yes') : $t('admin.common.no') }}</dd></div>
        </dl>
      </section>

      <section v-if="member.mentorProfile" class="detail-card">
        <h2 class="detail-card__title">{{ $t('admin.users.mentor_profile') }}</h2>
        <dl>
          <div class="detail-row"><dt class="detail-label">{{ $t('admin.users.review') }}</dt><dd>{{ $t(`admin.mentors.status.${member.mentorProfile.isValidated && member.mentorProfile.isPaused ? 'paused' : member.mentorProfile.reviewStatus}`) }}</dd></div>
          <div class="detail-row"><dt class="detail-label">{{ $t('admin.users.city') }}</dt><dd>{{ member.mentorProfile.cityInFrance || '—' }}</dd></div>
          <div class="detail-row"><dt class="detail-label">{{ $t('admin.users.max_mentees') }}</dt><dd>{{ member.mentorProfile.maxMentees }}</dd></div>
          <div class="detail-row"><dt class="detail-label">{{ $t('admin.users.hours') }}</dt><dd>{{ member.mentorProfile.availableHoursMonth ?? '—' }}</dd></div>
          <div class="detail-row"><dt class="detail-label">{{ $t('admin.users.formats') }}</dt><dd>{{ formats }}</dd></div>
        </dl>
        <template v-if="member.mentorProfile.presentation">
          <h3 class="detail-label detail-subtitle">{{ $t('admin.users.presentation') }}</h3>
          <p class="detail-text">{{ member.mentorProfile.presentation }}</p>
        </template>
        <NuxtLinkLocale :to="{ path: '/admin/mentors', query: { filter: 'all' } }" class="detail-link">{{ $t('admin.nav.mentors') }}</NuxtLinkLocale>
      </section>

      <section class="detail-card detail-card--wide">
        <h2 class="detail-card__title">{{ $t('admin.users.history') }}</h2>
        <AdminAuditTable :target-id="String(route.params.id)" compact />
      </section>
    </div>

    <UiBaseModal v-model="warnModal.open" :title="$t('admin.users.warn_title')">
      <p>{{ $t('admin.users.warn_intro') }}</p>
      <label for="warn-text" class="modal-label">{{ $t('admin.users.warn_message') }}</label>
      <textarea id="warn-text" v-model="warnModal.message" class="form-textarea" rows="5" minlength="10" maxlength="1000" />
      <template #footer>
        <button type="button" class="btn btn--outline" @click="warnModal.open = false">{{ $t('common.actions.cancel') }}</button>
        <button type="button" class="btn btn--primary" :disabled="busy || warnModal.message.trim().length < 10" @click="sendWarning">{{ $t('admin.users.warn_send') }}</button>
      </template>
    </UiBaseModal>

    <UiBaseModal v-model="deleteModal.open" :title="$t('admin.users.delete_title')" describedby="delete-intro">
      <form id="delete-form" class="delete-form" novalidate @submit.prevent="deleteAccount">
        <p id="delete-intro">{{ $t('admin.users.delete_intro', { name: member?.name ?? '' }) }}</p>
        <p class="delete-form__alt">{{ $t('admin.users.delete_alternative') }}</p>
        <p v-if="deleteModal.error" class="form-error" role="alert">{{ deleteModal.error }}</p>

        <div class="field">
          <label for="delete-reason">{{ $t('admin.users.delete_reason') }}</label>
          <textarea id="delete-reason" v-model="deleteModal.reason" class="form-textarea" rows="3" minlength="10" maxlength="500" required aria-describedby="delete-reason-hint" />
          <p id="delete-reason-hint" class="form-hint">{{ $t('admin.users.delete_reason_hint') }}</p>
        </div>
        <div v-if="hasPassword" class="field">
          <label for="delete-password">{{ $t('admin.users.delete_password') }}</label>
          <input id="delete-password" v-model="deleteModal.password" type="password" class="form-input" autocomplete="current-password" required :aria-invalid="deleteModal.passwordInvalid ? 'true' : undefined" aria-describedby="delete-password-hint">
          <p id="delete-password-hint" class="form-hint">{{ $t('admin.users.delete_password_hint') }}</p>
        </div>
        <p v-else class="form-hint">{{ $t('admin.users.delete_recent_login') }}</p>
        <div class="field">
          <label for="delete-word">{{ $t('admin.users.delete_type', { word: deleteWord }) }}</label>
          <input id="delete-word" v-model="deleteModal.word" class="form-input" autocomplete="off" autocapitalize="characters" spellcheck="false" required>
        </div>
      </form>
      <template #footer>
        <button type="button" class="btn btn--secondary" @click="deleteModal.open = false">{{ $t('common.actions.cancel') }}</button>
        <button type="submit" form="delete-form" class="btn btn--danger" :disabled="!canDelete" :aria-busy="busy ? 'true' : undefined">{{ $t('admin.users.delete_confirm') }}</button>
      </template>
    </UiBaseModal>
  </div>
</template>

<script setup lang="ts">
/** Fiche d'un membre : suspension, avertissement, suppression (confirmation saisie) et historique des actions. */
definePageMeta({ layout: 'admin' })

interface AdminMember {
  id: string
  name: string
  email: string
  status: string
  isAdmin: boolean
  domain: string | null
  cityCurrentFr: string | null
  createdAt: string
  suspendedAt: string | null
  emailVerifiedAt: string | null
  mentorProfile: {
    cityInFrance: string | null
    maxMentees: number
    availableHoursMonth: number | null
    acceptsRemote: boolean
    acceptsInperson: boolean
    isValidated: boolean
    isPaused: boolean
    reviewStatus: string
    presentation: string | null
  } | null
}

const { t } = useI18n()
const confirm = useConfirm()
const toast = useToast()
const route = useRoute()
const localePath = useLocalePath()
const format = useLocaleFormat()
const { statusLabel } = useLabels()
const { user } = useAuth()
const { data: response, refresh } = await useFetch<{ data: AdminMember }>(`/api/admin/users/${route.params.id}`)
const member = computed(() => response.value?.data)
const isSelf = computed(() => user.value?.id === member.value?.id)
useSeoMeta({ title: () => member.value?.name ?? t('admin.users.fallback_name') })

const formats = computed(() => {
  const profile = member.value?.mentorProfile
  const list = [profile?.acceptsRemote && t('mentoring.directory.remote'), profile?.acceptsInperson && t('mentoring.directory.inperson')].filter(Boolean)
  return list.length ? list.join(', ') : '—'
})

const busy = ref(false)
const feedback = ref('')
const actionError = ref('')

async function act(request: () => Promise<unknown>, success: string) {
  busy.value = true
  feedback.value = ''
  actionError.value = ''
  try {
    await request()
    feedback.value = success
    return true
  }
  catch (error) {
    actionError.value = apiErrorMessage(error, t('admin.common.action_failed'))
    return false
  }
  finally {
    busy.value = false
  }
}

async function setSuspended(suspend: boolean) {
  const kind = suspend ? 'suspend' : 'unsuspend'
  const confirmed = await confirm({
    title: t(`admin.users.dialog.${kind}.title`),
    message: t(`admin.users.${kind}_confirm`),
    confirmLabel: t(`admin.users.dialog.${kind}.confirm`),
    tone: suspend ? 'danger' : 'primary',
  })
  if (!confirmed) return
  const ok = await act(
    () => $fetch(`/api/admin/users/${route.params.id}`, { method: 'PATCH', body: { action: suspend ? 'suspend' : 'unsuspend' } }),
    t(suspend ? 'admin.users.suspended' : 'admin.users.unsuspended'),
  )
  if (ok) await refresh()
}

const warnModal = reactive({ open: false, message: '' })
async function sendWarning() {
  const ok = await act(
    () => $fetch(`/api/admin/users/${route.params.id}/warn`, { method: 'POST', body: { message: warnModal.message.trim() } }),
    t('admin.users.warned'),
  )
  if (ok) Object.assign(warnModal, { open: false, message: '' })
}

// Suppression (PD-13) : motif, mot de passe de l'administrateur (ou connexion Google récente) et mot saisi.
const deleteWord = computed(() => t('admin.users.delete_word'))
const { data: me } = await useFetch<{ data: { hasPassword?: boolean } }>('/api/user/profile', { key: 'admin-self-profile' })
const hasPassword = computed(() => me.value?.data?.hasPassword !== false)
const deleteModal = reactive({ open: false, word: '', reason: '', password: '', error: '', passwordInvalid: false })
const canDelete = computed(() => !busy.value
  && deleteModal.word.trim().toUpperCase() === deleteWord.value
  && deleteModal.reason.trim().length >= 10
  && (!hasPassword.value || deleteModal.password.length > 0))
function openDelete() {
  Object.assign(deleteModal, { open: true, word: '', reason: '', password: '', error: '', passwordInvalid: false })
}
async function deleteAccount() {
  if (!canDelete.value) return
  busy.value = true
  deleteModal.error = ''
  deleteModal.passwordInvalid = false
  try {
    await $fetch(`/api/admin/users/${route.params.id}`, {
      method: 'DELETE',
      body: { confirmation: deleteModal.word.trim().toUpperCase(), reason: deleteModal.reason.trim(), password: deleteModal.password || undefined },
    })
    deleteModal.open = false
    toast.success(t('admin.users.deleted'))
    await navigateTo(localePath('/admin/users'))
  }
  catch (error) {
    deleteModal.passwordInvalid = apiErrorField(error) === 'password'
    deleteModal.error = apiErrorMessage(error, t('admin.common.action_failed'))
  }
  finally {
    busy.value = false
  }
}
</script>

<style scoped>
.feedback { margin-bottom: var(--space-4); padding: var(--space-3) var(--space-4); border-radius: var(--radius-md); background: var(--green-50); color: var(--green-700); font-size: var(--text-sm); }
.feedback--error { background: var(--red-50); color: var(--red-600); }
.detail-row dd { margin: 0; text-align: right; }
.detail-card--wide { grid-column: 1 / -1; }
.detail-subtitle { font-size: var(--text-sm); margin-top: var(--space-3); }
.detail-link { display: inline-block; margin-top: var(--space-3); font-size: var(--text-sm); color: var(--green-700); text-decoration: underline; }
.modal-label { display: block; margin: var(--space-3) 0 var(--space-2); font-size: var(--text-sm); font-weight: 600; }
.form-textarea, .form-input { width: 100%; }
.delete-form { display: grid; gap: var(--space-4); }
.header-note { flex-basis: 100%; text-align: right; font-size: var(--text-xs); color: var(--color-text-muted); }
.delete-form__alt { font-size: var(--text-sm); color: var(--color-text-muted); }
.header-actions { flex-wrap: wrap; justify-content: flex-end; }
.admin-page-header { display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: var(--space-8); }
.admin-page-title { font-family: var(--font-serif); font-size: var(--text-2xl); font-weight: 700; color: var(--neutral-900); }
.admin-page-desc { font-size: var(--text-sm); color: var(--neutral-600); }
.back-link { font-size: var(--text-sm); color: var(--neutral-500); display: inline-block; margin-bottom: var(--space-2); }
.back-link:hover { color: var(--green-600); }

.detail-grid { display: grid; grid-template-columns: 1fr 1fr; gap: var(--space-6); }
.detail-card { background: var(--neutral-0); border-radius: var(--radius-xl); padding: var(--space-6); border: 1px solid var(--neutral-100); }
.detail-card__title { font-size: var(--text-base); font-weight: 600; color: var(--neutral-900); margin-bottom: var(--space-4); padding-bottom: var(--space-3); border-bottom: 1px solid var(--neutral-100); }
.detail-row { display: flex; justify-content: space-between; align-items: center; padding: var(--space-2) 0; font-size: var(--text-sm); }
.detail-label { color: var(--neutral-500); }
.detail-text { font-size: var(--text-sm); color: var(--neutral-600); line-height: 1.6; padding: var(--space-3); background: var(--neutral-50); border-radius: var(--radius-md); margin-top: var(--space-2); }
.text-danger { color: var(--red-500); font-weight: 500; }

.status-badge { font-size: 11px; font-weight: 600; padding: 2px 8px; border-radius: var(--radius-full); }
.status-badge--active { background: var(--green-50); color: var(--green-600); }
.status-badge--mentor { background: var(--gold-50); color: var(--gold-800); }

.header-actions { display: flex; gap: var(--space-2); }

@media (max-width: 768px) { .detail-grid { grid-template-columns: 1fr; } }
</style>
