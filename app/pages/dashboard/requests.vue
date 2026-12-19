<template>
  <div class="requests-page">
    <header class="page-header">
      <h1 class="page-title">{{ $t('mentoring.requests.title') }}</h1>
      <p class="page-subtitle">{{ $t('mentoring.requests.intro', { days: BUSINESS_DAYS }) }}</p>
      <p class="page-subtitle">{{ $t('mentoring.requests.rule') }}</p>
    </header>

    <UiSkeletonList v-if="pending" :count="2" :label="$t('mentoring.requests.loading')" />
    <div v-else-if="error" class="state state--error" role="alert">
      {{ apiErrorMessage(error, $t('mentoring.requests.load_failed')) }}
      <button type="button" class="btn btn--outline btn--sm" @click="refresh()">{{ $t('common.actions.retry') }}</button>
    </div>
    <div v-else-if="requests.length === 0" class="state state--empty">
      <p>{{ $t('mentoring.requests.empty') }}</p>
      <NuxtLinkLocale to="/dashboard/mentors" class="btn btn--primary">{{ $t('mentoring.requests.find') }}</NuxtLinkLocale>
    </div>

    <ul v-else class="requests-list">
      <li v-for="request in requests" :key="request.id" class="request-card">
        <div class="request-card__header">
          <UiUserAvatar :src="request.mentor.avatarUrl" :name="request.mentor.name" :size="48" decorative />
          <div class="request-card__who">
            <NuxtLinkLocale :to="`/dashboard/mentors/${request.mentor.id}`" class="mentor-name">{{ request.mentor.name }}</NuxtLinkLocale>
            <p v-if="request.mentor.currentProfession || request.mentor.cityInFrance" class="mentor-meta">
              {{ [request.mentor.currentProfession, request.mentor.cityInFrance].filter(Boolean).join(' · ') }}
            </p>
          </div>
          <span class="badge" :class="`badge--${request.status}`">{{ statusLabel(request) }}</span>
        </div>

        <p class="request-card__dates">
          {{ $t('mentoring.requests.sent_on', { date: format.longDate(request.createdAt) }) }}
          <template v-if="request.status === 'pending'"> · {{ $t('mentoring.requests.answer_before', { date: format.longDate(request.expiresAt) }) }}</template>
          <template v-else-if="request.status === 'accepted' && request.acceptedAt"> · {{ $t('mentoring.requests.accepted_on', { date: format.longDate(request.acceptedAt) }) }}</template>
          <template v-else-if="request.closedAt"> · {{ $t('mentoring.requests.ended_on', { date: format.longDate(request.closedAt) }) }}</template>
        </p>

        <details class="request-card__message">
          <summary>{{ $t('mentoring.requests.my_message') }}</summary>
          <p>{{ request.message }}</p>
        </details>

        <p v-if="request.mentorNote && request.status !== 'pending'" class="request-card__note">
          <strong>{{ request.status === 'refused' ? $t('mentoring.requests.mentor_answer') : $t('mentoring.requests.note') }}</strong> {{ request.mentorNote }}
        </p>
        <p v-if="request.closeReason" class="request-card__note">
          <strong>{{ request.closedByMe ? $t('mentoring.requests.close_reason_me') : $t('mentoring.requests.close_reason') }}</strong> {{ request.closeReason }}
        </p>

        <MentoringContactCard v-if="request.contact" :title="$t('mentoring.requests.contact_title')" :contact="request.contact" />

        <div class="request-card__actions">
          <NuxtLinkLocale v-if="request.status === 'accepted'" :to="`/dashboard/messages/${request.id}`" class="btn btn--primary btn--sm">
            {{ $t('mentoring.requests.open_chat') }}
          </NuxtLinkLocale>
          <NuxtLinkLocale v-else-if="request.status === 'closed'" :to="`/dashboard/messages/${request.id}`" class="btn btn--outline btn--sm">
            {{ $t('mentoring.requests.reread_chat') }}
          </NuxtLinkLocale>
          <button
            v-if="request.status === 'pending'"
            type="button"
            class="btn btn--outline btn--sm"
            :disabled="cancelling === request.id"
            @click="cancelRequest(request.id)"
          >
            {{ cancelling === request.id ? $t('mentoring.requests.cancelling') : $t('mentoring.requests.cancel') }}
          </button>
        </div>
        <p v-if="cancelError?.id === request.id" class="request-card__error" role="alert">{{ cancelError.message }}</p>
      </li>
    </ul>
  </div>
</template>

<script setup lang="ts">
definePageMeta({ layout: 'dashboard', titleKey: 'common.layout.requests' })
const { t } = useI18n()
const confirm = useConfirm()
const format = useLocaleFormat()
useSeoMeta({ title: () => t('mentoring.requests.title') })

const BUSINESS_DAYS = 5

