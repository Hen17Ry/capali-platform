<template>
  <div>
    <div class="admin-page-header">
      <h1 class="admin-page-title">{{ $t('admin.dashboard.title') }}</h1>
      <p class="admin-page-desc">{{ $t('admin.dashboard.subtitle') }}</p>
    </div>
    <p v-if="error" class="dash-error" role="alert">{{ $t('admin.dashboard.error') }}</p>

    <div class="kpi-grid">
      <div class="kpi-card kpi-card--green">
        <div class="kpi-card__icon" aria-hidden="true"><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg></div>
        <div class="kpi-card__data">
          <span class="kpi-card__number">{{ stats?.users.total ?? '—' }}</span>
          <span class="kpi-card__label">{{ $t('admin.dashboard.users') }}</span>
        </div>
        <span class="kpi-card__badge">{{ $t('admin.dashboard.new_this_month', { n: stats?.users.newThisMonth ?? 0 }) }}</span>
      </div>
      <div class="kpi-card kpi-card--gold">
        <div class="kpi-card__icon" aria-hidden="true"><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/></svg></div>
        <div class="kpi-card__data">
          <span class="kpi-card__number">{{ stats?.pendingMentors ?? '—' }}</span>
          <span class="kpi-card__label">{{ $t('admin.dashboard.pending_mentors') }}</span>
        </div>
        <NuxtLinkLocale to="/admin/mentors?filter=pending" class="kpi-card__link">{{ $t('admin.dashboard.see') }} →</NuxtLinkLocale>
      </div>
      <div class="kpi-card kpi-card--blue">
        <div class="kpi-card__icon" aria-hidden="true"><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/></svg></div>
        <div class="kpi-card__data">
          <span class="kpi-card__number">{{ stats?.mentorships.accepted ?? '—' }}</span>
          <span class="kpi-card__label">{{ $t('admin.dashboard.active_mentorships') }}</span>
        </div>
        <span class="kpi-card__sub">{{ $t('admin.dashboard.pending_requests', { n: stats?.mentorships.pending ?? 0 }) }} · {{ $t('admin.dashboard.mentorships_this_month', { n: stats?.mentorships.newThisMonth ?? 0 }) }}</span>
      </div>
      <div class="kpi-card kpi-card--red">
        <div class="kpi-card__icon" aria-hidden="true"><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg></div>
        <div class="kpi-card__data">
          <span class="kpi-card__number">{{ stats?.flaggedPosts ?? '—' }}</span>
          <span class="kpi-card__label">{{ $t('admin.dashboard.flagged') }}</span>
        </div>
        <NuxtLinkLocale to="/admin/moderation" class="kpi-card__link">{{ $t('admin.dashboard.moderate') }} →</NuxtLinkLocale>
      </div>
    </div>

    <div class="stats-row">
      <div class="stat-card">
        <span class="stat-card__number">{{ stats?.resources ?? 0 }}</span>
        <span class="stat-card__label">{{ $t('admin.dashboard.resources') }}</span>
      </div>
      <div class="stat-card">
        <span class="stat-card__number">{{ stats?.upcomingEvents ?? 0 }}</span>
        <span class="stat-card__label">{{ $t('admin.dashboard.upcoming') }}</span>
      </div>
      <div class="stat-card">
        <span class="stat-card__number">{{ stats?.mentorships.closed ?? 0 }}</span>
        <span class="stat-card__label">{{ $t('admin.dashboard.closed') }}</span>
      </div>
      <NuxtLinkLocale to="/admin/payments" class="stat-card" :class="{ 'stat-card--alert': (stats?.paymentsToReview ?? 0) > 0 }">
        <span class="stat-card__number">{{ stats?.paymentsToReview ?? 0 }}</span>
        <span class="stat-card__label">{{ $t('admin.dashboard.payments_review') }}</span>
      </NuxtLinkLocale>
    </div>

    <div class="dash-panels">
      <section class="dash-panel dash-panel--wide" aria-labelledby="signups-title">
        <h2 id="signups-title" class="dash-panel__title">{{ $t('admin.dashboard.signups_title') }}</h2>
        <p class="dash-panel__hint">{{ $t('admin.dashboard.signups_summary', { total: signupTotal }, signupTotal) }}</p>
        <!-- Barres horizontales : chaque mois porte sa valeur en texte, lisible sans la couleur ni le graphique. -->
        <ol class="signups">
          <li v-for="row in stats?.users.byMonth ?? []" :key="row.month" class="signups__row">
            <span class="signups__month">{{ monthLabel(row.month) }}</span>
            <span class="signups__track" aria-hidden="true"><span class="signups__bar" :style="{ width: `${barWidth(row.count)}%` }" /></span>
            <span class="signups__value">{{ row.count }}</span>
          </li>
        </ol>
      </section>

      <section class="dash-panel" aria-labelledby="top-resources-title">
        <h2 id="top-resources-title" class="dash-panel__title">{{ $t('admin.dashboard.top_resources') }}</h2>
        <ol v-if="stats?.topResources.length" class="dash-list">
          <li v-for="resource in stats.topResources" :key="resource.id">
            <NuxtLinkLocale :to="`/admin/resources/${resource.id}/edit`">{{ resource.title }}</NuxtLinkLocale>
            <span class="dash-list__meta">{{ $t('admin.dashboard.views', { n: resource.viewCount }, resource.viewCount) }}</span>
          </li>
        </ol>
        <p v-else class="dash-panel__hint">{{ $t('admin.dashboard.no_views') }}</p>
      </section>

      <section class="dash-panel" aria-labelledby="next-events-title">
        <h2 id="next-events-title" class="dash-panel__title">{{ $t('admin.dashboard.next_events') }}</h2>
        <ul v-if="stats?.upcomingEventList.length" class="dash-list">
          <li v-for="event in stats.upcomingEventList" :key="event.id">
            <NuxtLinkLocale :to="`/admin/events/${event.id}/attendees`">{{ event.title }}</NuxtLinkLocale>
            <span class="dash-list__meta">
              <time :datetime="String(event.eventDate)">{{ format.dateTime(event.eventDate) }}</time> ·
              {{ event.maxAttendees ? $t('admin.dashboard.attendees_max', { n: event.attendees, max: event.maxAttendees }) : $t('admin.dashboard.attendees', { n: event.attendees }) }}
            </span>
          </li>
        </ul>
        <p v-else class="dash-panel__hint">{{ $t('admin.dashboard.no_events') }}</p>
      </section>
    </div>

    <div class="quick-actions">
      <h2 class="quick-actions__title">{{ $t('admin.dashboard.quick_actions') }}</h2>
      <div class="quick-actions__grid">
        <NuxtLinkLocale to="/admin/resources/new" class="quick-action">{{ $t('admin.dashboard.new_resource') }}</NuxtLinkLocale>
        <NuxtLinkLocale to="/admin/events/new" class="quick-action">{{ $t('admin.dashboard.new_event') }}</NuxtLinkLocale>
        <NuxtLinkLocale to="/admin/mentors?filter=pending" class="quick-action">{{ $t('admin.dashboard.review_mentors') }}</NuxtLinkLocale>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
