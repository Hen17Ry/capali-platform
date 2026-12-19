<template>
  <div class="resources-page">
    <section class="resources-hero">
      <div class="resources-hero__inner">
        <h1 class="resources-hero__title">{{ $t('content.resources.title') }}</h1>
        <p class="resources-hero__desc">{{ $t('content.resources.intro') }}</p>
        <div class="search-bar" role="search">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="11" cy="11" r="8" /><path d="m21 21-4.3-4.3" /></svg>
          <input v-model="searchInput" type="search" :aria-label="$t('content.resources.search')" class="search-bar__input" :placeholder="$t('content.resources.search')" maxlength="100">
          <button v-if="searchInput" type="button" class="search-bar__clear" :aria-label="$t('content.resources.clear_search')" @click="searchInput = ''">✕</button>
        </div>
      </div>
    </section>

    <div class="resources-layout">
      <aside id="resource-filters" class="filters-sidebar" :class="{ 'is-open': showMobileFilters }" :aria-label="$t('content.resources.filters')">
        <div v-for="group in filterGroups" :key="group.key" class="filter-section">
          <h2 class="filter-title">{{ group.title }}</h2>
          <button
            v-for="value in group.values"
            :key="value"
            type="button"
            class="filter-chip"
            :class="{ active: filters[group.key] === value }"
            :aria-pressed="filters[group.key] === value"
            @click="toggleFilter(group.key, value)"
          >
            <span v-if="group.key === 'theme'" aria-hidden="true">{{ RESOURCE_THEME_EMOJIS[value] }} </span>{{ group.label(value) }}
          </button>
        </div>
        <button v-if="hasActiveFilters" type="button" class="filter-clear" @click="clearFilters">{{ $t('content.resources.clear_filters') }}</button>
      </aside>

      <div class="resources-content">
        <button type="button" class="mobile-filter-btn" :aria-expanded="showMobileFilters" aria-controls="resource-filters" @click="showMobileFilters = !showMobileFilters">
          {{ $t('content.resources.filters') }}
        </button>

        <div v-if="hasActiveFilters || search" class="active-filters" aria-live="polite">
          <span class="active-filters__count">{{ $t('content.resources.results', { n: meta?.total ?? 0 }, meta?.total ?? 0) }}</span>
          <span v-if="search" class="active-filter-tag">
            {{ $t('content.resources.search_tag', { q: search }) }}
            <button type="button" :aria-label="$t('content.resources.clear_search')" @click="searchInput = ''">✕</button>
          </span>
          <span v-for="tag in activeFilterTags" :key="tag.key" class="active-filter-tag">
            {{ tag.label }}
            <button type="button" :aria-label="$t('content.resources.remove_filter', { label: tag.label })" @click="filters[tag.key] = ''">✕</button>
          </span>
        </div>

        <UiSkeletonList v-if="status === 'pending' && !resourcesList.length" :count="3" :label="$t('content.resources.loading')" />
        <ul v-else-if="resourcesList.length" class="resources-grid">
          <li v-for="r in resourcesList" :key="r.id">
            <NuxtLinkLocale :to="`/resources/${r.id}`" class="resource-card">
              <div class="resource-card__cover" :class="{ 'resource-card__cover--empty': !r.coverImage }" :style="r.coverImage ? { backgroundImage: `url(${r.coverImage})` } : {}">
                <span v-if="!r.coverImage" class="resource-card__cover-placeholder" aria-hidden="true">{{ RESOURCE_THEME_EMOJIS[r.theme] || '📄' }}</span>
                <span class="resource-card__type-badge">{{ resourceTypeLabel(r.type) }}</span>
              </div>
              <div class="resource-card__body">
                <div class="resource-card__meta">
                  <span class="resource-card__theme">{{ themeLabel(r.theme) }}</span>
                  <span class="resource-card__level">{{ resourceLevelLabel(r.targetLevel) }}</span>
                </div>
                <h2 class="resource-card__title">{{ r.title }}</h2>
                <p v-if="r.excerpt" class="resource-card__excerpt">{{ r.excerpt }}</p>
                <div class="resource-card__footer">
                  <time v-if="r.publishedAt" class="resource-card__date" :datetime="r.publishedAt">{{ format.shortDate(r.publishedAt) }}</time>
                  <span v-if="r.sourcePlatform" class="resource-card__source">{{ $t('content.resources.via', { source: r.sourcePlatform }) }}</span>
                </div>
              </div>
            </NuxtLinkLocale>
          </li>
        </ul>
        <div v-else class="resources-empty">
          <h2>{{ $t('content.resources.empty_title') }}</h2>
          <p>{{ hasActiveFilters || search ? $t('content.resources.empty_filtered') : $t('content.resources.empty') }}</p>
        </div>

        <nav v-if="meta && meta.totalPages > 1" class="pagination" :aria-label="$t('common.pagination.label')">
          <button type="button" class="pagination__btn" :disabled="meta.page <= 1" @click="goToPage(meta.page - 1)">{{ $t('common.actions.previous') }}</button>
          <span class="pagination__info">{{ $t('common.pagination.page_of', { page: meta.page, total: meta.totalPages }) }}</span>
          <button type="button" class="pagination__btn" :disabled="meta.page >= meta.totalPages" @click="goToPage(meta.page + 1)">{{ $t('common.actions.next') }}</button>
        </nav>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
