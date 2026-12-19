<template>
  <div class="forum-page">
    <header class="forum-header">
      <div class="container">
        <h1>{{ $t('forum.title') }}</h1>
        <p>{{ $t('forum.intro') }}</p>
        <template v-if="isAuthenticated">
          <button v-if="canPost" type="button" class="btn btn--primary" @click="openCreate">+ {{ $t('forum.new_thread') }}</button>
          <p v-else class="auth-notice">{{ $t('forum.verify_to_post') }}</p>
        </template>
        <div v-else class="auth-notice">
          {{ $t('forum.login_to_post') }}
          <NuxtLinkLocale :to="{ path: '/auth/login', query: { redirect: '/forum' } }">{{ $t('forum.login') }}</NuxtLinkLocale>
          ·
          <NuxtLinkLocale to="/auth/register">{{ $t('forum.register') }}</NuxtLinkLocale>
        </div>
      </div>
    </header>

    <div class="container forum-container">
      <aside class="forum-sidebar">
        <h2>{{ $t('forum.categories') }}</h2>
        <ul class="category-list">
          <li>
            <button type="button" class="category-btn" :class="{ active: !selectedCategory }" :aria-pressed="!selectedCategory" @click="setCategory('')">
              {{ $t('forum.all') }}
            </button>
          </li>
          <li v-for="code in FORUM_CATEGORY_CODES" :key="code">
            <button type="button" class="category-btn" :class="{ active: selectedCategory === code }" :aria-pressed="selectedCategory === code" @click="setCategory(code)">
              {{ categoryLabel(code) }}
            </button>
          </li>
        </ul>
      </aside>

      <div class="forum-main">
        <form class="forum-filters" role="search" @submit.prevent>
          <input v-model="searchInput" type="search" :aria-label="$t('forum.search')" :placeholder="$t('forum.search_placeholder')" class="form-input search-input">
          <select v-model="sortBy" class="form-select sort-select" :aria-label="$t('forum.sort_label')">
            <option value="newest">{{ $t('forum.sort_newest') }}</option>
            <option value="popular">{{ $t('forum.sort_popular') }}</option>
          </select>
        </form>

        <UiSkeletonList v-if="pending && !threads.length" :count="4" :label="$t('forum.loading')" />
        <div v-else-if="error" class="error-state" role="alert">
          {{ $t('forum.load_failed') }}
          <button type="button" class="btn btn--outline btn--sm" @click="refresh()">{{ $t('common.actions.retry') }}</button>
        </div>
        <div v-else-if="threads.length === 0" class="empty-state">
          <p>{{ hasFilters ? $t('forum.empty_filtered') : $t('forum.empty') }}</p>
          <button v-if="canPost" type="button" class="btn btn--primary btn--sm" @click="openCreate">{{ $t('forum.first_question') }}</button>
          <NuxtLinkLocale v-else-if="!isAuthenticated" :to="{ path: '/auth/login', query: { redirect: '/forum' } }" class="btn btn--outline btn--sm">{{ $t('forum.login_to_ask') }}</NuxtLinkLocale>
        </div>
        <template v-else>
          <p class="results-count" aria-live="polite">{{ $t('forum.results', { n: total }, total) }}</p>
          <ul class="thread-list">
            <li v-for="thread in threads" :key="thread._id">
              <NuxtLinkLocale :to="`/forum/${thread._id}`" class="thread-card">
                <div class="thread-main">
                  <div class="thread-badges">
                    <span v-if="thread.isPinned" class="badge badge--pinned">{{ $t('forum.pinned') }}</span>
                    <span v-if="thread.isClosed" class="badge badge--closed">{{ $t('forum.closed') }}</span>
                    <span v-if="thread.isHidden" class="badge badge--hidden">{{ $t('forum.hidden') }}</span>
                    <span class="badge badge--category">{{ categoryLabel(thread.category) }}</span>
                  </div>
                  <h2 class="thread-title">{{ thread.title }}</h2>
                  <p class="thread-meta">
                    {{ $t('forum.by', { name: thread.authorName }) }} · {{ $t('forum.last_activity', { when: format.relative(thread.lastActivityAt) }) }}
                  </p>
                  <div v-if="thread.tags?.length" class="thread-tags">
                    <span v-for="tag in thread.tags" :key="tag" class="tag">#{{ tag }}</span>
                  </div>
                </div>
                <div class="thread-stats">
                  <p class="stat">{{ $t('forum.views', { n: format.number(thread.viewCount) }, thread.viewCount) }}</p>
                  <p class="stat">{{ $t('forum.replies', { n: format.number(thread.replyCount) }, thread.replyCount) }}</p>
                </div>
              </NuxtLinkLocale>
            </li>
          </ul>
          <nav v-if="totalPages > 1" class="pager" :aria-label="$t('common.pagination.label')">
            <button type="button" class="btn btn--outline btn--sm" :disabled="page <= 1" @click="page--">{{ $t('common.actions.previous') }}</button>
            <span>{{ $t('common.pagination.page_of', { page, total: totalPages }) }}</span>
            <button type="button" class="btn btn--outline btn--sm" :disabled="page >= totalPages" @click="page++">{{ $t('common.actions.next') }}</button>
          </nav>
        </template>
      </div>
    </div>

    <UiBaseModal v-model="showCreateModal" :title="$t('forum.create.title')">
      <form id="create-thread" class="form" @submit.prevent="createThread">
        <p class="form-hint">{{ $t('forum.create.rules') }}</p>
        <div class="form-group">
          <label for="forum-title">{{ $t('forum.create.field_title') }} <span aria-hidden="true">*</span></label>
          <input id="forum-title" v-model="newThread.title" type="text" required class="form-input" :placeholder="$t('forum.create.title_placeholder')" minlength="5" maxlength="150">
        </div>
        <div class="form-group">
          <label for="forum-category">{{ $t('forum.create.category') }} <span aria-hidden="true">*</span></label>
          <select id="forum-category" v-model="newThread.category" required class="form-select">
            <option v-for="code in FORUM_CATEGORY_CODES" :key="code" :value="code">{{ categoryLabel(code) }}</option>
          </select>
        </div>
        <div class="form-group">
          <label for="forum-content">{{ $t('forum.create.content') }} <span aria-hidden="true">*</span></label>
          <textarea id="forum-content" v-model="newThread.content" required minlength="10" maxlength="10000" class="form-textarea" rows="6" :placeholder="$t('forum.create.content_placeholder')" />
        </div>
        <div class="form-group">
          <label for="forum-tags">{{ $t('forum.create.tags') }}</label>
          <input id="forum-tags" v-model="newThread.tags" type="text" class="form-input" :placeholder="$t('forum.create.tags_placeholder')">
        </div>
        <p v-if="createError" class="auth-alert auth-alert--error" role="alert">{{ createError }}</p>
      </form>
      <template #footer>
        <button type="button" class="btn btn--outline" @click="showCreateModal = false">{{ $t('common.actions.cancel') }}</button>
        <button type="submit" form="create-thread" class="btn btn--primary" :disabled="isCreating">
          {{ isCreating ? $t('forum.create.publishing') : $t('forum.create.publish') }}
        </button>
      </template>
    </UiBaseModal>
  </div>
