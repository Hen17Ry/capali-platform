<template>
  <div>
    <div class="welcome-card">
      <h1 class="welcome-title">{{ $t('account.home.hello', { name: firstName }) }}</h1>
      <p class="welcome-subtitle">{{ $t('account.home.welcome') }}</p>
    </div>

    <p v-if="justVerified" class="banner banner--success" role="status">{{ $t('account.home.verified') }}</p>

    <template v-if="profile?.status === 'mentor'">
      <section v-if="reviewStatus && reviewStatus !== 'validated'" class="banner" :class="reviewStatus === 'refused' ? 'banner--error' : 'banner--info'" aria-labelledby="review-title">
        <div>
          <h2 id="review-title" class="banner__title">{{ $t('account.home.mentor_review') }}</h2>
          <p>{{ $t(`account.mentor_settings.review.${reviewStatus}`) }}</p>
          <p v-if="profile.mentorProfile?.reviewNote"><strong>{{ $t('account.mentor_settings.review.team_note') }}</strong> {{ profile.mentorProfile.reviewNote }}</p>
        </div>
        <NuxtLinkLocale to="/dashboard/profile" class="btn btn--outline btn--sm">{{ $t('common.layout.profile') }}</NuxtLinkLocale>
      </section>
      <div class="dashboard-stats">
        <div class="stat-card">
          <div class="stat-value">{{ format.number(stats.pendingRequests ?? 0) }}</div>
          <div class="stat-label">{{ $t('account.home.pending_requests') }}</div>
        </div>
        <div class="stat-card">
          <div class="stat-value stat-value--blue">{{ format.number(stats.activeMentees ?? 0) }}</div>
          <div class="stat-label">{{ $t('account.home.active_mentees') }}</div>
        </div>
        <div class="stat-card">
          <div class="stat-value stat-value--muted">{{ format.number(profile?.mentorProfile?.maxMentees ?? 0) }}</div>
          <div class="stat-label">{{ $t('account.home.max_mentees') }}</div>
        </div>
      </div>
      <div class="mt-8">
        <NuxtLinkLocale to="/dashboard/mentorship" class="btn btn--primary">{{ $t('account.home.answer_requests') }}</NuxtLinkLocale>
      </div>
    </template>

    <template v-else-if="profile">
      <NuxtLinkLocale v-if="activeRequest" to="/dashboard/requests" class="active-request">
        <span class="active-request__label">{{ $t('account.home.active_request') }}</span>
        <span>{{ $t('account.home.active_request_text', { name: activeRequest.mentor.name, status: $t(`mentoring.status.${activeRequest.status}`) }) }}</span>
      </NuxtLinkLocale>

      <div class="dashboard-stats mb-8">
        <div class="stat-card">
          <div class="stat-value">{{ format.number(stats.upcomingEvents ?? 0) }}</div>
          <div class="stat-label">{{ $t('account.home.upcoming_events') }}</div>
        </div>
        <div class="stat-card">
          <div class="stat-value">{{ format.number(stats.totalResources ?? 0) }}</div>
          <div class="stat-label">{{ $t('account.home.resources') }}</div>
        </div>
        <div class="stat-card">
          <div class="stat-value">{{ format.number(stats.activeForumMembers ?? 0) }}</div>
          <div class="stat-label">{{ $t('account.home.forum_members') }}</div>
        </div>
      </div>

      <div class="quick-links">
        <NuxtLinkLocale v-for="link in quickLinks" :key="link.to" :to="link.to" class="quick-link-card" :class="link.class">
          <!-- eslint-disable-next-line vue/no-v-html -- icônes SVG statiques définies dans ce fichier -->
          <span class="quick-link-card__icon" aria-hidden="true" v-html="link.icon" />
          <h2 class="quick-link-card__title">{{ $t(`account.home.quick.${link.key}_title`) }}</h2>
          <p>{{ $t(`account.home.quick.${link.key}_text`) }}</p>
        </NuxtLinkLocale>
      </div>

      <section v-if="stageLevel" class="mt-12" aria-labelledby="stage-resources-title">
        <div class="section-header">
          <h2 id="stage-resources-title" class="section-title">{{ $t('account.home.stage_resources') }}</h2>
          <NuxtLinkLocale :to="`/resources?level=${stageLevel}`" class="btn btn--outline btn--sm">{{ $t('account.home.stage_see_all') }}</NuxtLinkLocale>
        </div>
        <ul v-if="stageResources.length" class="stage-resources">
          <li v-for="resource in stageResources" :key="resource.id">
            <NuxtLinkLocale :to="`/resources/${resource.id}`" class="stage-resource">
              <span class="stage-resource__theme">{{ themeLabel(resource.theme) }}</span>
              <span class="stage-resource__title">{{ resource.title }}</span>
            </NuxtLinkLocale>
          </li>
        </ul>
        <p v-else class="stage-resources__empty">{{ $t('account.home.stage_empty') }}</p>
      </section>

      <div class="mt-12">
        <div class="section-header">
          <h2 class="section-title">{{ $t('account.home.recommended') }}</h2>
          <NuxtLinkLocale to="/dashboard/mentors" class="btn btn--outline btn--sm">{{ $t('account.home.see_all_mentors') }}</NuxtLinkLocale>
        </div>
        <DashboardRecommendedMentors />
      </div>
    </template>
  </div>
