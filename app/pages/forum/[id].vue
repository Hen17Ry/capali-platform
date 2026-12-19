<template>
  <div class="thread-page">
    <div class="container">
      <NuxtLinkLocale to="/forum" class="back-link"><span aria-hidden="true">←</span> {{ $t('forum.thread.back') }}</NuxtLinkLocale>

      <UiSkeletonList v-if="pending && !thread" :count="3" :label="$t('forum.thread.loading')" />
      <p v-else-if="!thread" class="loading-state" role="alert">{{ $t('forum.thread.not_found') }}</p>

      <template v-else>
        <p v-if="feedback" class="feedback" role="status">{{ feedback }}</p>
        <p v-if="actionError" class="feedback feedback--error" role="alert">{{ actionError }}</p>

        <div class="thread-header">
          <div class="thread-badges">
            <span v-if="thread.isPinned" class="badge badge--pinned">{{ $t('forum.pinned') }}</span>
            <span v-if="thread.isClosed" class="badge badge--closed">{{ $t('forum.closed') }}</span>
            <NuxtLinkLocale :to="{ path: '/forum', query: { category: thread.category } }" class="badge">{{ categoryLabel(thread.category) }}</NuxtLinkLocale>
          </div>
          <h1 class="title">{{ thread.title }}</h1>
          <div class="meta">
            <span>{{ $t('forum.by', { name: thread.authorName }) }}</span>
            <span class="dot" aria-hidden="true">•</span>
            <time :datetime="thread.createdAt">{{ format.dateTime(thread.createdAt) }}</time>
            <span class="dot" aria-hidden="true">•</span>
            <span>{{ $t('forum.views', { n: format.number(thread.viewCount) }, thread.viewCount) }}</span>
          </div>
          <div v-if="thread.tags?.length" class="tags">
            <span v-for="tag in thread.tags" :key="tag" class="tag">#{{ tag }}</span>
          </div>

          <div v-if="user?.isAdmin" class="moderation" role="group" :aria-label="$t('forum.thread.moderation')">
            <span class="moderation__label">{{ $t('forum.thread.moderation') }}</span>
            <button type="button" class="btn btn--outline btn--sm" :disabled="moderating" @click="moderate(thread.isPinned ? 'unpin' : 'pin')">
              {{ thread.isPinned ? $t('forum.thread.unpin') : $t('forum.thread.pin') }}
            </button>
            <button type="button" class="btn btn--outline btn--sm" :disabled="moderating" @click="moderate(thread.isClosed ? 'reopen' : 'close')">
              {{ thread.isClosed ? $t('forum.thread.reopen') : $t('forum.thread.close') }}
            </button>
          </div>
        </div>

        <article class="post original-post">
          <p v-if="thread.isHidden" class="hidden-notice">{{ $t('forum.thread.hidden_notice') }}</p>
          <form v-if="editingThread" class="edit-form" @submit.prevent="saveThreadEdit">
            <label class="sr-only" for="edit-thread-title">{{ $t('forum.thread.title_label') }}</label>
            <input id="edit-thread-title" v-model="editThreadData.title" class="form-input mb-2" required minlength="5" maxlength="150">
            <label class="sr-only" for="edit-thread-content">{{ $t('forum.thread.content_label') }}</label>
            <textarea id="edit-thread-content" v-model="editThreadData.content" class="form-textarea mb-2" rows="6" required minlength="10" maxlength="10000" />
            <div class="flex-actions">
              <button type="button" class="btn btn--outline btn--sm" @click="editingThread = false">{{ $t('common.actions.cancel') }}</button>
              <button type="submit" class="btn btn--primary btn--sm">{{ $t('common.actions.save') }}</button>
            </div>
          </form>
          <div v-else class="post-content">{{ thread.content }}</div>
          <div v-if="isAuthenticated && !editingThread" class="post-actions mt-4">
            <button v-if="canEdit(thread.authorId)" type="button" class="action-btn" @click="startEditThread">{{ $t('forum.thread.edit') }}</button>
            <button v-if="isAuthor(thread.authorId) || user?.isAdmin" type="button" class="action-btn text-red" @click="deleteThread">{{ $t('forum.thread.delete') }}</button>
            <button v-if="!isAuthor(thread.authorId)" type="button" class="action-btn" @click="openReportModal('thread', thread._id)">{{ $t('forum.thread.report') }}</button>
          </div>
        </article>

        <section class="replies-section" aria-labelledby="replies-title">
          <h2 id="replies-title" class="replies-title">{{ $t('forum.thread.replies_title', { n: totalPosts }, totalPosts) }}</h2>

          <ol v-if="tree.length" class="post-list">
            <li v-for="node in tree" :key="node.post._id" class="post-node">
              <ForumPostItem
                :post="node.post"
                :orphan="node.orphan"
                :closed="thread.isClosed"
                @reply="startReplyTo"
                @changed="afterChange"
                @report="openReportModal('post', $event)"
                @error="actionError = $event"
              />
              <ol v-if="node.children.length" class="post-children">
                <li v-for="child in node.children" :key="child._id">
                  <ForumPostItem
                    :post="child"
                    :closed="thread.isClosed"
                    nested
                    @changed="afterChange"
                    @report="openReportModal('post', $event)"
                    @error="actionError = $event"
                  />
                </li>
              </ol>
            </li>
          </ol>
          <p v-else class="empty-replies">{{ $t('forum.thread.no_replies') }}</p>

          <nav v-if="totalPages > 1" class="pager" :aria-label="$t('common.pagination.label')">
            <button type="button" class="btn btn--outline btn--sm" :disabled="page <= 1" @click="page--">{{ $t('common.actions.previous') }}</button>
            <span>{{ $t('common.pagination.page_of', { page, total: totalPages }) }}</span>
            <button type="button" class="btn btn--outline btn--sm" :disabled="page >= totalPages" @click="page++">{{ $t('common.actions.next') }}</button>
          </nav>

          <p v-if="thread.isClosed" class="closed-notice" role="note">{{ $t('forum.thread.closed_notice') }}</p>
          <div v-else-if="isAuthenticated && user?.emailVerified === false" class="auth-notice">{{ $t('forum.verify_to_post') }}</div>
          <div v-else-if="isAuthenticated" id="reply-form" class="reply-form-container">
            <h3>{{ $t('forum.thread.add_reply') }}</h3>
            <p v-if="replyTo" class="replying-to">
              {{ $t('forum.thread.replying_to', { name: replyTo.authorName }) }}
              <button type="button" class="link-btn" @click="replyTo = null">{{ $t('forum.thread.cancel_reply_to') }}</button>
            </p>
            <p v-if="replyError" class="auth-alert auth-alert--error" role="alert">{{ replyError }}</p>
            <form @submit.prevent="submitReply">
              <label for="reply-content" class="sr-only">{{ $t('forum.thread.add_reply') }}</label>
              <textarea id="reply-content" ref="replyField" v-model="replyContent" required maxlength="5000" rows="4" class="form-textarea" :placeholder="$t('forum.thread.reply_placeholder')" />
              <div class="form-actions">
                <button type="submit" class="btn btn--primary" :disabled="isReplying">
                  {{ isReplying ? $t('forum.thread.sending') : $t('forum.thread.send_reply') }}
                </button>
              </div>
            </form>
          </div>
          <div v-else class="auth-notice">
            <NuxtLinkLocale :to="{ path: '/auth/login', query: { redirect: route.path } }">{{ $t('forum.login') }}</NuxtLinkLocale> — {{ $t('forum.thread.login_to_reply') }}
          </div>
        </section>
      </template>
    </div>

    <UiBaseModal v-model="reportModal.isOpen" :title="$t('forum.report.title')">
      <p class="mb-4 text-sm text-gray">{{ $t('forum.report.intro') }}</p>
      <label for="report-reason" class="form-label">{{ $t('forum.report.reason') }}</label>
      <textarea id="report-reason" v-model="reportModal.reason" rows="4" minlength="5" maxlength="500" class="form-textarea mb-4" :placeholder="$t('forum.report.placeholder')" />
      <p v-if="reportModal.error" class="auth-alert auth-alert--error" role="alert">{{ reportModal.error }}</p>
      <template #footer>
        <button type="button" class="btn btn--outline" @click="reportModal.isOpen = false">{{ $t('common.actions.cancel') }}</button>
        <button type="button" class="btn btn--primary" :disabled="reportModal.reason.trim().length < 5" @click="submitReport">{{ $t('forum.report.send') }}</button>
      </template>
    </UiBaseModal>
  </div>