</template>

<script setup lang="ts">
import { FORUM_CATEGORY_CODES } from '~/utils/forumCategories'

const { t } = useI18n()
useSeoMeta({
  title: () => t('forum.seo_title'),
  description: () => t('forum.seo_description'),
})

interface ThreadSummary {
  _id: string
  title: string
  category: string
  authorName: string
  tags?: string[]
  isPinned: boolean
  isClosed: boolean
  isHidden?: boolean
  viewCount: number
  replyCount: number
  lastActivityAt: string
}

const localePath = useLocalePath()
const route = useRoute()
const format = useLocaleFormat()
const { categoryLabel } = useLabels()
const { isAuthenticated, user } = useAuth()
const canPost = computed(() => isAuthenticated.value && user.value?.emailVerified !== false)

const initialCategory = typeof route.query.category === 'string' && (FORUM_CATEGORY_CODES as readonly string[]).includes(route.query.category) ? route.query.category : ''
const selectedCategory = ref(initialCategory)
const searchInput = ref('')
const searchQuery = ref('')
const sortBy = ref<'newest' | 'popular'>('newest')
const page = ref(1)

// La recherche part après une courte pause de frappe (une requête par mot, pas par lettre).
let searchTimer: ReturnType<typeof setTimeout> | undefined
watch(searchInput, (value) => {
  clearTimeout(searchTimer)
  searchTimer = setTimeout(() => { searchQuery.value = value.trim() }, 300)
})
watch([selectedCategory, searchQuery, sortBy], () => { page.value = 1 })

