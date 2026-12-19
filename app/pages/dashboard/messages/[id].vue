<template>
  <div class="chat-page container">
    <div class="chat-container">
      <header class="chat-header">
        <NuxtLinkLocale to="/dashboard/messages" class="back-link"><span aria-hidden="true">←</span> {{ $t('mentoring.chat.back') }}</NuxtLinkLocale>
        <div class="header-info">
          <UiUserAvatar v-if="partner" :src="partner.avatarUrl" :name="partner.name" :size="36" decorative />
          <h1 class="chat-title">{{ heading }}</h1>
          <button v-if="!isClosed && isParticipant" type="button" class="btn btn--warm btn--sm" @click="openCloseModal">{{ $t('mentoring.chat.end') }}</button>
          <span v-if="isClosed" class="badge badge--closed">{{ $t('mentoring.chat.ended') }}</span>
        </div>
      </header>

      <div ref="messagesContainer" class="chat-messages" role="log" aria-live="polite" :aria-busy="pending">
        <div v-if="hasMore" class="older">
          <button type="button" class="btn btn--outline btn--sm" :disabled="loadingOlder" @click="loadOlder">
            {{ loadingOlder ? $t('mentoring.chat.loading_older') : $t('mentoring.chat.older') }}
          </button>
        </div>
        <UiSkeletonList v-if="pending && !messages.length" variant="text" :count="3" :label="$t('mentoring.chat.loading')" />
        <p v-else-if="fetchError && !isClosed" class="error-msg" role="alert">{{ apiErrorMessage(fetchError, $t('mentoring.chat.load_failed')) }}</p>
        <div v-else-if="!messages.length" class="empty-chat">
          <p>{{ $t('mentoring.chat.empty') }}</p>
        </div>

        <div v-for="msg in messages" :key="msg._id" class="message-wrapper" :class="{ mine: msg.senderId === user?.id }">
          <div class="message-bubble">
            <span class="sr-only">{{ msg.senderId === user?.id ? $t('mentoring.chat.you') : senderName(msg.senderId) }} :</span>
            <p v-if="msg.type === 'text'">{{ msg.content }}</p>
            <a v-else-if="msg.type === 'image'" :href="msg.mediaUrl" target="_blank" rel="noopener">
              <img :src="msg.mediaUrl" :alt="$t('mentoring.chat.image_alt', { name: senderName(msg.senderId) })" class="message-image" loading="lazy">
            </a>
            <time class="message-time" :datetime="msg.createdAt">{{ messageTime(msg.createdAt) }}</time>
          </div>
        </div>
      </div>

      <div v-if="!isClosed && isParticipant" class="chat-input-area">
        <p v-if="errorMsg" class="error-msg" role="alert">{{ errorMsg }}</p>
        <form class="input-form" @submit.prevent="sendMessage">
          <label class="image-upload-btn" :title="$t('mentoring.chat.attach')">
            <span aria-hidden="true">📎</span>
            <span class="sr-only">{{ $t('mentoring.chat.attach') }}</span>
            <input type="file" accept="image/jpeg,image/png,image/webp" class="hidden" :disabled="isUploading" @change="uploadImage">
          </label>
          <label for="chat-input" class="sr-only">{{ $t('mentoring.chat.message_label') }}</label>
          <input id="chat-input" v-model="newMessage" type="text" maxlength="5000" :placeholder="$t('mentoring.chat.placeholder')" class="form-input chat-input" :disabled="isSending" autocomplete="off">
          <button type="submit" class="btn btn--primary send-btn" :disabled="!newMessage.trim() || isSending">{{ $t('mentoring.chat.send') }}</button>
        </form>
        <p v-if="isUploading" class="uploading-indicator" role="status">{{ $t('mentoring.chat.uploading') }}</p>
      </div>
      <div v-else-if="isClosed" class="closed-notice">
        {{ $t('mentoring.chat.closed_notice') }}
        <span v-if="closeReasonShown" class="closed-notice__reason">{{ $t('mentoring.chat.close_reason', { reason: closeReasonShown }) }}</span>
      </div>
      <p v-else class="closed-notice">{{ $t('mentoring.chat.admin_view') }}</p>
    </div>

    <UiBaseModal v-model="showCloseModal" :title="$t('mentoring.chat.close_title')">
      <form id="close-mentorship-form" @submit.prevent="closeMentorship">
        <p class="close-text">{{ $t('mentoring.chat.close_text') }}</p>
        <label class="close-label" for="close-reason">{{ $t('mentoring.chat.close_label') }}</label>
        <textarea id="close-reason" v-model="closeReason" class="form-input close-reason" rows="3" maxlength="1000" :placeholder="$t('mentoring.chat.close_placeholder')" />
        <p v-if="closeError" class="close-error" role="alert">{{ closeError }}</p>
      </form>
      <template #footer>
        <button type="button" class="btn btn--outline" @click="showCloseModal = false">{{ $t('common.actions.cancel') }}</button>
        <button type="submit" form="close-mentorship-form" class="btn btn--warm" :disabled="isClosing">
          {{ isClosing ? $t('mentoring.chat.closing') : $t('mentoring.chat.end') }}
        </button>
      </template>
    </UiBaseModal>
  </div>
