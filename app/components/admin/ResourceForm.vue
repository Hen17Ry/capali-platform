<template>
  <div>
    <div class="admin-page-header">
      <NuxtLinkLocale to="/admin/resources" class="back-link"><span aria-hidden="true">←</span> {{ $t('admin.resources.back') }}</NuxtLinkLocale>
      <h1 class="admin-page-title">{{ isEdit ? $t('admin.resources.form.edit_title') : $t('admin.resources.form.new_title') }}</h1>
    </div>

    <p v-if="loadFailed" class="form-error" role="alert">{{ $t('admin.resources.form.load_error') }}</p>

    <template v-else>
      <!-- Import depuis un lien (création seulement) : préremplit le formulaire, rien n'est publié. -->
      <form v-if="!isEdit" class="import-bar" novalidate @submit.prevent="importFromUrl">
        <div class="field import-bar__field">
          <label for="resource-import">{{ $t('admin.resources.form.import_label') }} <span class="form-optional">({{ $t('common.optional') }})</span></label>
          <p id="resource-import-hint" class="form-hint">{{ $t('admin.resources.form.import_hint') }}</p>
          <div class="import-bar__row">
            <input id="resource-import" v-model="importUrl" type="url" inputmode="url" class="form-input" placeholder="https://" aria-describedby="resource-import-hint" :aria-invalid="importError ? 'true' : undefined">
            <button type="submit" class="btn btn--secondary" :disabled="importLoading || !importUrl.trim()" :aria-busy="importLoading ? 'true' : undefined">{{ $t('admin.resources.form.import') }}</button>
          </div>
        </div>
        <p v-if="importError" class="form-error" role="alert">{{ importError }}</p>
        <p v-if="importDone" class="import-bar__done" role="status">{{ $t('admin.resources.form.imported') }}</p>
      </form>

      <form class="admin-form" novalidate @submit.prevent="submitForm">
        <UiErrorSummary :items="issues" :field-ids="FIELD_IDS" />

        <div class="admin-form__grid">
          <div class="admin-form__main">
            <fieldset class="form-card">
              <legend class="form-card__title">{{ $t('admin.resources.form.content') }}</legend>
              <div class="field">
                <label for="resource-title">{{ $t('admin.resources.form.title') }}</label>
                <input id="resource-title" v-model="form.title" type="text" class="form-input" required minlength="3" maxlength="255" :aria-invalid="invalid('title')">
              </div>
              <div class="field">
                <label for="resource-excerpt">{{ $t('admin.resources.form.excerpt') }} <span class="form-optional">({{ $t('common.optional') }})</span></label>
                <textarea id="resource-excerpt" v-model="form.excerpt" class="form-textarea" rows="3" maxlength="500" aria-describedby="resource-excerpt-hint" :aria-invalid="invalid('excerpt')" />
                <p id="resource-excerpt-hint" class="form-hint">{{ $t('admin.resources.form.excerpt_hint', { count: form.excerpt.length }) }}</p>
              </div>

              <div class="field">
                <span id="resource-content-label" class="field__label">{{ $t('admin.resources.form.body') }}</span>
                <div class="editor-tabs" role="tablist" :aria-label="$t('admin.resources.form.body')">
                  <button id="tab-edit" type="button" role="tab" class="editor-tab" :aria-selected="activeTab === 'edit' ? 'true' : 'false'" aria-controls="panel-edit" :tabindex="activeTab === 'edit' ? 0 : -1" @click="activeTab = 'edit'" @keydown.right.prevent="switchTab('preview')" @keydown.left.prevent="switchTab('preview')">{{ $t('admin.resources.form.tab_edit') }}</button>
                  <button id="tab-preview" type="button" role="tab" class="editor-tab" :aria-selected="activeTab === 'preview' ? 'true' : 'false'" aria-controls="panel-preview" :tabindex="activeTab === 'preview' ? 0 : -1" @click="activeTab = 'preview'" @keydown.right.prevent="switchTab('edit')" @keydown.left.prevent="switchTab('edit')">{{ $t('admin.resources.form.tab_preview') }}</button>
                </div>
                <div v-show="activeTab === 'edit'" id="panel-edit" role="tabpanel" aria-labelledby="tab-edit">
                  <ClientOnly>
                    <AdminRichEditor id="resource-content" v-model="form.content" :label="$t('admin.resources.form.body')" :invalid="Boolean(invalid('content'))" />
                    <template #fallback>
                      <p class="form-hint">{{ $t('admin.common.loading') }}</p>
                    </template>
                  </ClientOnly>
                </div>
                <div v-if="activeTab === 'preview'" id="panel-preview" role="tabpanel" aria-labelledby="tab-preview" class="preview" tabindex="0">
                  <p class="preview__meta">{{ form.theme ? themeLabel(form.theme) : $t('admin.resources.form.no_theme') }} · {{ resourceLevelLabel(form.targetLevel) }} · {{ resourceTypeLabel(form.type) }}</p>
                  <h2 class="preview__title">{{ form.title || $t('admin.resources.form.untitled') }}</h2>
                  <p v-if="form.excerpt" class="preview__excerpt">{{ form.excerpt }}</p>
                  <!-- HTML produit par l'éditeur (schéma restreint) ; le serveur l'assainit encore à l'affichage public. -->
                  <!-- eslint-disable-next-line vue/no-v-html -->
                  <div v-if="form.content" class="preview__body" v-html="form.content" />
                  <p v-else class="form-hint">{{ $t('admin.resources.form.empty_body') }}</p>
                </div>
              </div>
            </fieldset>
          </div>

          <div class="admin-form__side">
            <fieldset class="form-card">
              <legend class="form-card__title">{{ $t('admin.resources.form.classification') }}</legend>
              <div class="field">
                <label for="resource-theme">{{ $t('admin.resources.form.theme') }}</label>
                <select id="resource-theme" v-model="form.theme" class="form-select" required :aria-invalid="invalid('theme')">
                  <option value="" disabled>{{ $t('admin.resources.form.choose') }}</option>
                  <option v-for="theme in THEMES" :key="theme" :value="theme">{{ themeLabel(theme) }}</option>
                </select>
              </div>
              <div class="field">
                <label for="resource-level">{{ $t('admin.resources.form.level') }}</label>
                <select id="resource-level" v-model="form.targetLevel" class="form-select" required>
                  <option v-for="level in LEVELS" :key="level" :value="level">{{ resourceLevelLabel(level) }}</option>
                </select>
              </div>
              <div class="field">
                <label for="resource-type">{{ $t('admin.resources.form.type') }}</label>
                <select id="resource-type" v-model="form.type" class="form-select">
                  <option v-for="type in TYPES" :key="type" :value="type">{{ resourceTypeLabel(type) }}</option>
                </select>
              </div>
              <div class="field">
                <label for="resource-country">{{ $t('admin.resources.form.country') }}</label>
                <select id="resource-country" v-model="form.targetCountry" class="form-select">
                  <option v-for="country in COUNTRIES" :key="country" :value="country">{{ $t(`content.resource_meta.countries.${country}`) }}</option>
                </select>
              </div>
              <div v-if="form.type === 'video'" class="field">
                <label for="resource-video">{{ $t('admin.resources.form.video_id') }} <span class="form-optional">({{ $t('common.optional') }})</span></label>
                <input id="resource-video" v-model="form.videoId" type="text" class="form-input" maxlength="20" autocomplete="off" spellcheck="false" aria-describedby="resource-video-hint" :aria-invalid="invalid('videoId')">
                <p id="resource-video-hint" class="form-hint">{{ $t('admin.resources.form.video_hint') }}</p>
              </div>
            </fieldset>

            <fieldset class="form-card">
              <legend class="form-card__title">{{ $t('admin.resources.form.cover') }} <span class="form-optional">({{ $t('common.optional') }})</span></legend>
              <AdminImageUpload v-model="form.coverImage" folder="covers" input-id="resource-cover" />
            </fieldset>

            <div v-if="form.sourceUrl" class="form-card">
              <h2 class="form-card__title">{{ $t('admin.resources.form.source') }}</h2>
              <p class="source">{{ form.sourcePlatform || 'Web' }} · <a :href="form.sourceUrl" target="_blank" rel="noopener noreferrer" class="link">{{ $t('admin.resources.form.source_link') }}</a></p>
            </div>

            <fieldset class="form-card form-card--actions">
              <legend class="form-card__title">{{ $t('admin.resources.form.publication') }}</legend>
              <div class="field field--check">
                <input id="resource-draft" v-model="form.isDraft" type="checkbox" aria-describedby="resource-draft-hint">
                <label for="resource-draft">{{ $t('admin.resources.form.draft') }}</label>
              </div>
              <p id="resource-draft-hint" class="form-hint">{{ form.isDraft ? $t('admin.resources.form.draft_hint') : $t('admin.resources.form.published_hint') }}</p>
              <button type="submit" class="btn btn--primary btn--full" :disabled="submitting" :aria-busy="submitting ? 'true' : undefined">
                {{ isEdit ? $t('admin.common.save') : $t('admin.resources.form.create') }}
              </button>
              <NuxtLinkLocale to="/admin/resources" class="btn btn--ghost btn--full">{{ $t('common.actions.cancel') }}</NuxtLinkLocale>
            </fieldset>
          </div>
        </div>
      </form>
    </template>
  </div>