const query = computed(() => ({
  ...(selectedCategory.value ? { category: selectedCategory.value } : {}),
  ...(searchQuery.value ? { search: searchQuery.value } : {}),
  sort: sortBy.value,
  page: page.value,
}))
const { data, pending, error, refresh } = await useFetch<{ data: ThreadSummary[], meta: { total: number, totalPages: number } }>('/api/forum/threads', { query })
const threads = computed(() => data.value?.data ?? [])
const total = computed(() => data.value?.meta.total ?? 0)
const totalPages = computed(() => data.value?.meta.totalPages ?? 1)
const hasFilters = computed(() => Boolean(selectedCategory.value || searchQuery.value))

function setCategory(code: string) {
  selectedCategory.value = code
}

const showCreateModal = ref(false)
const isCreating = ref(false)
const createError = ref('')
const newThread = reactive({ title: '', category: 'general', content: '', tags: '' })

function openCreate() {
  if (selectedCategory.value) newThread.category = selectedCategory.value
  createError.value = ''
  showCreateModal.value = true
}

async function createThread() {
  createError.value = ''
  isCreating.value = true
  try {
    const tags = [...new Set(newThread.tags.split(',').map(tag => tag.trim()).filter(Boolean))].slice(0, 5)
    const res = await $fetch<{ data: { _id: string } }>('/api/forum/threads', {
      method: 'POST',
      body: { title: newThread.title, category: newThread.category, content: newThread.content, tags },
    })
    showCreateModal.value = false
    Object.assign(newThread, { title: '', content: '', tags: '' })
    if (res.data?._id) await navigateTo(localePath(`/forum/${res.data._id}`))
    else await refresh()
  }
  catch (err) {
    createError.value = apiErrorMessage(err, t('forum.create.failed'))
  }
  finally {
    isCreating.value = false
  }
}
</script>

<style scoped>
.thread-list { list-style: none; margin: 0; padding: 0; }
.thread-badges { display: flex; gap: var(--space-2); flex-wrap: wrap; margin-bottom: var(--space-2); }
.badge--closed { background: var(--neutral-200); color: var(--neutral-700); }
.badge--hidden { background: var(--red-50); color: var(--red-600); }
.results-count { font-size: var(--text-sm); color: var(--neutral-600); margin-bottom: var(--space-3); }
.pager { display: flex; justify-content: center; align-items: center; gap: var(--space-4); margin-top: var(--space-6); font-size: var(--text-sm); }
.form-hint { font-size: var(--text-sm); color: var(--neutral-600); margin-bottom: var(--space-4); }
.forum-page {
  min-height: 100vh;
  background: var(--neutral-50);
}

.forum-header {
  background: linear-gradient(135deg, var(--green-700), var(--green-600));
  color: white;
  padding: var(--space-10) 0;
  text-align: center;
}

.forum-header h1 {
  font-family: var(--font-serif);
  font-size: var(--text-4xl);
  margin-bottom: var(--space-4);
}

.forum-header p {
  font-size: var(--text-lg);
  opacity: 0.9;
  max-width: 600px;
  margin: 0 auto var(--space-6);
}

.auth-notice {
  background: rgba(255, 255, 255, 0.1);
  display: inline-block;
  padding: var(--space-2) var(--space-4);
  border-radius: var(--radius-md);
  font-size: var(--text-sm);
}
.auth-notice a { color: var(--gold-400); font-weight: bold; text-decoration: underline; }

.forum-container {
  display: flex;
  gap: var(--space-8);
  padding-top: var(--space-8);
  padding-bottom: var(--space-12);
}

.forum-sidebar {
  width: 250px;
  flex-shrink: 0;
}