</template>

<script setup lang="ts">
/**
 * Conversation d'un mentorat (cahier des charges §4.3) : 50 derniers messages, historique plus ancien à la demande
 * (pagination par curseur, P3-12), nouveaux messages en temps réel, relecture seule après la clôture.
 */
definePageMeta({ layout: 'dashboard', titleKey: 'mentoring.chat.title' })

interface ChatMessage { _id: string, senderId: string, type: 'text' | 'image', content?: string, mediaUrl?: string, createdAt: string }
interface Person { id: string, name: string, avatarUrl: string | null }
interface ChatResponse {
  data: ChatMessage[]
  mentorship: { status: string, closedAt: string | null, closeReason: string | null, mentor: Person | null, mentee: Person | null }
  meta: { hasMore: boolean, oldest: string | null }
}

const { t } = useI18n()
const route = useRoute()
const format = useLocaleFormat()
const { user } = useAuth()
const mentorshipId = String(route.params.id)
// Chaîne simple : la même URL sert la lecture (GET) et l'envoi (POST).
const messagesUrl: string = `/api/messages/${mentorshipId}`
const { lastMessage, resetUnreadCount } = useWebsocket()

const { data, pending, error: fetchError, refresh } = await useFetch<ChatResponse>(`/api/messages/${mentorshipId}`)
// Messages plus anciens chargés à la demande ; la page récente (data) est rechargée à chaque nouveau message.
const older = ref<ChatMessage[]>([])
const olderHasMore = ref<boolean | null>(null)
const loadingOlder = ref(false)
const messages = computed(() => {
  const seen = new Set<string>()
  return [...older.value, ...(data.value?.data ?? [])].filter(message => !seen.has(message._id) && seen.add(message._id))
})
const hasMore = computed(() => olderHasMore.value ?? data.value?.meta.hasMore ?? false)

const mentorship = computed(() => data.value?.mentorship)
const isParticipant = computed(() => Boolean(user.value && (mentorship.value?.mentor?.id === user.value.id || mentorship.value?.mentee?.id === user.value.id)))
const partner = computed(() => (mentorship.value?.mentor?.id === user.value?.id ? mentorship.value?.mentee : mentorship.value?.mentor) ?? null)
const heading = computed(() => {
  if (!mentorship.value) return t('mentoring.chat.title')
  if (!isParticipant.value) return t('mentoring.chat.between', { mentor: mentorship.value.mentor?.name ?? '—', mentee: mentorship.value.mentee?.name ?? '—' })
  return partner.value ? t('mentoring.chat.with', { name: partner.value.name }) : t('mentoring.chat.title')
})
const isClosed = computed(() => mentorship.value?.status === 'closed' || fetchError.value?.statusCode === 403)
const closeReasonShown = computed(() => mentorship.value?.closeReason ?? null)
useSeoMeta({ title: () => heading.value })

function senderName(senderId: string) {
  return [mentorship.value?.mentor, mentorship.value?.mentee].find(person => person?.id === senderId)?.name ?? ''
}

/** Heure seule pour les messages du jour, date et heure sinon. */
function messageTime(value: string) {
  return new Date(value).toDateString() === new Date().toDateString() ? format.time(value) : format.dateTime(value)
}