</template>

<script setup lang="ts">
/**
 * Formulaire de ressource du back-office, commun à la création (/admin/resources/new) et à la modification
 * (/admin/resources/:id/edit) : éditeur riche (RES-05 : titres, listes, liens, images), aperçu, brouillon (RES-06),
 * import depuis un lien. Les erreurs s'affichent en récapitulatif relié aux champs.
 */
const props = defineProps<{ resourceId?: string }>()

const THEMES = ['logement', 'banque', 'etudes', 'emploi', 'vie_quotidienne', 'sante', 'orientation', 'droits'] as const
const LEVELS = ['predeparture', 'first_month', 'installed'] as const
const TYPES = ['article', 'video', 'webinar'] as const
const COUNTRIES = ['both', 'benin', 'france'] as const
const FIELD_IDS: Record<string, string> = {
  title: 'resource-title',
  excerpt: 'resource-excerpt',
  content: 'resource-content',
  theme: 'resource-theme',
  targetLevel: 'resource-level',
  type: 'resource-type',
  targetCountry: 'resource-country',
  videoId: 'resource-video',
  coverImage: 'resource-cover',
}

const { t } = useI18n()
const toast = useToast()
const localePath = useLocalePath()
const { themeLabel, resourceLevelLabel, resourceTypeLabel } = useLabels()
const isEdit = computed(() => Boolean(props.resourceId))

