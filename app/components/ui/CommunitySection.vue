<template>
  <section class="section community" aria-labelledby="community-title">
    <div class="container">
      <div class="community__header">
        <h2 id="community-title" class="section__title">{{ $t('community.title') }}</h2>
        <p class="section__description">{{ $t('community.intro') }}</p>
      </div>

      <div class="community__grid">
        <div class="community__column">
          <h3 class="community__subtitle">{{ $t('community.events_title') }}</h3>
          <ul v-if="eventsList.length" class="community__list">
            <li v-for="event in eventsList" :key="event.id" class="event-row">
              <time class="event-row__date" :datetime="event.eventDate">
                <span class="event-row__day">{{ format.day(event.eventDate) }}</span>
                <span class="event-row__month">{{ format.monthShort(event.eventDate) }}</span>
              </time>
              <div class="event-row__body">
                <NuxtLinkLocale :to="`/events/${event.id}`" class="community__link">{{ event.title }}</NuxtLinkLocale>
                <p class="community__meta">
                  {{ event.type === 'online' ? $t('content.event_types.online') : (event.city || $t(`content.event_types.${event.type}`)) }}
                  · {{ format.time(event.eventDate) }}
                  · {{ event.isPaid && event.priceEur ? format.money(event.priceEur) : $t('community.free') }}
                </p>
              </div>
            </li>
          </ul>
          <p v-else class="community__empty">{{ $t('community.events_empty') }}</p>
          <NuxtLinkLocale to="/events" class="link community__more">{{ $t('community.all_events') }}</NuxtLinkLocale>
        </div>

        <div class="community__column">
          <h3 class="community__subtitle">{{ $t('community.forum_title') }}</h3>
          <ul v-if="threads.length" class="community__list">
            <li v-for="thread in threads" :key="thread._id" class="thread-row">
              <span class="thread-row__category">{{ categoryLabel(thread.category) }}</span>
              <NuxtLinkLocale :to="`/forum/${thread._id}`" class="community__link">{{ thread.title }}</NuxtLinkLocale>
              <p class="community__meta">
                {{ $t('community.replies', { n: thread.replyCount ?? 0 }, thread.replyCount ?? 0) }}
                <template v-if="thread.lastActivityAt"> · {{ format.relative(thread.lastActivityAt) }}</template>
              </p>
            </li>
          </ul>
          <p v-else class="community__empty">{{ $t('community.forum_empty') }}</p>
          <NuxtLinkLocale to="/forum" class="link community__more">{{ $t('community.all_threads') }}</NuxtLinkLocale>
        </div>
      </div>
    </div>
  </section>
</template>

<script setup lang="ts">
/** Ce qui se passe dans la communauté : les trois prochains événements et les trois discussions les plus récentes. */
interface HomeEvent { id: string, title: string, type: 'france' | 'benin' | 'online', city: string | null, eventDate: string, isPaid: boolean, priceEur: number | null }
interface HomeThread { _id: string, title: string, category: string, replyCount?: number, lastActivityAt?: string }

const format = useLocaleFormat()
const { categoryLabel } = useLabels()

const [{ data: eventsResponse }, { data: threadsResponse }] = await Promise.all([
  useFetch<{ data: HomeEvent[] }>('/api/events', { key: 'home-events' }),
  useFetch<{ data: HomeThread[] }>('/api/forum/threads', { key: 'home-threads', query: { sort: 'newest' } }),
])
// Les trois prochains événements, du plus proche au plus lointain (l'API les renvoie du plus récent au plus ancien).
const eventsList = computed(() => (eventsResponse.value?.data ?? [])
  .filter(event => new Date(event.eventDate).getTime() >= Date.now())
  .sort((a, b) => a.eventDate.localeCompare(b.eventDate))
  .slice(0, 3))
const threads = computed(() => threadsResponse.value?.data?.slice(0, 3) ?? [])
</script>

<style scoped>
.community {
  background: var(--color-surface);
}

.community__header {
  margin-bottom: var(--space-8);
}

.community__grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--space-12);
}

.community__subtitle {
  font-family: var(--font-serif);
  font-size: var(--text-xl);
  color: var(--color-heading);
  padding-bottom: var(--space-3);
  border-bottom: 2px solid var(--green-500);
}

.community__list {
  display: flex;
  flex-direction: column;
}

.community__list > li {
  padding: var(--space-4) 0;
  border-bottom: 1px solid var(--color-border);
}

.community__link {
  font-weight: 600;
  color: var(--color-heading);
  line-height: 1.4;
}

.community__link:hover {
  color: var(--color-link);
  text-decoration: underline;
  text-underline-offset: 3px;
}

.community__meta {
  margin-top: var(--space-1);
  font-size: var(--text-sm);
  color: var(--color-text-subtle);
}

.community__empty {
  padding: var(--space-6) 0;
  color: var(--color-text-muted);
}

.community__more {
  display: inline-block;
  margin-top: var(--space-4);
  font-size: var(--text-sm);
}

.event-row {
  display: grid;
  grid-template-columns: 56px minmax(0, 1fr);
  gap: var(--space-4);
  align-items: start;
}

.event-row__date {
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: var(--space-2) 0;
  border-radius: var(--radius-md);
  background: var(--green-50);
  color: var(--green-700);
  line-height: 1.1;
}

.event-row__day {
  font-family: var(--font-serif);
  font-size: var(--text-xl);
  font-weight: 700;
}

.event-row__month {
  font-size: var(--text-xs);
  font-weight: 600;
  text-transform: uppercase;
}

.thread-row {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.thread-row__category {
  font-size: var(--text-xs);
  font-weight: 600;
  color: var(--green-700);
  text-transform: uppercase;
  letter-spacing: 0.04em;
}

@media (max-width: 768px) {
  .community__grid {
    grid-template-columns: 1fr;
    gap: var(--space-10);
  }
}
</style>