</template>

<script setup lang="ts">
import type { ForumPostView } from '~/types/forum'

interface ThreadView {
  _id: string
  title: string
  content: string
  category: string
  authorId: string
  authorName: string
  tags?: string[]
  isPinned: boolean
  isClosed: boolean
  isHidden?: boolean
  viewCount: number
  createdAt: string
}

const { t } = useI18n()
const confirm = useConfirm()
const localePath = useLocalePath()
const route = useRoute()
const format = useLocaleFormat()
const { categoryLabel } = useLabels()
const threadId = String(route.params.id)
const { isAuthenticated, user } = useAuth()

const page = ref(1)
const { data, pending, refresh } = await useFetch<{ data: { thread: ThreadView, posts: ForumPostView[] }, meta: { total: number, totalPages: number } }>(`/api/forum/threads/${threadId}`, {
  query: computed(() => ({ page: page.value })),
})
const thread = computed(() => data.value?.data.thread)
const posts = computed(() => data.value?.data.posts ?? [])
const totalPosts = computed(() => data.value?.meta.total ?? 0)
const totalPages = computed(() => data.value?.meta.totalPages ?? 1)

useSeoMeta({
  title: () => thread.value?.title ?? t('forum.seo_title'),
  description: () => thread.value?.content.slice(0, 155),
})