const form = reactive({
  title: '',
  excerpt: '',
  content: '',
  coverImage: '',
  type: 'article',
  theme: '',
  targetLevel: 'predeparture',
  targetCountry: 'both',
  isDraft: true,
  sourceUrl: '',
  sourcePlatform: '',
  videoId: '',
})

const loadFailed = ref(false)
if (props.resourceId) {
  const { data, error } = await useFetch<{ data: Partial<Record<keyof typeof form, unknown>> }>(`/api/admin/resources/${props.resourceId}`)
  const resource = data.value?.data
  if (error.value || !resource) loadFailed.value = true
  else {
    for (const key of Object.keys(form) as Array<keyof typeof form>) {
      const value = resource[key]
      if (value !== null && value !== undefined) (form as Record<string, unknown>)[key] = value
    }
  }
}

const activeTab = ref<'edit' | 'preview'>('edit')
function switchTab(tab: 'edit' | 'preview') {
  activeTab.value = tab
  nextTick(() => document.getElementById(`tab-${tab}`)?.focus())
}

// Import depuis un lien (Instagram, LinkedIn, TikTok, YouTube, site web).
const importUrl = ref('')
const importLoading = ref(false)
const importError = ref('')
const importDone = ref(false)
async function importFromUrl() {
  if (!importUrl.value.trim()) return
  importLoading.value = true
  importError.value = ''
  importDone.value = false
  try {
    const { data: scraped } = await $fetch<{ data: { title?: string, description?: string, content?: string, image?: string, platform?: string, type?: string, videoId?: string } }>('/api/admin/resources/scrape', {
      method: 'POST',
      body: { url: importUrl.value.trim() },
    })
    if (scraped.title) form.title = scraped.title
    if (scraped.description) form.excerpt = scraped.description.slice(0, 500)
    if (scraped.content) form.content = scraped.content
    if (scraped.image) form.coverImage = scraped.image
    if (scraped.platform) form.sourcePlatform = scraped.platform
    if (scraped.type) form.type = scraped.type
    if (scraped.videoId) form.videoId = scraped.videoId
    form.sourceUrl = importUrl.value.trim()
    importDone.value = true
  }
  catch (error) {
    importError.value = apiErrorMessage(error, t('admin.resources.form.import_failed'))
  }
  finally {
    importLoading.value = false
  }
}