interface ResourceSummary {
  id: string
  title: string
  excerpt: string | null
  coverImage: string | null
  type: string
  theme: string
  targetLevel: string
  publishedAt: string | null
  sourcePlatform: string | null
}
type FilterKey = 'theme' | 'type' | 'level' | 'country'

const { t } = useI18n()
const format = useLocaleFormat()
const route = useRoute()
const { themeLabel, resourceTypeLabel, resourceLevelLabel, resourceCountryLabel } = useLabels()
useSeoMeta({
  title: () => t('content.resources.title'),
  description: () => t('content.resources.seo_description'),
})

const filterGroups = computed(() => [
  { key: 'theme' as const, title: t('content.resources.filter_theme'), values: RESOURCE_THEMES, label: themeLabel },
  { key: 'type' as const, title: t('content.resources.filter_type'), values: RESOURCE_TYPES, label: resourceTypeLabel },
  { key: 'level' as const, title: t('content.resources.filter_level'), values: RESOURCE_LEVELS, label: resourceLevelLabel },
  { key: 'country' as const, title: t('content.resources.filter_country'), values: RESOURCE_COUNTRIES, label: resourceCountryLabel },
])

// Filtres initiaux depuis l'adresse (?theme=logement, ?level=first_month : liens depuis l'accueil ou l'espace membre).
const initialTheme = typeof route.query.theme === 'string' && (RESOURCE_THEMES as readonly string[]).includes(route.query.theme) ? route.query.theme : ''
const initialLevel = typeof route.query.level === 'string' && (RESOURCE_LEVELS as readonly string[]).includes(route.query.level) ? route.query.level : ''
const filters = reactive<Record<FilterKey, string>>({ theme: initialTheme, type: '', level: initialLevel, country: '' })
const searchInput = ref('')
const search = ref('')
const currentPage = ref(1)
const showMobileFilters = ref(false)

let searchTimeout: ReturnType<typeof setTimeout> | undefined
watch(searchInput, (value) => {
  clearTimeout(searchTimeout)
  searchTimeout = setTimeout(() => {
    search.value = value.trim()
    currentPage.value = 1
  }, value ? 400 : 0)
})
onBeforeUnmount(() => clearTimeout(searchTimeout))

const queryParams = computed(() => {
  const params: Record<string, string | number> = { page: currentPage.value }
  if (search.value) params.q = search.value
  for (const key of ['theme', 'type', 'level', 'country'] as const) if (filters[key]) params[key] = filters[key]
  return params
})