interface MyRequest {
  id: string
  status: 'pending' | 'accepted' | 'refused' | 'cancelled' | 'closed'
  message: string
  mentorNote: string | null
  expiresAt: string
  createdAt: string
  updatedAt: string
  acceptedAt: string | null
  closedAt: string | null
  closeReason: string | null
  closedByMe: boolean
  contact: { email: string, whatsapp: string | null } | null
  mentor: { id: string, name: string, avatarUrl: string | null, currentProfession: string | null, cityInFrance: string | null }
}

const { data, pending, error, refresh } = await useFetch<{ data: MyRequest[] }>('/api/mentorships/my-requests')
const requests = computed(() => data.value?.data ?? [])
const cancelling = ref<string | null>(null)
const cancelError = ref<{ id: string, message: string } | null>(null)

/** Une demande annulée après sa date limite l'a été par la tâche d'expiration, pas par le membre. */
function statusLabel(request: MyRequest) {
  if (request.status === 'cancelled' && new Date(request.updatedAt) >= new Date(request.expiresAt)) return t('mentoring.status.expired')
  return t(`mentoring.status.${request.status}`)
}

async function cancelRequest(id: string) {
  if (!(await confirm({ title: t('mentoring.requests.cancel_dialog.title'), message: t('mentoring.requests.cancel_confirm'), confirmLabel: t('mentoring.requests.cancel_dialog.confirm'), cancelLabel: t('mentoring.requests.cancel_dialog.keep'), tone: 'danger' }))) return
  cancelling.value = id
  cancelError.value = null
  try {
    await $fetch(`/api/mentorships/${id}/cancel`, { method: 'POST' })
    await refresh()
  }
  catch (err) {
    cancelError.value = { id, message: apiErrorMessage(err, t('mentoring.requests.cancel_failed')) }
  }
  finally {
    cancelling.value = null
  }
}
</script>

<style scoped>
.request-card__error { margin-top: var(--space-2); font-size: var(--text-sm); color: var(--red-600); }
.page-header { margin-bottom: var(--space-6); }
.page-title { font-family: var(--font-serif); font-size: var(--text-2xl); color: var(--neutral-900); margin-bottom: var(--space-2); }
.page-subtitle { color: var(--neutral-600); font-size: var(--text-sm); line-height: 1.5; max-width: 60ch; }

.requests-list { display: flex; flex-direction: column; gap: var(--space-4); padding: 0; list-style: none; }
.request-card { padding: var(--space-5); border: 1px solid var(--neutral-200); border-radius: var(--radius-xl); background: var(--neutral-0); }

.request-card__header { display: flex; align-items: center; gap: var(--space-3); flex-wrap: wrap; }
.request-card__who { flex: 1; min-width: 0; }
.avatar { width: 48px; height: 48px; border-radius: 50%; object-fit: cover; flex-shrink: 0; }
.avatar--placeholder { display: flex; align-items: center; justify-content: center; background: var(--green-100); color: var(--green-700); font-weight: 700; text-transform: uppercase; }
.mentor-name { font-weight: 700; color: var(--neutral-900); text-decoration: none; }
.mentor-name:hover { color: var(--green-700); text-decoration: underline; }
.mentor-meta { font-size: var(--text-sm); color: var(--neutral-500); }

.badge { font-size: 12px; font-weight: 600; padding: 2px 10px; border-radius: var(--radius-full); white-space: nowrap; }
.badge--pending { background: var(--gold-50); color: var(--gold-800); }
.badge--accepted { background: var(--green-50); color: var(--green-700); }
.badge--refused { background: var(--red-50); color: var(--red-700); }
.badge--cancelled, .badge--closed { background: var(--neutral-100); color: var(--neutral-700); }

.request-card__dates { margin-top: var(--space-3); font-size: var(--text-sm); color: var(--neutral-600); }
.request-card__message { margin-top: var(--space-3); font-size: var(--text-sm); color: var(--neutral-700); }
.request-card__message summary { cursor: pointer; font-weight: 600; color: var(--neutral-800); }
.request-card__message p { margin-top: var(--space-2); white-space: pre-line; line-height: 1.5; }
.request-card__note { margin-top: var(--space-3); padding: var(--space-3); border-radius: var(--radius-md); background: var(--neutral-50); font-size: var(--text-sm); color: var(--neutral-700); }
.request-card__actions { display: flex; gap: var(--space-3); margin-top: var(--space-4); flex-wrap: wrap; }
.request-card__actions:empty { display: none; }

.state { display: flex; flex-direction: column; align-items: flex-start; gap: var(--space-3); }
.state--empty, .state--error { padding: var(--space-8); border: 1px dashed var(--neutral-300); border-radius: var(--radius-xl); background: var(--neutral-0); color: var(--neutral-600); }
.state--error { border-color: var(--red-200); color: var(--red-700); }
</style>
