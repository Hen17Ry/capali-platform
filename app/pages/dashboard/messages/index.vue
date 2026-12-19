<template>
  <div class="messages-page container">
    <header class="page-header">
      <h1>{{ $t('mentoring.messages.title') }}</h1>
      <p>{{ user?.status === 'mentor' ? $t('mentoring.messages.intro_mentor') : $t('mentoring.messages.intro_member') }}</p>
    </header>

    <UiSkeletonList v-if="pending" :count="3" :label="$t('mentoring.messages.loading')" />

    <div v-else-if="!conversations.length" class="empty-state">
      <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" /></svg>
      <h2>{{ $t('mentoring.messages.empty_title') }}</h2>
      <p>{{ $t('mentoring.messages.empty') }}</p>
    </div>

    <ul v-else class="conversations-list">
      <li v-for="conv in conversations" :key="conv.id">
        <NuxtLinkLocale :to="`/dashboard/messages/${conv.id}`" class="conversation-card" :class="{ 'is-unread': conv.unreadCount > 0 }">
          <UiUserAvatar :src="conv.partnerAvatar" :name="conv.partnerName" :size="48" decorative />
          <div class="conv-details">
            <div class="conv-header">
              <h2 class="conv-name">{{ conv.partnerName }}</h2>
              <span v-if="conv.isClosed" class="conv-closed">{{ $t('mentoring.messages.closed') }}</span>
              <time v-if="conv.lastMessage || conv.lastMessageType" class="date" :datetime="conv.lastMessageAt">{{ format.relative(conv.lastMessageAt) }}</time>
            </div>
            <p class="last-message" :class="{ 'text-bold': conv.unreadCount > 0 }">
              {{ conv.lastMessageType === 'image' ? $t('mentoring.messages.image') : (conv.lastMessage || $t('mentoring.messages.no_message')) }}
            </p>
          </div>
          <span v-if="conv.unreadCount > 0" class="unread-dot"><span class="sr-only">{{ $t('mentoring.messages.unread', { n: conv.unreadCount }, conv.unreadCount) }}</span></span>
        </NuxtLinkLocale>
      </li>
    </ul>
  </div>
</template>

<script setup lang="ts">
definePageMeta({ layout: 'dashboard', titleKey: 'mentoring.messages.title' })

interface Conversation {
  id: string
  partnerName: string
  partnerAvatar: string | null
  lastMessage: string | null
  lastMessageType: string | null
  lastMessageAt: string
  unreadCount: number
  isClosed: boolean
}

const { t } = useI18n()
useSeoMeta({ title: () => t('mentoring.messages.title') })
const format = useLocaleFormat()
const { user } = useAuth()
const { lastMessage } = useWebsocket()
const { data, pending, refresh } = await useFetch<{ data: Conversation[] }>('/api/messages/conversations')
const conversations = computed(() => data.value?.data ?? [])

watch(lastMessage, () => refresh())
</script>

<style scoped>
.conversations-list { list-style: none; margin: 0; padding: 0; }
.conv-name { font-size: var(--text-base); font-weight: 700; margin: 0; }
.conv-closed { font-size: 11px; padding: 1px 8px; border-radius: var(--radius-full); background: var(--neutral-100); color: var(--neutral-600); }
.sr-only { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip: rect(0,0,0,0); border: 0; }
.messages-page { padding-top: var(--space-8); padding-bottom: var(--space-12); min-height: 80vh; }
.page-header { margin-bottom: var(--space-8); }
.page-header h1 { font-family: var(--font-serif); font-size: var(--text-3xl); color: var(--neutral-900); }
.page-header p { color: var(--neutral-500); }

.conversations-list { display: flex; flex-direction: column; gap: var(--space-3); max-width: 800px; }
.conversation-card { display: flex; gap: var(--space-4); align-items: center; padding: var(--space-4); background: white; border-radius: var(--radius-xl); border: 1px solid var(--neutral-200); text-decoration: none; color: inherit; transition: all var(--transition-fast); }
.conversation-card:hover { transform: translateY(-2px); box-shadow: 0 4px 12px rgba(0,0,0,0.05); border-color: var(--green-200); }

.avatar { width: 48px; height: 48px; border-radius: 50%; color: white; display: flex; align-items: center; justify-content: center; font-size: var(--text-lg); font-weight: 600; flex-shrink: 0; }
.conv-details { flex: 1; min-width: 0; }
.conv-header { display: flex; justify-content: space-between; align-items: baseline; margin-bottom: 2px; }
.conv-header h3 { font-weight: 600; font-size: var(--text-base); color: var(--neutral-900); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.conversation-card.is-unread .conv-header h3 { font-weight: 800; }
.date { font-size: var(--text-xs); color: var(--neutral-500); flex-shrink: 0; }
.last-message { font-size: var(--text-sm); color: var(--neutral-500); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.last-message.text-bold { font-weight: 700; color: var(--neutral-900); }

.unread-dot {
  width: 12px;
  height: 12px;
  background: var(--blue-500, #3b82f6);
  border-radius: 50%;
  flex-shrink: 0;
  box-shadow: 0 0 0 4px rgba(59, 130, 246, 0.1);
}

.empty-state { text-align: center; padding: var(--space-16); color: var(--neutral-500); background: white; border-radius: var(--radius-xl); border: 1px dashed var(--neutral-300); }
.empty-state svg { margin: 0 auto var(--space-4); color: var(--neutral-500); }
.loading-state { padding: var(--space-12) 0; text-align: center; color: var(--neutral-500); }
</style>