</template>

<script setup lang="ts">
definePageMeta({ layout: 'dashboard', titleKey: 'common.layout.home' })
const localePath = useLocalePath()
const route = useRoute()
const format = useLocaleFormat()
const { fetchSession } = useAuth()

interface DashboardProfile {
  name: string
  status: string
  emailVerifiedAt: string | null
  mentorProfile: { maxMentees: number, currentProfession: string | null, presentation: string | null, experiences: unknown[] | null, reviewStatus?: string, reviewNote?: string | null } | null
  studentProfile: { educationLevel: string | null, arrivalDate: string | null, presentation: string | null } | null
}
interface DashboardStats { pendingRequests?: number, activeMentees?: number, upcomingEvents?: number, totalResources?: number, activeForumMembers?: number }

const { data: response } = await useFetch<{ data: DashboardProfile }>('/api/user/profile')
const profile = computed(() => response.value?.data)
const firstName = computed(() => profile.value?.name.trim().split(/\s+/)[0] ?? '')
const reviewStatus = computed(() => profile.value?.mentorProfile?.reviewStatus)
const { data: statsResponse } = await useFetch<DashboardStats>('/api/user/dashboard-stats')
const stats = computed<DashboardStats>(() => statsResponse.value ?? {})
const { data: myRequests } = await useFetch<{ data: Array<{ status: string, mentor: { name: string } }> }>('/api/mentorships/my-requests', {
  key: 'my-requests-summary',
  immediate: profile.value?.status !== 'mentor',
})
const activeRequest = computed(() => myRequests.value?.data.find(request => request.status === 'pending' || request.status === 'accepted'))
const justVerified = computed(() => route.query.verification === 'success')

// Accueil adapté à l'étape du parcours (scénarios 3.1 et 3.2) : ressources du niveau correspondant au statut.
const { themeLabel } = useLabels()
const STAGE_LEVELS: Record<string, string> = { predeparture: 'predeparture', newcomer: 'first_month', installed: 'installed' }
const stageLevel = computed(() => STAGE_LEVELS[profile.value?.status ?? ''] ?? '')
const { data: stageResponse } = await useFetch<{ data: Array<{ id: string, title: string, theme: string }> }>('/api/resources', {
  key: 'stage-resources',
  query: computed(() => ({ level: stageLevel.value, perPage: 3 })),
  immediate: Boolean(stageLevel.value),
})
const stageResources = computed(() => stageResponse.value?.data ?? [])

