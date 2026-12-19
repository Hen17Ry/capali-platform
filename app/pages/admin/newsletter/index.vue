<template>
  <div>
    <div class="admin-list-header">
      <div class="admin-page-header">
        <h1 class="admin-page-title">{{ $t('admin.newsletter.title') }}</h1>
        <p class="admin-page-desc">{{ $t('admin.newsletter.intro') }}</p>
      </div>
      <button type="button" class="btn btn--primary" :disabled="!total" @click="openCompose">{{ $t('admin.newsletter.compose') }}</button>
    </div>

    <p class="counts" aria-live="polite">{{ $t('admin.newsletter.count', { count: total }, total) }}</p>
    <p v-if="error" class="form-error" role="alert">{{ $t('admin.common.load_failed') }} <button type="button" class="link" @click="refresh()">{{ $t('common.actions.retry') }}</button></p>

    <div class="admin-table-wrap">
      <table class="admin-table" role="table">
        <caption class="sr-only">{{ $t('admin.newsletter.caption') }}</caption>
        <thead role="rowgroup">
          <tr role="row">
            <th scope="col" role="columnheader">{{ $t('admin.newsletter.columns.name') }}</th>
            <th scope="col" role="columnheader">{{ $t('admin.newsletter.columns.email') }}</th>
            <th scope="col" role="columnheader">{{ $t('admin.newsletter.columns.source') }}</th>
            <th scope="col" role="columnheader">{{ $t('admin.newsletter.columns.date') }}</th>
          </tr>
        </thead>
        <tbody role="rowgroup">
          <tr v-for="subscriber in pageItems" :key="subscriber.email" role="row">
            <td role="cell" :data-label="$t('admin.newsletter.columns.name')" class="cell-strong">{{ fullName(subscriber) || '—' }}</td>
            <td role="cell" :data-label="$t('admin.newsletter.columns.email')">{{ subscriber.email }}</td>
            <td role="cell" :data-label="$t('admin.newsletter.columns.source')">{{ sourceLabel(subscriber.source) }}</td>
            <td role="cell" :data-label="$t('admin.newsletter.columns.date')" class="cell-muted">{{ subscriber.createdAt ? format.shortDate(subscriber.createdAt) : '—' }}</td>
          </tr>
          <tr v-if="!pending && !total" role="row"><td role="cell" colspan="4" class="empty-row">{{ $t('admin.newsletter.empty') }}</td></tr>
        </tbody>
      </table>
    </div>
    <UiPagination v-model:page="page" :total="pageCount" :label="$t('admin.newsletter.pagination')" />

    <UiBaseModal v-model="showCompose" :title="$t('admin.newsletter.compose_title')" max-width="760px">
      <form class="compose" novalidate @submit.prevent="submit">
        <UiErrorSummary :items="summary" :field-ids="FIELD_IDS" />

        <div class="field">
          <label for="newsletter-subject" class="form-label">{{ $t('admin.newsletter.subject') }}</label>
          <input
            id="newsletter-subject" v-model.trim="subject" class="form-input" maxlength="200" required
            :aria-invalid="errors.subject ? 'true' : undefined" :aria-describedby="errors.subject ? 'newsletter-subject-error' : undefined"
          >
          <p v-if="errors.subject" id="newsletter-subject-error" class="field-error">{{ errors.subject }}</p>
        </div>

        <div class="field">
          <span id="newsletter-content-label" class="form-label">{{ $t('admin.newsletter.content') }}</span>
          <div class="editor" :class="{ 'editor--invalid': errors.content }">
            <div v-if="editor" class="editor__toolbar" role="toolbar" :aria-label="$t('admin.editor.toolbar')">
              <button
                v-for="tool in TOOLS" :key="tool.key" type="button" class="editor__tool"
                :aria-label="$t(`admin.newsletter.tools.${tool.key}`)" :title="$t(`admin.newsletter.tools.${tool.key}`)"
                :aria-pressed="tool.active ? (tool.active() ? 'true' : 'false') : undefined"
                @click="tool.run()"
              >
                <span v-if="tool.text" aria-hidden="true" class="editor__tool-text">{{ tool.text }}</span>
                <svg v-else width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path v-for="d in tool.paths" :key="d" :d="d" /></svg>
              </button>
            </div>
            <EditorContent :editor="editor" class="editor__content" />
          </div>
          <p v-if="uploading" class="field-hint" role="status">{{ $t('admin.newsletter.uploading') }}</p>
          <p v-if="errors.content" id="newsletter-content-error" class="field-error">{{ errors.content }}</p>
        </div>

        <p class="compose__note">{{ $t('admin.newsletter.audience_note', { count: total }, total) }}</p>
        <p v-if="sendError" class="form-error" role="alert">{{ sendError }}</p>

        <div class="compose__actions">
          <button type="button" class="btn btn--ghost" @click="showCompose = false">{{ $t('common.actions.cancel') }}</button>
          <button type="submit" class="btn btn--primary" :disabled="sending || uploading" :aria-busy="sending ? 'true' : undefined">
            {{ sending ? $t('admin.newsletter.sending') : $t('admin.newsletter.send', { count: total }, total) }}
          </button>
        </div>
      </form>
    </UiBaseModal>

    <input ref="imageInput" type="file" accept="image/jpeg,image/png,image/webp,image/gif" class="sr-only" tabindex="-1" aria-hidden="true" @change="uploadImage">
    <input ref="docInput" type="file" class="sr-only" tabindex="-1" aria-hidden="true" @change="uploadDocument">
  </div>