/** Réponses imbriquées sur un niveau ; une réponse dont le message parent est sur une autre page reste à plat. */
const tree = computed(() => {
  const topLevel = posts.value.filter(post => !post.parentId)
  const ids = new Set(topLevel.map(post => post._id))
  const nodes = topLevel.map(post => ({ post, orphan: false, children: posts.value.filter(child => child.parentId === post._id) }))
  const orphans = posts.value.filter(post => post.parentId && !ids.has(post.parentId)).map(post => ({ post, orphan: true, children: [] as ForumPostView[] }))
  return [...nodes, ...orphans].sort((a, b) => a.post.createdAt.localeCompare(b.post.createdAt))
})

const feedback = ref('')
const actionError = ref('')

function isAuthor(authorId: string) {
  return user.value?.id === authorId
}
function canEdit(authorId: string) {
  return isAuthor(authorId) && (!thread.value?.isClosed || user.value?.isAdmin)
}

async function afterChange() {
  actionError.value = ''
  await refresh()
}

// Réponse
const replyContent = ref('')
const replyTo = ref<ForumPostView | null>(null)
const replyField = ref<HTMLTextAreaElement | null>(null)
const isReplying = ref(false)
const replyError = ref('')

function startReplyTo(post: ForumPostView) {
  replyTo.value = post
  nextTick(() => replyField.value?.focus())
}

async function submitReply() {
  replyError.value = ''
  isReplying.value = true
  try {
    await $fetch(`/api/forum/threads/${threadId}/posts`, {
      method: 'POST',
      body: { content: replyContent.value, ...(replyTo.value ? { parentId: replyTo.value._id } : {}) },
    })
    replyContent.value = ''
    replyTo.value = null
    // La nouvelle réponse est en fin de discussion : dernière page.
    await refresh()
    if (page.value !== totalPages.value) page.value = totalPages.value
  }
  catch (err) {
    replyError.value = apiErrorMessage(err, t('forum.thread.reply_failed'))
  }
  finally {
    isReplying.value = false
  }
}

// Discussion
const editingThread = ref(false)
const editThreadData = reactive({ title: '', content: '' })

function startEditThread() {
  if (!thread.value) return
  editThreadData.title = thread.value.title
  editThreadData.content = thread.value.content
  editingThread.value = true
}

async function saveThreadEdit() {
  actionError.value = ''
  try {
    await $fetch(`/api/forum/threads/${threadId}`, { method: 'PUT', body: editThreadData })
    editingThread.value = false
    await refresh()
  }
  catch (err) {
    actionError.value = apiErrorMessage(err, t('forum.thread.action_failed'))
  }
}