/** Tableau de bord (cahier des charges §4.5) : chiffres calculés par GET /api/admin/stats, jamais estimés. */
definePageMeta({ layout: 'admin', titleKey: 'admin.dashboard.title' })
const format = useLocaleFormat()
const { data: statsData, error } = await useFetch('/api/admin/stats')
const stats = computed(() => statsData.value?.data)

const signupTotal = computed(() => (stats.value?.users.byMonth ?? []).reduce((sum, row) => sum + row.count, 0))
const signupMax = computed(() => Math.max(1, ...(stats.value?.users.byMonth ?? []).map(row => row.count)))
const barWidth = (count: number) => Math.round((count / signupMax.value) * 100)
// « 2026-07 » → « juil. 2026 » dans la langue de l'interface.
const monthLabel = (month: string) => format.monthYear(`${month}-01T12:00:00Z`)
</script>

<style scoped>
.admin-page-header { margin-bottom: var(--space-8); }
.admin-page-title { font-family: var(--font-serif); font-size: var(--text-3xl); font-weight: 700; color: var(--neutral-900); margin-bottom: var(--space-1); }
.admin-page-desc { font-size: var(--text-sm); color: var(--neutral-600); }

/* KPI Grid */
.kpi-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: var(--space-4); margin-bottom: var(--space-6); }