</template>

<script setup lang="ts">
/**
 * Newsletter : audience (membres à l'adresse confirmée qui acceptent les emails, abonnés du formulaire public),
 * rédaction et envoi. L'envoi est irréversible : confirmation explicite, puis trace au journal d'audit (serveur).
 */
import { useEditor, EditorContent } from '@tiptap/vue-3'
import StarterKit from '@tiptap/starter-kit'
import Underline from '@tiptap/extension-underline'
import Link from '@tiptap/extension-link'
import Image from '@tiptap/extension-image'
import Placeholder from '@tiptap/extension-placeholder'

definePageMeta({ layout: 'admin' })

interface Subscriber { id: string, firstName: string | null, lastName?: string | null, email: string, source: string | null, createdAt: string | null }

const PAGE_SIZE = 25
const FIELD_IDS = { subject: 'newsletter-subject', content: 'newsletter-content' }
const MEMBER_STATUSES = ['predeparture', 'newcomer', 'installed', 'mentor']

const { t } = useI18n()
const format = useLocaleFormat()
const { statusLabel } = useLabels()
const toast = useToast()
const confirm = useConfirm()

const { data: subscribers, pending, error, refresh } = await useFetch<Subscriber[]>('/api/admin/newsletter/subscribers', { key: 'admin-newsletter-subscribers' })
const total = computed(() => subscribers.value?.length ?? 0)
const page = ref(1)
const pageCount = computed(() => Math.max(1, Math.ceil(total.value / PAGE_SIZE)))
const pageItems = computed(() => (subscribers.value ?? []).slice((page.value - 1) * PAGE_SIZE, page.value * PAGE_SIZE))

function fullName(subscriber: Subscriber) {
  return [subscriber.firstName, subscriber.lastName].filter(Boolean).join(' ')
}

/** Origine : statut du membre (compte) ou formulaire public (abonné externe). */
function sourceLabel(source: string | null) {
  if (source && MEMBER_STATUSES.includes(source)) return t('admin.newsletter.source_member', { status: statusLabel(source) })
  if (source === 'orientation_test') return t('admin.newsletter.source_orientation')
  return source ? t('admin.newsletter.source_form', { source }) : '—'
}

const showCompose = ref(false)
const subject = ref('')
const sending = ref(false)
const uploading = ref(false)
const sendError = ref('')
const errors = reactive<{ subject?: string, content?: string }>({})
const summary = computed(() => (['subject', 'content'] as const).filter(key => errors[key]).map(key => ({ path: key, message: errors[key]! })))
const imageInput = ref<HTMLInputElement | null>(null)
const docInput = ref<HTMLInputElement | null>(null)

const editor = useEditor({
  content: '',
  extensions: [
    StarterKit,
    Underline,
    Link.configure({ openOnClick: false }),
    Image,
    Placeholder.configure({ placeholder: () => t('admin.newsletter.placeholder') }),
  ],
  editorProps: {
    attributes: { 'id': 'newsletter-content', 'role': 'textbox', 'aria-multiline': 'true', 'aria-labelledby': 'newsletter-content-label' },
  },
})