const issues = ref<Array<{ path: string, message: string }>>([])
const invalid = (path: string) => (issues.value.some(issue => issue.path === path) ? 'true' : undefined)

/** Contrôles du navigateur avant l'envoi : mêmes règles que le serveur (resourceInputSchema). */
function localIssues() {
  const list: Array<{ path: string, message: string }> = []
  if (form.title.trim().length < 3) list.push({ path: 'title', message: t('admin.resources.form.errors.title') })
  if (!form.content.trim()) list.push({ path: 'content', message: t('admin.resources.form.errors.content') })
  if (!form.theme) list.push({ path: 'theme', message: t('admin.resources.form.errors.theme') })
  return list
}

const submitting = ref(false)
async function submitForm() {
  issues.value = localIssues()
  if (issues.value.length) {
    if (issues.value.some(issue => issue.path === 'content')) activeTab.value = 'edit'
    return
  }
  submitting.value = true
  try {
    if (props.resourceId) await $fetch(`/api/admin/resources/${props.resourceId}`, { method: 'PATCH', body: form })
    else await $fetch('/api/admin/resources', { method: 'POST', body: form })
    toast.success(t(form.isDraft ? 'admin.resources.form.saved_draft' : 'admin.resources.form.saved_published'))
    await navigateTo(localePath('/admin/resources'))
  }
  catch (error) {
    const fieldIssues = apiErrorIssues(error)
    issues.value = fieldIssues.length ? fieldIssues : [{ path: '', message: apiErrorMessage(error, t('admin.common.save_failed')) }]
  }
  finally {
    submitting.value = false
  }
}
</script>

<style scoped>
.import-bar { margin-bottom: var(--space-6); padding: var(--space-4) var(--space-5); background: var(--color-surface); border: 1px dashed var(--color-border-strong); border-radius: var(--radius-lg); display: grid; gap: var(--space-2); }
.import-bar__field { margin: 0; }
.import-bar__row { display: flex; flex-wrap: wrap; gap: var(--space-2); }
.import-bar__row .form-input { flex: 1 1 240px; }
.import-bar__done { font-size: var(--text-sm); font-weight: 600; color: var(--color-success); }

.field__label { font-size: var(--text-sm); font-weight: 600; color: var(--color-heading); }
.editor-tabs { display: flex; gap: var(--space-1); border-bottom: 1px solid var(--color-border); }
.editor-tab { min-height: 40px; padding: var(--space-2) var(--space-4); font-size: var(--text-sm); font-weight: 600; color: var(--color-text-muted); border-bottom: 3px solid transparent; margin-bottom: -1px; }
.editor-tab[aria-selected='true'] { color: var(--color-heading); border-bottom-color: var(--green-600); }

.preview { padding: var(--space-5); border: 1px solid var(--color-border); border-radius: var(--radius-md); min-height: 240px; }
.preview__meta { font-size: var(--text-xs); font-weight: 600; color: var(--green-700); margin-bottom: var(--space-2); }
.preview__title { font-family: var(--font-serif); font-size: var(--text-2xl); color: var(--color-heading); margin-bottom: var(--space-3); }
.preview__excerpt { color: var(--color-text-muted); margin-bottom: var(--space-4); }
.preview__body :deep(h2), .preview__body :deep(h3) { font-family: var(--font-serif); margin: var(--space-4) 0 var(--space-2); color: var(--color-heading); }
.preview__body :deep(p) { margin-bottom: var(--space-3); line-height: 1.7; }
.preview__body :deep(ul), .preview__body :deep(ol) { padding-left: var(--space-6); margin-bottom: var(--space-3); }
.preview__body :deep(img) { max-width: 100%; height: auto; }
.source { font-size: var(--text-sm); }
</style>