const newMessage = ref('')
const isSending = ref(false)
const isUploading = ref(false)
const errorMsg = ref('')
const messagesContainer = ref<HTMLElement | null>(null)

function scrollToBottom() {
  nextTick(() => {
    if (messagesContainer.value) messagesContainer.value.scrollTop = messagesContainer.value.scrollHeight
  })
}

watch(() => data.value?.data.at(-1)?._id, scrollToBottom)

async function loadOlder() {
  const oldest = messages.value[0]?.createdAt
  if (!oldest) return
  loadingOlder.value = true
  const container = messagesContainer.value
  const previousHeight = container?.scrollHeight ?? 0
  try {
    const page = await $fetch<ChatResponse>(`/api/messages/${mentorshipId}`, { query: { before: oldest } })
    older.value = [...page.data, ...older.value]
    olderHasMore.value = page.meta.hasMore
    // La position de lecture est conservée : le contenu ajouté en haut ne fait pas sauter la vue.
    nextTick(() => {
      if (container) container.scrollTop = container.scrollHeight - previousHeight
    })
  }
  catch (error) {
    errorMsg.value = apiErrorMessage(error, t('mentoring.chat.load_failed'))
  }
  finally {
    loadingOlder.value = false
  }
}

watch(lastMessage, (message) => {
  if (message?.mentorshipId === mentorshipId) {
    void refresh()
    resetUnreadCount()
  }
})

// Retour sur l'onglet ou reprise du réseau : les messages arrivés entre-temps sont rechargés.
function onVisible() {
  if (document.visibilityState === 'visible') void refresh()
}
onMounted(() => {
  scrollToBottom()
  resetUnreadCount()
  document.addEventListener('visibilitychange', onVisible)
  window.addEventListener('online', onVisible)
})
onBeforeUnmount(() => {
  document.removeEventListener('visibilitychange', onVisible)
  window.removeEventListener('online', onVisible)
})

async function sendMessage() {
  if (!newMessage.value.trim() || isSending.value) return
  errorMsg.value = ''
  isSending.value = true
  try {
    await $fetch(messagesUrl, { method: 'POST', body: { type: 'text', content: newMessage.value } })
    newMessage.value = ''
    await refresh()
  }
  catch (err) {
    errorMsg.value = apiErrorMessage(err, t('mentoring.chat.send_failed'))
  }
  finally {
    isSending.value = false
  }
}

async function uploadImage(event: Event) {
  const target = event.target as HTMLInputElement
  const file = target.files?.[0]
  if (!file) return
  errorMsg.value = ''
  isUploading.value = true
  try {
    const formData = new FormData()
    formData.append('file', file)
    const upload = await $fetch<{ data: { url: string } }>('/api/upload/image?folder=messages', { method: 'POST', body: formData })
    await $fetch(messagesUrl, { method: 'POST', body: { type: 'image', mediaUrl: upload.data.url } })
    await refresh()
  }
  catch (err) {
    errorMsg.value = apiErrorMessage(err, t('mentoring.chat.image_failed'))
  }
  finally {
    isUploading.value = false
    target.value = ''
  }
}

const showCloseModal = ref(false)
const closeReason = ref('')
const closeError = ref('')
const isClosing = ref(false)

function openCloseModal() {
  closeReason.value = ''
  closeError.value = ''
  showCloseModal.value = true
}

async function closeMentorship() {
  isClosing.value = true
  closeError.value = ''
  try {
    await $fetch(`/api/messages/${mentorshipId}/close`, { method: 'POST', body: { reason: closeReason.value.trim() || undefined } })
    showCloseModal.value = false
    await refresh()
  }
  catch (err) {
    closeError.value = apiErrorMessage(err, t('mentoring.chat.close_failed'))
  }
  finally {
    isClosing.value = false
  }
}
</script>