const run = () => editor.value!.chain().focus()
const TOOLS = [
  { key: 'bold', paths: ['M6 4h8a4 4 0 0 1 0 8H6z', 'M6 12h9a4 4 0 0 1 0 8H6z'], run: () => run().toggleBold().run(), active: () => editor.value?.isActive('bold') },
  { key: 'italic', paths: ['M19 4h-9', 'M14 20H5', 'M15 4 9 20'], run: () => run().toggleItalic().run(), active: () => editor.value?.isActive('italic') },
  { key: 'underline', paths: ['M6 3v7a6 6 0 0 0 12 0V3', 'M4 21h16'], run: () => run().toggleUnderline().run(), active: () => editor.value?.isActive('underline') },
  { key: 'heading', text: 'T1', run: () => run().toggleHeading({ level: 2 }).run(), active: () => editor.value?.isActive('heading', { level: 2 }) },
  { key: 'subheading', text: 'T2', run: () => run().toggleHeading({ level: 3 }).run(), active: () => editor.value?.isActive('heading', { level: 3 }) },
  { key: 'bullets', paths: ['M8 6h13', 'M8 12h13', 'M8 18h13', 'M3 6h.01', 'M3 12h.01', 'M3 18h.01'], run: () => run().toggleBulletList().run(), active: () => editor.value?.isActive('bulletList') },
  { key: 'numbers', paths: ['M10 6h11', 'M10 12h11', 'M10 18h11', 'M4 6h1v4', 'M4 10h2', 'M6 18H4c0-1 2-2 2-3s-1-1.5-2-1'], run: () => run().toggleOrderedList().run(), active: () => editor.value?.isActive('orderedList') },
  { key: 'link', paths: ['M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71', 'M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71'], run: addLink, active: () => editor.value?.isActive('link') },
  { key: 'image', paths: ['M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z', 'M8.5 10a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3z', 'M21 15l-5-5L5 21'], run: () => imageInput.value?.click() },
  { key: 'document', paths: ['M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z', 'M14 2v6h6', 'M16 13H8', 'M16 17H8'], run: () => docInput.value?.click() },
]

function openCompose() {
  subject.value = ''
  sendError.value = ''
  delete errors.subject
  delete errors.content
  editor.value?.commands.setContent('')
  showCompose.value = true
}

async function addLink() {
  if (!editor.value) return
  const url = await confirm.prompt({
    title: t('admin.editor.link_title'),
    label: t('admin.editor.link_label'),
    hint: t('admin.editor.link_hint'),
    value: editor.value.getAttributes('link').href ?? '',
    placeholder: 'https://',
    type: 'url',
    confirmLabel: t('admin.editor.link_apply'),
  })
  if (url === null) return
  const chain = editor.value.chain().focus().extendMarkRange('link')
  if (!url.trim()) chain.unsetLink().run()
  else if (/^(https?:|mailto:)/i.test(url.trim())) chain.setLink({ href: url.trim() }).run()
  else toast.error(t('admin.editor.link_invalid'))
}

/** Insère après la sélection courante (sans remplacer une image sélectionnée). */
function insertAtSelectionEnd(content: Parameters<NonNullable<typeof editor.value>['commands']['insertContent']>[0]) {
  if (!editor.value) return
  const position = editor.value.state.selection.to
  editor.value.chain().focus().setTextSelection(position).insertContent(content).run()
}

async function upload(event: Event, endpoint: string, folder: string) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  if (!file) return null
  const body = new FormData()
  body.append('file', file)
  uploading.value = true
  try {
    const response = await $fetch<{ data?: { url?: string, name?: string } }>(endpoint, { method: 'POST', body, query: { folder } })
    return response.data?.url ? { url: response.data.url, name: response.data.name || file.name } : null
  }
  catch (failure) {
    toast.error(apiErrorMessage(failure, t('admin.newsletter.upload_failed')))
    return null
  }
  finally {
    uploading.value = false
    input.value = ''
  }
}

async function uploadImage(event: Event) {
  const result = await upload(event, '/api/upload/image', 'newsletter_images')
  if (!result) return
  const alt = await confirm.prompt({ title: t('admin.editor.alt_title'), label: t('admin.editor.alt_label'), hint: t('admin.editor.alt_hint'), confirmLabel: t('admin.editor.alt_apply') })
  insertAtSelectionEnd({ type: 'image', attrs: { src: result.url, alt: alt ?? '' } })
}