.kpi-card { background: var(--neutral-0); border-radius: var(--radius-xl); padding: var(--space-6); border: 1px solid var(--neutral-100); display: flex; flex-direction: column; gap: var(--space-3); transition: all var(--transition-base); position: relative; overflow: hidden; }
.kpi-card::before { content: ''; position: absolute; top: 0; left: 0; right: 0; height: 3px; }
.kpi-card--green::before { background: var(--green-500); }
.kpi-card--gold::before { background: var(--gold-500); }
.kpi-card--blue::before { background: #3b82f6; }
.kpi-card--red::before { background: var(--red-500); }
.kpi-card:hover { box-shadow: var(--shadow-md); transform: translateY(-2px); }

.kpi-card__icon { width: 44px; height: 44px; border-radius: var(--radius-lg); display: flex; align-items: center; justify-content: center; }
.kpi-card--green .kpi-card__icon { background: var(--green-50); color: var(--green-600); }
.kpi-card--gold .kpi-card__icon { background: var(--gold-50); color: var(--gold-600); }
.kpi-card--blue .kpi-card__icon { background: #eff6ff; color: #1d4ed8; }
.kpi-card--red .kpi-card__icon { background: var(--red-50); color: var(--red-500); }

.kpi-card__number { font-size: var(--text-3xl); font-weight: 700; color: var(--neutral-900); display: block; }
.kpi-card__label { font-size: var(--text-sm); color: var(--neutral-500); }

.kpi-card__badge { display: inline-block; font-size: 11px; font-weight: 600; padding: 2px 8px; border-radius: var(--radius-full); background: var(--green-50); color: var(--green-600); align-self: flex-start; }
.kpi-card__link { font-size: var(--text-sm); font-weight: 600; color: var(--green-600); }
.kpi-card__link:hover { text-decoration: underline; }
.kpi-card__sub { font-size: var(--text-xs); color: var(--neutral-500); }

/* Stats row */
.stats-row { display: grid; grid-template-columns: repeat(4, 1fr); gap: var(--space-4); margin-bottom: var(--space-8); }
.stat-card { background: var(--neutral-0); border-radius: var(--radius-lg); padding: var(--space-5); border: 1px solid var(--neutral-100); display: flex; flex-direction: column; gap: var(--space-1); color: var(--neutral-500); }
.stat-card--alert { border-color: var(--red-300, #fca5a5); background: var(--red-50); }
.stat-card__number { font-size: var(--text-xl); font-weight: 700; color: var(--neutral-900); display: block; }
.stat-card__label { font-size: var(--text-sm); color: var(--neutral-500); }

/* Panneaux */
.dash-error { margin-bottom: var(--space-4); color: var(--red-600); }
.dash-panels { display: grid; grid-template-columns: repeat(2, 1fr); gap: var(--space-4); margin-bottom: var(--space-8); }
.dash-panel { background: var(--neutral-0); border: 1px solid var(--neutral-100); border-radius: var(--radius-lg); padding: var(--space-5); }
.dash-panel--wide { grid-column: 1 / -1; }
.dash-panel__title { font-size: var(--text-lg); font-weight: 600; color: var(--neutral-900); margin-bottom: var(--space-2); }
.dash-panel__hint { font-size: var(--text-sm); color: var(--neutral-600); margin-bottom: var(--space-3); }
.signups { list-style: none; margin: 0; padding: 0; display: grid; gap: 6px; }
.signups__row { display: grid; grid-template-columns: 130px 1fr 40px; align-items: center; gap: var(--space-3); font-size: var(--text-sm); }
.signups__month { color: var(--neutral-600); }
.signups__track { height: 12px; background: var(--neutral-100); border-radius: var(--radius-full); overflow: hidden; }
.signups__bar { display: block; height: 100%; background: var(--green-600); border-radius: var(--radius-full); min-width: 2px; }
.signups__value { text-align: right; font-weight: 600; color: var(--neutral-900); font-variant-numeric: tabular-nums; }
.dash-list { list-style: none; margin: 0; padding: 0; display: grid; gap: var(--space-3); }
.dash-list li { display: flex; flex-direction: column; gap: 2px; font-size: var(--text-sm); }
.dash-list a { color: var(--green-700); font-weight: 600; }
.dash-list a:hover { text-decoration: underline; }
.dash-list__meta { color: var(--neutral-600); font-size: var(--text-xs); }

/* Quick actions */
.quick-actions__title { font-size: var(--text-lg); font-weight: 600; color: var(--neutral-900); margin-bottom: var(--space-4); }
.quick-actions__grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: var(--space-3); }
.quick-action { display: flex; align-items: center; gap: var(--space-3); padding: var(--space-4); background: var(--neutral-0); border: 1px solid var(--neutral-200); border-radius: var(--radius-lg); font-size: var(--text-sm); font-weight: 500; color: var(--neutral-700); transition: all var(--transition-fast); }
.quick-action:hover { border-color: var(--green-300); color: var(--green-600); background: var(--green-50); }

@media (max-width: 1024px) { .kpi-grid, .stats-row { grid-template-columns: repeat(2, 1fr); } }
@media (max-width: 640px) {
  .kpi-grid, .stats-row, .quick-actions__grid, .dash-panels { grid-template-columns: 1fr; }
}
</style>
