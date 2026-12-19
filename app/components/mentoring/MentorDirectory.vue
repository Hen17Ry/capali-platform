<template>
  <div class="mentors-page" :class="{ 'mentors-page--embedded': !hero }">
    <section v-if="hero" class="mentors-hero">
      <div class="mentors-hero__inner">
        <h1 class="mentors-hero__title">{{ $t('mentoring.directory.title') }}</h1>
        <p class="mentors-hero__desc">{{ $t('mentoring.directory.intro') }}</p>
        <p class="mentors-hero__facts">
          <span>{{ $t('mentoring.directory.facts.free') }}</span>
          <span aria-hidden="true">·</span>
          <span>{{ $t('mentoring.directory.facts.validated') }}</span>
          <span aria-hidden="true">·</span>
          <span>{{ $t('mentoring.directory.facts.answer') }}</span>
        </p>
      </div>
    </section>

    <div class="mentors-container" :class="{ container: hero }">
      <p v-if="preview" class="preview-notice" role="note">
        {{ $t('mentoring.directory.preview') }}
        <NuxtLinkLocale :to="`/auth/login?redirect=${encodeURIComponent(route.fullPath)}`">{{ $t('mentoring.directory.preview_login') }}</NuxtLinkLocale>
      </p>

      <!-- Recherche et filtres combinables (cahier des charges §4.2 : ville, domaine, présentiel / distanciel) -->
      <form class="mentors-toolbar" role="search" :aria-label="$t('mentoring.directory.filters_label')" @submit.prevent>
        <div class="search-box">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="11" cy="11" r="8" /><line x1="21" y1="21" x2="16.65" y2="16.65" /></svg>
          <input v-model="searchQuery" type="search" :aria-label="$t('mentoring.directory.search')" :placeholder="$t('mentoring.directory.search_placeholder')" class="search-input">
        </div>
        <!-- Sur mobile, les filtres se replient derrière un bouton (ouvert d'office si un filtre est actif). -->
        <button
          type="button" class="btn btn--secondary btn--sm filters-toggle"
          :aria-expanded="filtersShown ? 'true' : 'false'" aria-controls="mentor-filters"
          @click="filtersOpen = !filtersOpen"
        >
          {{ $t('mentoring.directory.filters_toggle', { n: activeFilterCount }, activeFilterCount) }}
        </button>
        <div id="mentor-filters" class="filters" :class="{ 'filters--open': filtersShown }">
          <label class="filter">
            <span class="filter__label">{{ $t('mentoring.directory.topic') }}</span>
            <select v-model="topicFilter" class="form-select filter__select">
              <option value="">{{ $t('mentoring.directory.all_topics') }}</option>
              <option v-for="topic in MENTOR_TOPICS" :key="topic.value" :value="topic.value">{{ topicLabel(topic.value) }}</option>
            </select>
          </label>
          <label v-if="domains.length" class="filter">
            <span class="filter__label">{{ $t('mentoring.directory.domain') }}</span>
            <select v-model="domainFilter" class="form-select filter__select">
              <option value="">{{ $t('mentoring.directory.all_domains') }}</option>
              <option v-for="domain in domains" :key="domain" :value="domain">{{ domain }}</option>
            </select>
          </label>
          <label class="filter">
            <span class="filter__label">{{ $t('mentoring.directory.city') }}</span>
            <select v-model="cityFilter" class="form-select filter__select">
              <option value="">{{ $t('mentoring.directory.all_cities') }}</option>
              <option v-for="city in cities" :key="city" :value="city">{{ city }}</option>
            </select>
          </label>
          <label class="filter">
            <span class="filter__label">{{ $t('mentoring.directory.format') }}</span>
            <select v-model="modeFilter" class="form-select filter__select">
              <option value="">{{ $t('mentoring.directory.any_format') }}</option>
              <option value="remote">{{ $t('mentoring.directory.remote') }}</option>
              <option value="inperson">{{ $t('mentoring.directory.inperson') }}</option>
            </select>
          </label>
        </div>
      </form>

      <UiSkeletonList v-if="pending" variant="cards" :count="6" :label="$t('mentoring.directory.loading')" />

      <template v-else>
        <div class="results-bar">
          <p class="results-count" aria-live="polite">
            {{ $t('mentoring.directory.count', { n: filteredMentors.length }, filteredMentors.length) }}
            <template v-if="hasFilters"> {{ $t('mentoring.directory.count_of', { total: mentorsList.length }) }}</template>
          </p>
          <button v-if="hasFilters" type="button" class="link-button" @click="resetFilters">{{ $t('mentoring.directory.clear') }}</button>
        </div>

        <ul v-if="filteredMentors.length" class="mentors-grid">
          <li v-for="mentor in filteredMentors" :key="mentor.id">
            <NuxtLinkLocale :to="`${basePath}/${mentor.id}`" class="mentor-card">
              <div class="mentor-card__header">
                <UiUserAvatar :src="mentor.avatarUrl" :name="mentor.name" :size="64" decorative />
                <div class="mentor-info">
                  <h2 class="mentor-name">{{ mentor.name }}</h2>
                  <p class="mentor-profession">{{ mentor.currentProfession || $t('mentoring.directory.profession_default') }}</p>
                </div>
              </div>

              <p class="availability availability--open">
                <span class="availability__dot" aria-hidden="true" />
                {{ $t('mentoring.directory.available') }}
              </p>

              <div class="mentor-card__body">
                <p class="mentor-detail">
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z" /><circle cx="12" cy="10" r="3" /></svg>
                  <span><span class="sr-only">{{ $t('mentoring.directory.city_label') }} </span>{{ mentor.cityCurrentFr || $t('mentoring.directory.city_unknown') }} · {{ modesLabel(mentor) }}</span>
                </p>
                <p v-if="mentor.languages?.length" class="mentor-detail">
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M5 8l6 6" /><path d="M4 14l6-6 2-3" /><path d="M2 5h12" /><path d="M7 2h1" /><path d="M22 22l-5-10-5 10" /><path d="M14 18h6" /></svg>
                  <span><span class="sr-only">{{ $t('mentoring.directory.languages_label') }} </span>{{ mentor.languages.join(', ') }}</span>
                </p>
                <ul v-if="mentor.helpTopics?.length" class="mentor-topics" :aria-label="$t('mentoring.directory.topics_label')">
                  <li v-for="topic in mentor.helpTopics.slice(0, 3)" :key="topic" class="topic-tag">{{ topicLabel(topic) }}</li>
                  <li v-if="mentor.helpTopics.length > 3" class="topic-tag topic-tag--more">+{{ mentor.helpTopics.length - 3 }}</li>
                </ul>
              </div>

              <div class="mentor-card__footer">
                <span class="btn-view">
                  {{ $t('mentoring.directory.view') }}<span class="sr-only"> {{ $t('mentoring.directory.view_of', { name: mentor.name }) }}</span>
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><line x1="5" y1="12" x2="19" y2="12" /><polyline points="12 5 19 12 12 19" /></svg>
                </span>
              </div>
            </NuxtLinkLocale>
          </li>
        </ul>

        <div v-else class="mentors-empty">
          <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><circle cx="11" cy="11" r="8" /><line x1="21" y1="21" x2="16.65" y2="16.65" /></svg>
          <template v-if="mentorsList.length">
            <h2>{{ $t('mentoring.directory.none_match') }}</h2>
            <p>{{ $t('mentoring.directory.none_match_hint') }}</p>
            <button type="button" class="btn btn--outline mt-4" @click="resetFilters">{{ $t('mentoring.directory.clear') }}</button>
          </template>
          <template v-else>
            <h2>{{ $t('mentoring.directory.none_yet') }}</h2>
            <p>{{ $t('mentoring.directory.none_yet_hint') }}</p>
            <NuxtLinkLocale to="/forum" class="btn btn--outline mt-4">{{ $t('mentoring.directory.to_forum') }}</NuxtLinkLocale>
          </template>
        </div>
      </template>

      <aside v-if="hero" class="become-mentor" aria-labelledby="become-mentor-title">
        <div>
          <h2 id="become-mentor-title" class="become-mentor__title">{{ $t('mentoring.directory.become_title') }}</h2>
          <p class="become-mentor__text">{{ $t('mentoring.directory.become_text') }}</p>
        </div>
        <NuxtLinkLocale :to="isAuthenticated ? '/dashboard/profile' : '/auth/register'" class="btn btn--primary">{{ $t('mentoring.directory.become_cta') }}</NuxtLinkLocale>
      </aside>
    </div>
  </div>
</template>

<script setup lang="ts">
/**
 * Annuaire des mentors disponibles (validés, non en pause, avec de la place) et filtres combinables du cahier des
 * charges §4.2 (sujet, domaine, ville, présentiel / distanciel, recherche libre). Utilisé par la page publique
 * (/mentors, aperçu pour les visiteurs) et par l'espace membre (/dashboard/mentors).
 */
withDefaults(defineProps<{ basePath?: string, hero?: boolean }>(), { basePath: '/mentors', hero: false })

interface MentorCard {
  id: string
  name: string
  avatarUrl: string | null
  cityCurrentFr: string | null
  domain: string | null
  currentProfession: string | null
  helpTopics: string[] | null
  languages: string[] | null
  acceptsRemote: boolean
  acceptsInperson: boolean
}

const { t, locale } = useI18n()
const { topicLabel } = useLabels()
const route = useRoute()
const { isAuthenticated } = useAuth()
const { data: response, pending } = await useFetch<{ data: MentorCard[], meta: { preview: boolean } }>('/api/mentors', { key: 'mentors-directory' })
const mentorsList = computed(() => response.value?.data || [])
const preview = computed(() => response.value?.meta.preview === true && !isAuthenticated.value)

const searchQuery = ref('')
const topicFilter = ref(typeof route.query.topic === 'string' ? route.query.topic : '')
const domainFilter = ref('')
const cityFilter = ref('')
const modeFilter = ref<'' | 'remote' | 'inperson'>('')

const sortedUnique = (values: Array<string | null | undefined>) =>
  [...new Set(values.map(value => value?.trim()).filter((value): value is string => Boolean(value)))].sort((a, b) => a.localeCompare(b, locale.value))
const cities = computed(() => sortedUnique(mentorsList.value.map(mentor => mentor.cityCurrentFr)))
const domains = computed(() => sortedUnique(mentorsList.value.map(mentor => mentor.domain)))
const hasFilters = computed(() => Boolean(searchQuery.value.trim() || topicFilter.value || domainFilter.value || cityFilter.value || modeFilter.value))
const activeFilterCount = computed(() => [topicFilter.value, domainFilter.value, cityFilter.value, modeFilter.value].filter(Boolean).length)
const filtersOpen = ref(false)
const filtersShown = computed(() => filtersOpen.value || activeFilterCount.value > 0)

function modesLabel(mentor: { acceptsRemote?: boolean | null, acceptsInperson?: boolean | null }) {
  if (mentor.acceptsRemote && mentor.acceptsInperson) return t('mentoring.directory.both')
  return mentor.acceptsInperson ? t('mentoring.directory.inperson') : t('mentoring.directory.remote')
}

function resetFilters() {
  searchQuery.value = ''
  topicFilter.value = ''
  domainFilter.value = ''
  cityFilter.value = ''
  modeFilter.value = ''
}

const normalize = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036F]/g, '').toLowerCase()

