<template>
  <article class="post reply-post" :class="{ 'reply-post--nested': nested, 'reply-post--hidden': post.isHidden }">
    <div class="post-meta">
      <strong>{{ post.authorName }}</strong>
      <time class="date" :datetime="post.createdAt">{{ format.dateTime(post.createdAt) }}</time>
      <span v-if="edited" class="date">({{ $t('forum.thread.edited') }})</span>
    </div>
    <p v-if="orphan" class="post-context">{{ $t('forum.thread.reply_to_earlier') }}</p>
    <p v-if="post.isHidden" class="post-context post-context--hidden">{{ $t('forum.thread.hidden_notice') }}</p>

    <form v-if="editing" class="edit-form" @submit.prevent="save">
      <label :for="`edit-${post._id}`" class="sr-only">{{ $t('forum.thread.content_label') }}</label>
      <textarea :id="`edit-${post._id}`" v-model="draft" class="form-textarea mb-2" rows="3" required maxlength="5000" />
      <div class="flex-actions">
        <button type="button" class="btn btn--outline btn--sm" @click="editing = false">{{ $t('common.actions.cancel') }}</button>
        <button type="submit" class="btn btn--primary btn--sm" :disabled="busy">{{ $t('common.actions.save') }}</button>
      </div>
    </form>
    <div v-else class="post-content">{{ post.content }}</div>

    <div v-if="isAuthenticated && !editing" class="post-actions mt-3">
      <button v-if="!nested && !closed && user?.emailVerified !== false" type="button" class="action-btn" @click="emit('reply', post)">{{ $t('forum.thread.reply_to') }}</button>
      <button v-if="mine && (!closed || user?.isAdmin)" type="button" class="action-btn" @click="startEdit">{{ $t('forum.thread.edit') }}</button>
      <button v-if="mine || user?.isAdmin" type="button" class="action-btn text-red" :disabled="busy" @click="remove">{{ $t('forum.thread.delete') }}</button>
      <button v-if="!mine" type="button" class="action-btn" @click="emit('report', post._id)">{{ $t('forum.thread.report') }}</button>
    </div>
  </article>
</template>

<script setup lang="ts">
import type { ForumPostView } from '~/types/forum'

/** Un message du forum : réponse, modification, suppression et signalement (les droits sont vérifiés par le serveur). */
const props = defineProps<{ post: ForumPostView, closed?: boolean, nested?: boolean, orphan?: boolean }>()
const emit = defineEmits<{ reply: [post: ForumPostView], report: [id: string], changed: [], error: [message: string] }>()
const { t } = useI18n()
const confirm = useConfirm()
const format = useLocaleFormat()
const { isAuthenticated, user } = useAuth()

const mine = computed(() => user.value?.id === props.post.authorId)
// Modifié plus d'une minute après la publication.
const edited = computed(() => new Date(props.post.updatedAt).getTime() - new Date(props.post.createdAt).getTime() > 60_000)
const editing = ref(false)
const draft = ref('')
const busy = ref(false)

function startEdit() {
  draft.value = props.post.content
  editing.value = true
}

async function save() {
  busy.value = true
  try {
    await $fetch(`/api/forum/posts/${props.post._id}`, { method: 'PUT', body: { content: draft.value } })
    editing.value = false
    emit('changed')
  }
  catch (err) {
    emit('error', apiErrorMessage(err, t('forum.thread.action_failed')))
  }
  finally {
    busy.value = false
  }
}

async function remove() {
  if (!(await confirm({ title: t('forum.thread.dialog.delete_post.title'), message: t('forum.thread.delete_post_confirm'), confirmLabel: t('forum.thread.dialog.delete_post.confirm'), tone: 'danger' }))) return
  busy.value = true
  try {
    await $fetch(`/api/forum/posts/${props.post._id}`, { method: 'DELETE' })
    emit('changed')
  }
  catch (err) {
    emit('error', apiErrorMessage(err, t('forum.thread.action_failed')))
  }
  finally {
    busy.value = false
  }
}
</script>

<style scoped>
.post { background: var(--neutral-0); border: 1px solid var(--neutral-200); border-radius: var(--radius-xl); padding: var(--space-5); }
.reply-post--nested { background: var(--neutral-50); }
.reply-post--hidden { border-style: dashed; border-color: var(--red-300, #fca5a5); }
.post-meta { display: flex; gap: var(--space-3); align-items: baseline; flex-wrap: wrap; margin-bottom: var(--space-2); font-size: var(--text-sm); color: var(--neutral-800); }
.date { color: var(--neutral-500); font-size: 12px; }
.post-context { font-size: 12px; color: var(--neutral-500); margin-bottom: var(--space-2); }
.post-context--hidden { color: var(--red-600); }
.post-content { white-space: pre-wrap; line-height: 1.6; color: var(--neutral-800); overflow-wrap: anywhere; }
.post-actions { display: flex; gap: var(--space-4); flex-wrap: wrap; }
.action-btn { background: none; border: none; padding: 0; font-size: var(--text-sm); color: var(--neutral-600); cursor: pointer; text-decoration: underline; }
.action-btn:hover { color: var(--green-700); }
.text-red { color: var(--red-600); }
.flex-actions { display: flex; justify-content: flex-end; gap: var(--space-2); }
.form-textarea { width: 100%; }
.mt-3 { margin-top: var(--space-3); }
.mb-2 { margin-bottom: var(--space-2); }
.sr-only { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip: rect(0,0,0,0); border: 0; }
</style>