const quickLinks = [
  { key: 'forum', to: '/forum', class: 'forum-card', icon: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"/></svg>' },
  { key: 'events', to: '/events', class: 'events-card', icon: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="4" width="18" height="18" rx="2" ry="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>' },
  { key: 'resources', to: '/resources', class: 'resources-card', icon: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"/><path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"/></svg>' },
  { key: 'orientation', to: '/orientation', class: 'orientation-card', icon: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><polygon points="16.24 7.76 14.12 14.12 7.76 16.24 9.88 9.88 16.24 7.76"/></svg>' },
]

// Retour du lien de confirmation : la session est rafraîchie (emailVerified) pour débloquer les actions.
onMounted(() => {
  if (justVerified.value) void fetchSession()
})

// Profil obligatoire avant d'utiliser l'espace (parcours du cahier des charges : profil complet pour être mis en relation).
if (import.meta.client && profile.value) {
  const incomplete = profile.value.status === 'mentor'
    ? !profile.value.mentorProfile?.currentProfession || !profile.value.mentorProfile?.presentation || !profile.value.mentorProfile?.experiences?.length
    : !profile.value.studentProfile?.educationLevel || !profile.value.studentProfile?.arrivalDate || !profile.value.studentProfile?.presentation
  if (incomplete) navigateTo(localePath('/dashboard/profile?require_completion=1'))
}
</script>

<style scoped>
.stage-resources { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: repeat(3, 1fr); gap: var(--space-4); }
.stage-resource { display: flex; flex-direction: column; gap: var(--space-2); height: 100%; padding: var(--space-4); background: var(--neutral-0); border: 1px solid var(--neutral-100); border-radius: var(--radius-lg); color: inherit; }
.stage-resource:hover { border-color: var(--green-300); }
.stage-resource__theme { font-size: var(--text-xs); font-weight: 600; color: var(--green-700); }
.stage-resource__title { font-weight: 600; color: var(--neutral-900); }
.stage-resources__empty { font-size: var(--text-sm); color: var(--neutral-600); }
@media (max-width: 768px) { .stage-resources { grid-template-columns: 1fr; } }
.banner { display: flex; justify-content: space-between; align-items: flex-start; gap: var(--space-4); flex-wrap: wrap; margin-bottom: var(--space-6); padding: var(--space-4) var(--space-5); border-radius: var(--radius-xl); font-size: var(--text-sm); line-height: 1.5; border: 1px solid transparent; }
.banner--warning { background: var(--gold-50); border-color: var(--gold-200, #f5e3b3); color: var(--neutral-800); }
.banner--info { background: var(--neutral-50); border-color: var(--neutral-200); color: var(--neutral-800); }
.banner--error { background: var(--red-50); border-color: var(--red-100, #fecaca); color: var(--neutral-800); }
.banner--success { background: var(--green-50); color: var(--green-700); font-weight: 600; }
.banner__title { font-size: var(--text-base); font-weight: 700; margin-bottom: var(--space-1); color: var(--neutral-900); }
.banner__feedback { margin-top: var(--space-2); font-weight: 600; }
.stat-value--blue { color: var(--blue-600); }
.stat-value--muted { color: var(--neutral-600); }
.active-request { display: flex; flex-direction: column; gap: 2px; margin-bottom: var(--space-6); padding: var(--space-4) var(--space-5); border-radius: var(--radius-xl); border: 1px solid var(--green-200, var(--green-100)); background: var(--green-50); color: var(--neutral-800); text-decoration: none; font-size: var(--text-sm); }
.active-request__label { font-weight: 700; color: var(--green-700); }
.quick-link-card__title { font-size: var(--text-base); font-weight: 700; color: var(--neutral-900); margin: var(--space-2) 0 var(--space-1); }
.quick-link-card__icon { display: inline-flex; }
.welcome-card {
  background: white;
  border-radius: var(--radius-2xl);
  padding: var(--space-8);
  border: 1px solid var(--neutral-200);
  margin-bottom: var(--space-8);
  box-shadow: 0 4px 20px rgba(0,0,0,0.02);
}

.welcome-title {
  font-family: var(--font-serif);
  font-size: var(--text-2xl);
  font-weight: 700;
  color: var(--neutral-900);
  margin-bottom: var(--space-2);
}

.welcome-subtitle {
  font-size: var(--text-base);
  color: var(--neutral-500);
}

.dashboard-stats {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
  gap: var(--space-6);
}

.stat-card {
  background: white;
  border-radius: var(--radius-xl);
  padding: var(--space-6);
  border: 1px solid var(--neutral-200);
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}

.stat-value {
  font-size: var(--text-3xl);
  font-weight: 800;
  color: var(--green-600);
}

.stat-label {
  font-size: var(--text-sm);
  font-weight: 500;
  color: var(--neutral-600);
}

.quick-links {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(280px, 1fr));
  gap: var(--space-6);
  margin-top: var(--space-6);
}

.quick-link-card {
  background: white;
  border-radius: var(--radius-xl);
  padding: var(--space-6);
  border: 1px solid var(--neutral-200);
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  text-decoration: none;
  transition: all 0.2s;
}

.quick-link-card:hover {
  transform: translateY(-4px);
  box-shadow: 0 12px 24px rgba(0,0,0,0.06);
}

.quick-link-card svg {
  margin-bottom: var(--space-4);
  padding: var(--space-3);
  border-radius: var(--radius-lg);
}

.forum-card svg { background: #e0e7ff; color: #4338ca; }
.events-card svg { background: #ffedd5; color: #c2410c; }
.resources-card svg { background: #dcfce7; color: #15803d; }

.quick-link-card h3 {
  font-size: var(--text-lg);
  font-weight: 700;
  color: var(--neutral-900);
  margin-bottom: var(--space-2);
}

.quick-link-card p {
  font-size: var(--text-sm);
  color: var(--neutral-600);
  line-height: 1.5;
}

.mt-12 { margin-top: 3rem; }

.section-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: var(--space-6);
  padding-bottom: var(--space-4);
  border-bottom: 1px solid var(--neutral-200);
}

.section-title {
  font-family: var(--font-serif);
  font-size: var(--text-xl);
  font-weight: 700;
  color: var(--neutral-900);
}

.mb-8 { margin-bottom: var(--space-8); }
</style>