const filteredMentors = computed(() => {
  const query = normalize(searchQuery.value.trim())
  return mentorsList.value.filter((mentor) => {
    const topics = mentor.helpTopics || []
    if (topicFilter.value && !topics.includes(topicFilter.value)) return false
    if (domainFilter.value && mentor.domain?.trim() !== domainFilter.value) return false
    if (cityFilter.value && mentor.cityCurrentFr?.trim() !== cityFilter.value) return false
    if (modeFilter.value === 'remote' && !mentor.acceptsRemote) return false
    if (modeFilter.value === 'inperson' && !mentor.acceptsInperson) return false
    if (!query) return true
    return [mentor.name, mentor.currentProfession, mentor.cityCurrentFr, mentor.domain, ...topics.map(topicLabel)]
      .some(value => value && normalize(value).includes(query))
  })
})

</script>

<style scoped>
.mentors-page--embedded .mentors-container { padding-top: 0; }
.preview-notice { margin: var(--space-6) 0 0; padding: var(--space-3) var(--space-4); border-radius: var(--radius-md); background: var(--gold-50); color: var(--gold-800); font-size: var(--text-sm); line-height: 1.5; }
.preview-notice a { color: var(--green-700); font-weight: 600; text-decoration: underline; margin-left: var(--space-1); }
.mentors-hero {
  background: linear-gradient(135deg, #133a28 0%, #1a523a 100%);
  padding: 80px 24px 64px;
  text-align: center;
  position: relative;
  overflow: hidden;
}
.mentors-hero::before {
  content: '';
  position: absolute;
  top: 0; left: 0; right: 0; bottom: 0;
  background-image: radial-gradient(circle at 20% 150%, rgba(212, 168, 67, 0.15) 0%, transparent 50%),
                    radial-gradient(circle at 80% -20%, rgba(255, 255, 255, 0.05) 0%, transparent 40%);
  pointer-events: none;
}
.mentors-hero__inner { max-width: 760px; margin: 0 auto; position: relative; z-index: 1; }
.mentors-hero__title { font-family: var(--font-serif); font-size: clamp(36px, 5vw, 48px); font-weight: 800; color: white; margin-bottom: var(--space-4); letter-spacing: -0.02em; }
.mentors-hero__title strong { color: #d4a843; font-weight: 800; }
.mentors-hero__desc { color: rgba(255,255,255,0.85); font-size: var(--text-lg); line-height: 1.6; font-weight: 400; }

.mentors-container { padding-top: 48px; padding-bottom: 96px; }

.mentors-toolbar { margin: 0 auto 32px; max-width: 900px; display: flex; flex-direction: column; align-items: center; gap: var(--space-4); }
.mentors-hero__facts { display: flex; flex-wrap: wrap; justify-content: center; gap: var(--space-2) var(--space-3); margin-top: var(--space-5); font-size: var(--text-sm); font-weight: 600; color: var(--gold-300); }

.filters { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: var(--space-3); width: 100%; }
.filter { display: flex; flex-direction: column; gap: var(--space-1); }
.filter__label { font-size: var(--text-xs); font-weight: 600; color: var(--neutral-600); text-transform: uppercase; letter-spacing: 0.04em; }
.filter__select {
  min-height: 44px;
  width: 100%;
  padding: 0 var(--space-4);
  border: 1px solid var(--color-border-input);
  border-radius: var(--radius-lg);
  background-color: white;
  font: inherit;
  font-size: 1rem; /* 16 px : pas de zoom automatique sur iOS */
  color: var(--neutral-800);
  cursor: pointer;
}
.filter__select:hover { border-color: var(--green-300); }

.results-bar { display: flex; align-items: center; justify-content: space-between; gap: var(--space-4); margin-bottom: var(--space-5); }
.results-count { font-size: var(--text-sm); font-weight: 600; color: var(--neutral-700); }
.link-button { background: none; border: none; padding: var(--space-2); font: inherit; font-size: var(--text-sm); font-weight: 600; color: var(--green-700); text-decoration: underline; cursor: pointer; }

.availability { display: inline-flex; align-items: center; gap: var(--space-2); align-self: flex-start; margin-bottom: var(--space-4); padding: 4px 10px; border-radius: var(--radius-full); font-size: var(--text-xs); font-weight: 600; }
.availability__dot { width: 8px; height: 8px; border-radius: 50%; background: currentColor; }
.availability--open { background: var(--green-50); color: var(--green-700); }
.availability--full { background: var(--neutral-100); color: var(--neutral-700); }

.become-mentor { display: flex; align-items: center; justify-content: space-between; gap: var(--space-6); margin-top: 64px; padding: var(--space-8); border-radius: 24px; background: var(--green-50); border: 1px solid var(--green-100); }
.become-mentor__title { font-family: var(--font-serif); font-size: var(--text-2xl); color: var(--neutral-900); margin-bottom: var(--space-2); }
.become-mentor__text { color: var(--neutral-700); max-width: 560px; }
.become-mentor .btn { flex-shrink: 0; }

.filters-toggle { display: none; }

@media (max-width: 720px) {
  .filters { grid-template-columns: 1fr; display: none; }
  .filters--open { display: grid; }
  .filters-toggle { display: inline-flex; align-self: flex-start; }
  .become-mentor { flex-direction: column; align-items: flex-start; padding: var(--space-6); }
}
.search-box { 
  display: flex; 
  align-items: center; 
  background: white; 
  border-radius: 100px; 
  padding: 8px 24px; 
  width: 100%; 
  max-width: 600px; 
  box-shadow: 0 4px 20px rgba(0,0,0,0.06); 
  border: 1px solid var(--color-border-input);
  transition: all 0.3s;
}
.search-box:focus-within {
  box-shadow: 0 8px 32px rgba(27, 107, 58, 0.12);
  border-color: var(--green-300);
}
.search-box svg { color: var(--neutral-500); margin-right: 12px; }
.search-input { border: none; background: transparent; width: 100%; padding: 12px 0; font-size: 16px; color: var(--neutral-800); outline: none; }
.search-input::placeholder { color: var(--neutral-500); }

.mentors-loading { text-align: center; color: var(--neutral-500); padding: 60px; font-size: 18px; display: flex; align-items: center; justify-content: center; gap: 12px; }
.spinner { width: 24px; height: 24px; border: 3px solid var(--neutral-200); border-top-color: var(--green-600); border-radius: 50%; animation: spin 0.8s linear infinite; }
@keyframes spin { to { transform: rotate(360deg); } }

.mentors-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 320px), 1fr)); gap: 32px; list-style: none; padding: 0; margin: 0; }
.mentors-grid > li { display: flex; }
.mentors-grid .mentor-card { flex: 1; }