const { data: response, status } = await useFetch<{ data: ResourceSummary[], meta: { page: number, total: number, totalPages: number } }>('/api/resources', { query: queryParams })
const resourcesList = computed(() => response.value?.data ?? [])
const meta = computed(() => response.value?.meta)
const hasActiveFilters = computed(() => Object.values(filters).some(Boolean))
const activeFilterTags = computed(() => filterGroups.value
  .filter(group => filters[group.key])
  .map(group => ({ key: group.key, label: group.label(filters[group.key]) })))

function toggleFilter(key: FilterKey, value: string) {
  filters[key] = filters[key] === value ? '' : value
}
watch(filters, () => {
  currentPage.value = 1
})

function clearFilters() {
  filters.theme = ''
  filters.type = ''
  filters.level = ''
  filters.country = ''
}

function goToPage(page: number) {
  currentPage.value = page
  window.scrollTo({ top: 0, behavior: 'smooth' })
}
</script>

<style scoped>
.resources-grid { list-style: none; margin: 0; padding: 0; }
.resources-grid > li { display: flex; }
.resources-grid .resource-card { flex: 1; display: block; }
/* Hero */
.resources-hero { background: linear-gradient(135deg, #1b4332 0%, #2d6a4f 100%); padding: 60px 24px 48px; text-align: center; }
.resources-hero__inner { max-width: 680px; margin: 0 auto; }
.resources-hero__title { font-family: var(--font-serif); font-size: var(--text-3xl); font-weight: 700; color: white; margin-bottom: var(--space-3); }
.resources-hero__desc { color: rgba(255,255,255,0.7); font-size: var(--text-base); margin-bottom: var(--space-6); }

.search-bar { display: flex; align-items: center; gap: var(--space-3); background: white; border-radius: var(--radius-full); padding: 12px 20px; box-shadow: 0 4px 20px rgba(0,0,0,0.15); max-width: 520px; margin: 0 auto; }
.search-bar svg { color: var(--neutral-500); flex-shrink: 0; }
.search-bar__input { flex: 1; border: none; outline: none; font-size: var(--text-sm); color: var(--neutral-800); background: transparent; }
.search-bar__clear { color: var(--neutral-500); font-size: 16px; cursor: pointer; border: none; background: none; }

/* Layout */
.resources-layout { display: grid; grid-template-columns: 260px 1fr; gap: var(--space-6); max-width: 1280px; margin: 0 auto; padding: var(--space-6) var(--space-5); }

/* Filters sidebar */
.filters-sidebar { position: sticky; top: 80px; }
.filter-section { margin-bottom: var(--space-5); }
.filter-title { font-size: var(--text-xs); font-weight: 600; text-transform: uppercase; letter-spacing: 0.05em; color: var(--neutral-500); margin-bottom: var(--space-3); }
.filter-chip { display: block; width: 100%; text-align: left; padding: 8px 12px; font-size: var(--text-sm); color: var(--neutral-600); border: none; background: transparent; border-radius: var(--radius-md); cursor: pointer; transition: all 0.15s; }
.filter-chip:hover { background: var(--neutral-100); color: var(--neutral-900); }
.filter-chip.active { background: var(--green-50); color: var(--green-700); font-weight: 600; }
.filter-clear { font-size: var(--text-xs); color: var(--red-500); cursor: pointer; border: none; background: none; padding: 0; }
.filter-clear:hover { text-decoration: underline; }

/* Active filters */
.active-filters { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-2); margin-bottom: var(--space-4); }
.active-filters__count { font-size: var(--text-sm); font-weight: 600; color: var(--neutral-500); margin-right: var(--space-2); }
.active-filter-tag { display: inline-flex; align-items: center; gap: 6px; padding: 4px 10px; font-size: 12px; font-weight: 500; background: var(--green-50); color: var(--green-700); border-radius: var(--radius-full); }
.active-filter-tag button { color: var(--green-500); cursor: pointer; font-size: 14px; border: none; background: none; line-height: 1; }

/* Mobile filter */
.mobile-filter-btn { display: none; align-items: center; gap: var(--space-2); padding: 8px 16px; font-size: var(--text-sm); font-weight: 500; border: 1px solid var(--neutral-200); border-radius: var(--radius-md); background: var(--neutral-0); color: var(--neutral-600); cursor: pointer; margin-bottom: var(--space-4); }

/* Grid */
.resources-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(300px, 1fr)); gap: var(--space-5); }