async function deleteThread() {
  if (!(await confirm({ title: t('forum.thread.dialog.delete_thread.title'), message: t('forum.thread.delete_thread_confirm'), confirmLabel: t('forum.thread.dialog.delete_thread.confirm'), tone: 'danger' }))) return
  try {
    await $fetch(`/api/forum/threads/${threadId}`, { method: 'DELETE' })
    await navigateTo(localePath('/forum'))
  }
  catch (err) {
    actionError.value = apiErrorMessage(err, t('forum.thread.action_failed'))
  }
}

// Modération (administrateurs ; le serveur vérifie le rôle et journalise l'action).
const moderating = ref(false)
async function moderate(action: 'pin' | 'unpin' | 'close' | 'reopen') {
  if (action === 'close' && !(await confirm({ title: t('forum.thread.dialog.close.title'), message: t('forum.thread.close_confirm'), confirmLabel: t('forum.thread.dialog.close.confirm') }))) return
  moderating.value = true
  feedback.value = ''
  actionError.value = ''
  try {
    await $fetch(`/api/admin/forum/threads/${threadId}`, { method: 'PATCH', body: { action } })
    feedback.value = t(`forum.thread.moderated.${action}`)
    await refresh()
  }
  catch (err) {
    actionError.value = apiErrorMessage(err, t('forum.thread.action_failed'))
  }
  finally {
    moderating.value = false
  }
}

// Signalement
const reportModal = reactive({ isOpen: false, type: 'thread' as 'thread' | 'post', targetId: '', reason: '', error: '' })

function openReportModal(type: 'thread' | 'post', id: string) {
  Object.assign(reportModal, { type, targetId: id, reason: '', error: '', isOpen: true })
}

async function submitReport() {
  reportModal.error = ''
  try {
    await $fetch('/api/forum/report', {
      method: 'POST',
      body: { targetType: reportModal.type, targetId: reportModal.targetId, reason: reportModal.reason.trim() },
    })
    reportModal.isOpen = false
    feedback.value = t('forum.report.sent')
    await refresh()
  }
  catch (err) {
    reportModal.error = apiErrorMessage(err, t('forum.report.failed'))
  }
}
</script>

<style scoped>
.thread-badges { display: flex; gap: var(--space-2); flex-wrap: wrap; margin-bottom: var(--space-3); }
.badge--pinned { background: var(--gold-50); color: var(--gold-800); }
.badge--closed { background: var(--neutral-200); color: var(--neutral-700); }
.moderation { display: flex; align-items: center; gap: var(--space-2); flex-wrap: wrap; margin-top: var(--space-4); padding: var(--space-3); border: 1px dashed var(--neutral-300); border-radius: var(--radius-md); }
.moderation__label { font-size: 12px; font-weight: 700; text-transform: uppercase; color: var(--neutral-600); margin-right: var(--space-2); }
.feedback { margin-bottom: var(--space-4); padding: var(--space-3) var(--space-4); border-radius: var(--radius-md); background: var(--green-50); color: var(--green-700); font-size: var(--text-sm); }
.feedback--error { background: var(--red-50); color: var(--red-600); }
.hidden-notice { margin-bottom: var(--space-3); font-size: var(--text-sm); color: var(--red-600); }
.replies-title { font-size: var(--text-lg); font-weight: 700; margin-bottom: var(--space-4); }
.post-list, .post-children { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: var(--space-4); }
.post-children { margin-top: var(--space-3); padding-left: var(--space-8); border-left: 2px solid var(--neutral-100); }
.replying-to { display: flex; gap: var(--space-3); align-items: center; flex-wrap: wrap; font-size: var(--text-sm); color: var(--neutral-700); margin-bottom: var(--space-2); }
.link-btn { background: none; border: none; color: var(--green-700); text-decoration: underline; cursor: pointer; font-size: var(--text-sm); }
.pager { display: flex; justify-content: center; align-items: center; gap: var(--space-4); margin: var(--space-6) 0; font-size: var(--text-sm); }
.sr-only { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip: rect(0,0,0,0); border: 0; }
@media (max-width: 640px) { .post-children { padding-left: var(--space-4); } }
.thread-page {
  padding: var(--space-8) 0;
  min-height: 100vh;
  background: var(--neutral-50);
}