.mentor-card {
  background: white;
  border-radius: 24px;
  padding: 24px;
  border: 1px solid rgba(0,0,0,0.04);
  box-shadow: 0 10px 40px rgba(0,0,0,0.03);
  display: flex;
  flex-direction: column;
  transition: all 0.3s cubic-bezier(0.16, 1, 0.3, 1);
  cursor: pointer;
}
.mentor-card:hover {
  transform: translateY(-6px);
  box-shadow: 0 20px 40px rgba(0,0,0,0.08);
  border-color: var(--green-200);
}

.mentor-card__header { display: flex; align-items: center; gap: 16px; margin-bottom: 20px; }
.mentor-avatar {
  width: 64px;
  height: 64px;
  border-radius: 50%;
  background: var(--green-50);
  color: var(--green-700);
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 24px;
  font-weight: 700;
  overflow: hidden;
  border: 2px solid white;
  box-shadow: 0 4px 12px rgba(0,0,0,0.08);
  flex-shrink: 0;
}
.mentor-avatar img { width: 100%; height: 100%; object-fit: cover; }
.mentor-info { flex: 1; overflow: hidden; }
.mentor-name { font-family: var(--font-serif); font-size: 20px; font-weight: 700; color: var(--neutral-900); margin-bottom: 4px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.mentor-profession { font-size: 14px; color: var(--green-700); font-weight: 500; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }

.mentor-card__body { flex: 1; display: flex; flex-direction: column; gap: 12px; }
.mentor-detail { display: flex; align-items: center; gap: 8px; font-size: 14px; color: var(--neutral-600); }
.mentor-detail svg { color: var(--neutral-500); flex-shrink: 0; }

.mentor-topics { list-style: none; padding-left: 0; margin-bottom: 0; display: flex; flex-wrap: wrap; gap: 8px; margin-top: 16px; padding-top: 16px; border-top: 1px solid var(--neutral-100); }
.topic-tag { background: #f1f5f9; color: #475569; font-size: 12px; font-weight: 600; padding: 4px 12px; border-radius: 20px; }
.topic-tag--more { background: var(--green-50); color: var(--green-700); }

.mentor-card__footer { margin-top: 24px; display: flex; justify-content: flex-end; }
.btn-view { display: flex; align-items: center; gap: 6px; font-size: 14px; font-weight: 600; color: var(--green-600); transition: color 0.2s; }
.mentor-card:hover .btn-view { color: var(--green-800); }

.mentors-empty { text-align: center; padding: 80px 24px; background: var(--neutral-0); border-radius: 24px; border: 2px dashed var(--neutral-200); color: var(--neutral-600); }
.mentors-empty svg { margin: 0 auto 16px; color: var(--neutral-300); }
.mentors-empty h2 { font-family: var(--font-serif); font-size: 24px; color: var(--neutral-900); margin-bottom: 8px; }
.mt-4 { margin-top: 1rem; }
</style>