/* Card */
.resource-card { background: var(--neutral-0); border-radius: var(--radius-xl); overflow: hidden; border: 1px solid var(--neutral-100); transition: all 0.25s ease; text-decoration: none; color: inherit; }
.resource-card:hover { transform: translateY(-4px); box-shadow: 0 12px 32px rgba(0,0,0,0.08); border-color: var(--green-200); }

.resource-card__cover { height: 180px; background: linear-gradient(135deg, #e2e8f0 0%, #f1f5f9 100%); background-size: cover; background-position: center; position: relative; display: flex; align-items: center; justify-content: center; }
.resource-card__cover-placeholder { font-size: 48px; opacity: 0.4; }
.resource-card__type-badge { position: absolute; top: 12px; right: 12px; font-size: 11px; font-weight: 600; padding: 4px 10px; border-radius: var(--radius-full); background: rgba(255,255,255,0.9); backdrop-filter: blur(4px); color: var(--neutral-700); }

.resource-card__body { padding: var(--space-5); }
.resource-card__meta { display: flex; gap: var(--space-2); margin-bottom: var(--space-3); }
.resource-card__theme { font-size: 11px; font-weight: 600; padding: 3px 8px; border-radius: var(--radius-full); background: var(--green-50); color: var(--green-700); }
.resource-card__level { font-size: 11px; font-weight: 500; padding: 3px 8px; border-radius: var(--radius-full); background: #fef3c7; color: #92400e; }
.resource-card__title { font-family: var(--font-serif); font-size: var(--text-lg); font-weight: 700; color: var(--neutral-900); margin-bottom: var(--space-2); line-height: 1.3; display: -webkit-box; line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
.resource-card__excerpt { font-size: var(--text-sm); color: var(--neutral-500); line-height: 1.5; display: -webkit-box; line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden; margin-bottom: var(--space-3); }
.resource-card__footer { display: flex; justify-content: space-between; align-items: center; }
.resource-card__date { font-size: var(--text-xs); color: var(--neutral-500); }
.resource-card__source { font-size: var(--text-xs); color: var(--neutral-500); font-style: italic; }

/* Empty */
.resources-empty { text-align: center; padding: var(--space-16) var(--space-6); color: var(--neutral-500); }
.resources-empty svg { margin: 0 auto var(--space-4); }
.resources-empty h2 { font-size: var(--text-lg); font-weight: 600; color: var(--neutral-600); margin-bottom: var(--space-2); }
.resources-empty p { font-size: var(--text-sm); }

/* Pagination */
.pagination { display: flex; align-items: center; justify-content: center; gap: var(--space-4); margin-top: var(--space-8); }
.pagination__btn { padding: 8px 16px; font-size: var(--text-sm); font-weight: 500; border: 1px solid var(--neutral-200); border-radius: var(--radius-md); background: var(--neutral-0); color: var(--neutral-700); cursor: pointer; transition: all 0.2s; }
.pagination__btn:hover:not(:disabled) { border-color: var(--green-400); color: var(--green-600); }
.pagination__btn:disabled { opacity: 0.4; cursor: not-allowed; }
.pagination__info { font-size: var(--text-sm); color: var(--neutral-500); }

@media (max-width: 768px) {
  .resources-layout { grid-template-columns: 1fr; }
  .filters-sidebar { display: none; position: static; }
  .filters-sidebar.is-open { display: block; }
  .mobile-filter-btn { display: flex; }
  .resources-grid { grid-template-columns: 1fr; }
  .resources-hero { padding: 40px 16px 32px; }
  .resources-hero__title { font-size: var(--text-2xl); }
  /* Sans image de couverture, un simple bandeau : plus de résultats visibles par écran. */
  .resource-card__cover--empty { height: 72px; }
  .resource-card__cover--empty .resource-card__cover-placeholder { font-size: 32px; }
}
</style>