.forum-sidebar h2 {
  font-size: var(--text-sm);
  text-transform: uppercase;
  color: var(--neutral-500);
  margin-bottom: var(--space-4);
  letter-spacing: 1px;
}

.category-list {
  list-style: none;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}

.category-btn {
  width: 100%;
  text-align: left;
  padding: var(--space-3) var(--space-4);
  border-radius: var(--radius-md);
  background: transparent;
  border: none;
  color: var(--neutral-700);
  font-weight: 500;
  cursor: pointer;
  transition: all var(--transition-fast);
}

.category-btn:hover {
  background: var(--neutral-100);
}

.category-btn.active {
  background: var(--green-50);
  color: var(--green-700);
  font-weight: 600;
}

.forum-main {
  flex: 1;
}

.forum-filters {
  display: flex;
  gap: var(--space-4);
  margin-bottom: var(--space-6);
}

.search-input { flex: 1; }
.sort-select { width: 200px; }

.thread-list {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
}

.thread-card {
  background: white;
  border-radius: var(--radius-lg);
  padding: var(--space-5);
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: var(--space-4);
  box-shadow: 0 2px 8px rgba(0,0,0,0.04);
  transition: transform var(--transition-fast), box-shadow var(--transition-fast);
  text-decoration: none;
  color: inherit;
  border: 1px solid var(--neutral-200);
}

.thread-card:hover {
  transform: translateY(-2px);
  box-shadow: 0 4px 12px rgba(0,0,0,0.08);
  border-color: var(--green-200);
}

.thread-main { flex: 1; }

.badge {
  display: inline-block;
  font-size: 11px;
  font-weight: 600;
  padding: 2px 8px;
  border-radius: 12px;
  margin-bottom: var(--space-2);
  margin-right: var(--space-2);
}
.badge--category { background: var(--neutral-100); color: var(--neutral-600); }
.badge--pinned { background: var(--gold-100); color: var(--gold-800); }

.thread-title {
  font-size: var(--text-lg);
  font-weight: 600;
  color: var(--neutral-900);
  margin-bottom: var(--space-1);
}

.thread-meta {
  font-size: var(--text-sm);
  color: var(--neutral-500);
  margin-bottom: var(--space-2);
}

.thread-tags { display: flex; gap: var(--space-2); }
.tag { font-size: 11px; color: var(--green-600); background: var(--green-50); padding: 2px 6px; border-radius: 4px; }

.thread-stats {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  text-align: right;
  min-width: 60px;
}
.stat { font-size: var(--text-sm); color: var(--neutral-500); }

/* Modal */
.form { display: flex; flex-direction: column; gap: var(--space-4); }
.form-group { display: flex; flex-direction: column; gap: var(--space-1); }
.form-group label { font-size: var(--text-sm); font-weight: 500; color: var(--neutral-700); }
.form-input, .form-select, .form-textarea { padding: var(--space-3); border: 1px solid var(--color-border-input); border-radius: var(--radius-md); background: var(--neutral-0); font-family: inherit; }
.form-input:focus, .form-select:focus, .form-textarea:focus { outline: var(--focus-ring);
  outline-offset: 1px; border-color: var(--green-500); }
.form-textarea { resize: vertical; }
.auth-alert { padding: var(--space-3); border-radius: var(--radius-md); font-size: var(--text-sm); background: var(--red-50); color: var(--red-600); border: 1px solid rgba(220,38,38,0.2); }

.empty-state,
.error-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--space-4);
  padding: var(--space-12) var(--space-6);
  border: 2px dashed var(--neutral-200);
  border-radius: var(--radius-xl);
  text-align: center;
  color: var(--neutral-600);
}

@media (max-width: 768px) {
  .forum-container { flex-direction: column; }
  .forum-sidebar { width: 100%; }
  /* Catégories en rangée défilante : la liste des discussions reste visible sans faire défiler la page. */
  .category-list { flex-direction: row; flex-wrap: nowrap; overflow-x: auto; padding-bottom: var(--space-2); scrollbar-width: thin; }
  .category-btn { width: auto; white-space: nowrap; }
  .forum-filters { flex-direction: column; }
  .sort-select { width: 100%; }
}
</style>
