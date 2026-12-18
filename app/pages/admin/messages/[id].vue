<template>
  <div>
    <div class="admin-page-header">
      <NuxtLinkLocale to="/admin/messages" class="back-link"><span aria-hidden="true">←</span> {{ $t('admin.messages.back') }}</NuxtLinkLocale>
      <h1 class="admin-page-title">{{ conversation ? $t('admin.messages.detail_title', { mentor: conversation.mentor?.name ?? '—', mentee: conversation.mentee?.name ?? '—' }) : $t('admin.messages.title') }}</h1>
      <p class="admin-page-desc">{{ $t('admin.messages.detail_intro') }}</p>
    </div>

    <p class="status status--info audit-note">{{ $t('admin.messages.audit_note') }}</p>

    <p v-if="error" class="form-error" role="alert">{{ $t('admin.common.load_failed') }}</p>
    <UiSkeletonList v-else-if="pending" :count="3" :label="$t('admin.common.loading')" />
    <p v-else-if="!messages.length" class="empty-state">{{ $t('admin.messages.empty_conversation') }}</p>
    <ol v-else class="thread" :aria-label="$t('admin.messages.thread')">
      <li v-for="message in messages" :key="message._id" class="thread__item">
        <p class="thread__meta"><span class="cell-strong">{{ authorName(message.senderId) }}</span> · <time :datetime="message.createdAt">{{ format.dateTime(message.createdAt) }}</time></p>
        <p v-if="message.type === 'text'" class="thread__text">{{ message.content }}</p>
        <a v-else-if="message.type === 'image' && message.mediaUrl" :href="message.mediaUrl" target="_blank" rel="noopener noreferrer" class="link">{{ $t('admin.messages.image') }}</a>
      </li>
    </ol>
  </div>
</template>

<script setup lang="ts">
/** Lecture seule d'une conversation pour la modération ; chaque ouverture est inscrite au journal d'audit (PD-23). */
definePageMeta({ layout: 'admin' })

interface ThreadMessage { _id: string, senderId: string, type: string, content?: string, mediaUrl?: string, createdAt: string }
interface Person { id: string, name: string }
interface Response { data: ThreadMessage[], mentorship: { mentor: Person | null, mentee: Person | null } }

const { t } = useI18n()
const route = useRoute()
const format = useLocaleFormat()
const { data, pending, error } = await useFetch<Response>(`/api/messages/${route.params.id}`)
const messages = computed(() => data.value?.data ?? [])
const conversation = computed(() => data.value?.mentorship)
function authorName(senderId: string) {
  if (senderId === conversation.value?.mentor?.id) return t('admin.messages.role_mentor', { name: conversation.value.mentor.name })
  if (senderId === conversation.value?.mentee?.id) return t('admin.messages.role_mentee', { name: conversation.value.mentee.name })
  return t('admin.messages.unknown_author')
}
</script>

<style scoped>
.audit-note { margin-bottom: var(--space-5); display: flex; align-items: flex-start; border-radius: var(--radius-md); padding: var(--space-2) var(--space-3); max-width: 100%; }
.audit-note::before { margin-top: 0.55em; flex-shrink: 0; }
.empty-state { color: var(--color-text-muted); }
.thread { display: grid; gap: var(--space-3); list-style: none; padding: 0; max-width: 760px; }
.thread__item { padding: var(--space-3) var(--space-4); background: var(--color-surface); border: 1px solid var(--color-border); border-radius: var(--radius-md); }
.thread__meta { font-size: var(--text-xs); color: var(--color-text-muted); margin-bottom: var(--space-1); }
.thread__text { white-space: pre-wrap; overflow-wrap: anywhere; }
</style>