<style scoped>
.chat-title { font-size: var(--text-lg); font-weight: 700; color: var(--neutral-900); margin: 0; flex: 1; min-width: 0; }
.older { display: flex; justify-content: center; margin-bottom: var(--space-4); }
.sr-only { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip: rect(0,0,0,0); border: 0; }
.close-text { font-size: var(--text-sm); color: var(--neutral-700); line-height: 1.5; margin-bottom: var(--space-4); }
.close-label { display: block; font-size: var(--text-sm); font-weight: 600; color: var(--neutral-800); margin-bottom: var(--space-2); }
.close-reason { width: 100%; resize: vertical; padding: var(--space-3); font: inherit; font-size: var(--text-sm); border: 1px solid var(--neutral-300); border-radius: var(--radius-md); }
.close-reason:focus { outline: none; border-color: var(--green-400); box-shadow: 0 0 0 3px rgba(27, 107, 58, 0.15); }
.closed-notice__reason { display: block; margin-top: var(--space-1); font-style: italic; }
.close-error { margin-top: var(--space-3); color: var(--red-600); font-size: var(--text-sm); font-weight: 600; }
.chat-page { padding-top: var(--space-8); padding-bottom: var(--space-8); height: calc(100vh - 80px); display: flex; flex-direction: column; }
.chat-container { display: flex; flex-direction: column; background: white; border-radius: var(--radius-xl); border: 1px solid var(--neutral-200); height: 100%; overflow: hidden; box-shadow: 0 4px 20px rgba(0,0,0,0.05); max-width: 900px; margin: 0 auto; width: 100%; }

.chat-header { padding: var(--space-4) var(--space-6); border-bottom: 1px solid var(--neutral-200); background: var(--neutral-50); display: flex; flex-direction: column; gap: var(--space-2); }
.back-link { font-size: var(--text-sm); color: var(--neutral-500); font-weight: 500; text-decoration: none; }
.header-info { display: flex; justify-content: space-between; align-items: center; }
.header-info h2 { font-size: var(--text-lg); font-weight: 600; }
.badge--closed { background: var(--red-100); color: var(--red-700); font-size: 12px; padding: 2px 8px; border-radius: 12px; font-weight: 600; }

.chat-messages { flex: 1; overflow-y: auto; padding: var(--space-6); display: flex; flex-direction: column; gap: var(--space-4); background: var(--neutral-50); }
.empty-chat { margin: auto; color: var(--neutral-500); font-style: italic; }

.message-wrapper { display: flex; justify-content: flex-start; }
.message-wrapper.mine { justify-content: flex-end; }

.message-bubble { max-width: 70%; background: white; padding: var(--space-3) var(--space-4); border-radius: 16px; border-bottom-left-radius: 4px; box-shadow: 0 1px 2px rgba(0,0,0,0.05); position: relative; }
.message-wrapper.mine .message-bubble { background: var(--green-600); color: white; border-bottom-left-radius: 16px; border-bottom-right-radius: 4px; }

.message-bubble p { margin: 0; font-size: var(--text-sm); line-height: 1.5; white-space: pre-wrap; }
.message-image { max-width: 100%; max-height: 300px; border-radius: 8px; display: block; margin-bottom: 4px; }
.message-time { display: block; font-size: 10px; color: var(--neutral-500); text-align: right; margin-top: 4px; }
.message-wrapper.mine .message-time { color: rgba(255,255,255,0.7); }

.chat-input-area { padding: var(--space-4); background: white; border-top: 1px solid var(--neutral-200); }
.input-form { display: flex; gap: var(--space-2); align-items: center; }
.chat-input { flex: 1; border-radius: 24px; padding: 12px 16px; background: var(--neutral-100); border: none; }
.chat-input:focus { background: var(--neutral-50); outline: 2px solid var(--green-200); }
.send-btn { border-radius: 24px; padding: 8px 20px; }

.image-upload-btn { display: flex; align-items: center; justify-content: center; width: 40px; height: 40px; border-radius: 50%; background: var(--neutral-100); cursor: pointer; transition: background 0.2s; font-size: 20px; }
.image-upload-btn:hover { background: var(--neutral-200); }
.hidden { display: none; }
.uploading-indicator { font-size: 12px; color: var(--neutral-500); margin-top: 8px; text-align: center; }
.error-msg { font-size: 12px; color: var(--red-600); margin-bottom: 8px; text-align: center; }
.closed-notice { padding: var(--space-4); text-align: center; color: var(--neutral-500); background: var(--neutral-100); font-size: var(--text-sm); font-style: italic; }
</style>