async function uploadDocument(event: Event) {
  const result = await upload(event, '/api/upload/file', 'newsletter_docs')
  if (!result) return
  // Nœud texte avec lien (et non une chaîne HTML) : le nom du fichier n'est jamais interprété comme du HTML.
  insertAtSelectionEnd([
    { type: 'text', text: t('admin.newsletter.attachment', { name: result.name }), marks: [{ type: 'link', attrs: { href: result.url, target: '_blank', rel: 'noopener noreferrer' } }] },
    { type: 'text', text: ' ' },
  ])
}

function validate() {
  delete errors.subject
  delete errors.content
  if (subject.value.length < 3) errors.subject = t('admin.newsletter.errors.subject')
  const empty = !editor.value || (editor.value.isEmpty && !editor.value.getHTML().includes('<img'))
  if (empty) errors.content = t('admin.newsletter.errors.content')
  return !errors.subject && !errors.content
}

async function submit() {
  sendError.value = ''
  if (!validate() || !editor.value) return
  const confirmed = await confirm({
    title: t('admin.newsletter.confirm_title'),
    message: t('admin.newsletter.confirm_message', { subject: subject.value, count: total.value }, total.value),
    confirmLabel: t('admin.newsletter.send', { count: total.value }, total.value),
  })
  if (!confirmed) return
  sending.value = true
  try {
    const response = await $fetch<{ message?: string }>('/api/admin/newsletter/send', {
      method: 'POST',
      body: { subject: subject.value, html: editor.value.getHTML(), recipientEmails: (subscribers.value ?? []).map(item => item.email) },
    })
    showCompose.value = false
    toast.success(response.message || t('admin.newsletter.sent'))
  }
  catch (failure) {
    sendError.value = apiErrorMessage(failure, t('admin.common.action_failed'))
  }
  finally {
    sending.value = false
  }
}

onBeforeUnmount(() => editor.value?.destroy())
</script>

<style scoped>
.counts { margin-bottom: var(--space-4); font-size: var(--text-sm); color: var(--color-text-muted); }
.compose { display: grid; gap: var(--space-4); }
.compose .field { display: grid; gap: var(--space-2); margin: 0; }
.compose__note { font-size: var(--text-sm); color: var(--color-text-muted); }
.compose__actions { display: flex; justify-content: flex-end; flex-wrap: wrap; gap: var(--space-3); }
.editor { border: 1px solid var(--color-border-input); border-radius: var(--radius-md); background: var(--neutral-0); }
.editor:focus-within { outline: var(--focus-ring); outline-offset: 2px; }
.editor--invalid { border-color: var(--color-danger); }
.editor__toolbar { display: flex; flex-wrap: wrap; gap: 2px; padding: var(--space-1); border-bottom: 1px solid var(--color-border); background: var(--color-surface-muted); border-radius: var(--radius-md) var(--radius-md) 0 0; }
.editor__tool { display: inline-flex; align-items: center; justify-content: center; min-width: 36px; height: 36px; border: 0; border-radius: var(--radius-sm); background: transparent; color: var(--neutral-800); cursor: pointer; }
.editor__tool:hover { background: var(--neutral-100); }
.editor__tool[aria-pressed='true'] { background: var(--green-100); color: var(--green-800); }
.editor__tool-text { font-family: var(--font-serif); font-weight: 700; font-size: 14px; }
.editor__content { min-height: 260px; max-height: 50vh; overflow-y: auto; padding: var(--space-3) var(--space-4); }
.editor__content :deep(.ProseMirror) { min-height: 240px; outline: none; }
.editor__content :deep(.ProseMirror p.is-editor-empty:first-child::before) { content: attr(data-placeholder); float: left; height: 0; color: var(--color-text-subtle); pointer-events: none; }
.editor__content :deep(.ProseMirror p) { margin-bottom: var(--space-2); }
.editor__content :deep(.ProseMirror img) { max-width: 100%; height: auto; border-radius: var(--radius-md); }
.editor__content :deep(.ProseMirror a) { color: var(--color-link); text-decoration: underline; }
.editor__content :deep(.ProseMirror ul), .editor__content :deep(.ProseMirror ol) { padding-left: var(--space-6); margin-bottom: var(--space-2); }
</style>