.back-link {
  display: inline-block;
  color: var(--neutral-500);
  text-decoration: none;
  font-weight: 500;
  margin-bottom: var(--space-6);
  transition: color var(--transition-fast);
}
.back-link:hover { color: var(--green-600); }

.thread-header { margin-bottom: var(--space-6); }
.badge { display: inline-block; font-size: 12px; font-weight: 600; padding: 4px 10px; border-radius: 12px; background: var(--green-100); color: var(--green-800); margin-bottom: var(--space-3); }
.title { font-family: var(--font-serif); font-size: var(--text-3xl); color: var(--neutral-900); margin-bottom: var(--space-3); line-height: 1.2; }
.meta { display: flex; align-items: center; gap: var(--space-2); color: var(--neutral-500); font-size: var(--text-sm); margin-bottom: var(--space-3); }
.dot { font-size: 10px; }
.tags { display: flex; gap: var(--space-2); }
.tag { font-size: 12px; color: var(--neutral-600); background: var(--neutral-200); padding: 2px 8px; border-radius: 4px; }

.post { background: white; border-radius: var(--radius-lg); padding: var(--space-6); box-shadow: 0 2px 12px rgba(0,0,0,0.03); margin-bottom: var(--space-6); }
.original-post { border-left: 4px solid var(--green-500); }
.post-content { white-space: pre-wrap; line-height: 1.6; color: var(--neutral-800); font-size: var(--text-base); }

.replies-section h3 { font-size: var(--text-xl); margin-bottom: var(--space-6); color: var(--neutral-800); padding-bottom: var(--space-2); border-bottom: 1px solid var(--neutral-200); }
.post-list { display: flex; flex-direction: column; gap: var(--space-4); margin-bottom: var(--space-8); }
.reply-post { padding: var(--space-5); }
.post-meta { display: flex; justify-content: space-between; margin-bottom: var(--space-3); font-size: var(--text-sm); }
.post-meta strong { color: var(--neutral-900); }
.post-meta .date { color: var(--neutral-500); }

.empty-replies { text-align: center; color: var(--neutral-500); padding: var(--space-8) 0; font-style: italic; }

.reply-form-container { background: white; padding: var(--space-6); border-radius: var(--radius-lg); border: 1px solid var(--neutral-200); }
.reply-form-container h4 { margin-bottom: var(--space-4); }
.form-textarea { width: 100%; padding: var(--space-3); border: 1px solid var(--color-border-input); border-radius: var(--radius-md); font-family: inherit; margin-bottom: var(--space-4); resize: vertical; }
.form-textarea:focus { outline: var(--focus-ring);
  outline-offset: 1px; border-color: var(--green-500); }
.form-actions { text-align: right; }
.auth-alert { padding: var(--space-3); border-radius: var(--radius-md); font-size: var(--text-sm); background: var(--red-50); color: var(--red-600); margin-bottom: var(--space-4); }
.auth-notice, .closed-notice { text-align: center; padding: var(--space-6); background: var(--neutral-100); border-radius: var(--radius-md); color: var(--neutral-600); }
.auth-notice a { color: var(--green-600); font-weight: bold; }

.post-actions { display: flex; gap: var(--space-4); align-items: center; border-top: 1px solid var(--neutral-100); padding-top: var(--space-3); }
.action-btn { background: none; border: none; font-size: 13px; color: var(--neutral-500); cursor: pointer; transition: color 0.2s; font-weight: 500; }
.action-btn:hover { color: var(--green-600); }
.action-btn.text-red:hover { color: var(--red-600); }
.mt-3 { margin-top: var(--space-3); }
.mt-4 { margin-top: var(--space-4); }
.mb-2 { margin-bottom: var(--space-2); }
.mb-4 { margin-bottom: var(--space-4); }
.text-sm { font-size: var(--text-sm); }
.text-gray { color: var(--neutral-500); }
.flex-actions { display: flex; gap: var(--space-2); justify-content: flex-end; }
.btn--sm { padding: 4px 12px; font-size: 13px; }

/* Modal */

.loading-state { padding: var(--space-12) 0; text-align: center; color: var(--neutral-500); }
</style>
