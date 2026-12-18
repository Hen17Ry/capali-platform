<template>
  <div class="event-detail-page">
    <div v-if="pending" class="container loading-state" role="status">{{ $t('content.event.loading') }}</div>

    <div v-else-if="!event" class="container empty-state">
      <h1>{{ $t('content.event.not_found_title') }}</h1>
      <p>{{ $t('content.event.not_found') }}</p>
      <NuxtLinkLocale to="/events" class="btn btn--primary mt-4">{{ $t('content.event.back') }}</NuxtLinkLocale>
    </div>

    <div v-else>
      <section class="event-hero" :style="event.coverImage ? { backgroundImage: `linear-gradient(rgba(0,0,0,0.6), rgba(0,0,0,0.8)), url(${event.coverImage})` } : {}">
        <div class="container event-hero__container">
          <div class="event-hero__content">
            <span class="event-type-badge">{{ typeEmoji(event.type) }} {{ $t(`content.event_types.${event.type}`) }}</span>
            <h1 class="event-title">{{ event.title }}</h1>
            <div class="event-meta">
              <div class="meta-item">
                <time :datetime="event.eventDate">{{ $t('content.event.at', { date: format.longDate(event.eventDate), time: format.time(event.eventDate) }) }}</time>
              </div>
              <div v-if="event.city || event.type === 'online'" class="meta-item">
                <span>{{ event.type === 'online' ? $t('content.event.online_event') : event.city }}</span>
              </div>
            </div>
            <div class="event-actions mt-8">
              <NuxtLinkLocale v-if="gallery" :to="`/galleries/${gallery.id}`" class="btn btn--primary btn--lg btn--gold">{{ $t('content.events.gallery') }}</NuxtLinkLocale>
              <a v-else-if="canRegister && event.registrationUrl" :href="event.registrationUrl" target="_blank" rel="noopener noreferrer" class="btn btn--primary btn--lg">{{ $t('content.events.external') }}</a>
              <button v-else-if="canRegister" type="button" class="btn btn--primary btn--lg" @click="showRegistrationModal = true">{{ $t('content.event.register') }}</button>
              <p v-else class="event-status-pill">{{ $t(`content.events.status.${status}`) }}</p>
            </div>
          </div>
        </div>
      </section>

      <section class="event-content-section container">
        <div class="event-content-layout">
          <div class="event-main-content">
            <h2>{{ $t('content.event.about') }}</h2>
            <!-- Texte brut : les retours à la ligne sont conservés par CSS, aucun HTML n'est interprété. -->
            <div v-if="event.description" class="event-description prose event-description--text">{{ event.description }}</div>
            <p v-else class="text-neutral-500 italic">{{ $t('content.event.no_description') }}</p>
          </div>

          <aside class="event-sidebar">
            <div class="sidebar-card">
              <h2 class="sidebar-card__title">{{ $t('content.event.details') }}</h2>
              <dl class="sidebar-list">
                <div><dt class="label">{{ $t('content.event.date') }}</dt><dd class="value">{{ format.longDate(event.eventDate) }}</dd></div>
                <div><dt class="label">{{ $t('content.event.time') }}</dt><dd class="value">{{ format.time(event.eventDate) }}</dd></div>
                <div><dt class="label">{{ $t('content.event.place') }}</dt><dd class="value">{{ event.type === 'online' ? $t('content.events.online') : event.city || $t('content.event.unspecified') }}</dd></div>
                <div v-if="event.registrationDeadline"><dt class="label">{{ $t('content.event.deadline') }}</dt><dd class="value">{{ format.dateTime(event.registrationDeadline) }}</dd></div>
                <div>
                  <dt class="label">{{ $t('content.event.price') }}</dt>
                  <dd class="value price-highlight" :class="{ 'text-green-600': !isPaid }">{{ isPaid ? format.money(event.priceEur ?? 0, 'EUR') : $t('content.events.free') }}</dd>
                </div>
                <div v-if="event.registration.seatsLeft !== null && status !== 'past'">
                  <dt class="label">{{ $t('content.event.seats') }}</dt>
                  <dd class="value">{{ $t('content.events.seats_left', { n: event.registration.seatsLeft }, event.registration.seatsLeft) }}</dd>
                </div>
              </dl>
              <div class="sidebar-actions">
                <NuxtLinkLocale v-if="gallery" :to="`/galleries/${gallery.id}`" class="btn btn--primary btn--full btn--gold">{{ $t('content.events.gallery') }}</NuxtLinkLocale>
                <a v-else-if="canRegister && event.registrationUrl" :href="event.registrationUrl" target="_blank" rel="noopener noreferrer" class="btn btn--primary btn--full">{{ $t('content.events.external') }}</a>
                <button v-else-if="canRegister" type="button" class="btn btn--primary btn--full" @click="showRegistrationModal = true">{{ $t('content.events.status.open') }}</button>
                <p v-else class="sidebar-status">{{ $t(`content.events.status.${status}`) }}</p>
              </div>
            </div>
            <div class="mt-6 text-center">
              <NuxtLinkLocale to="/events" class="text-green-600 hover:underline font-medium"><span aria-hidden="true">&larr;</span> {{ $t('content.event.back') }}</NuxtLinkLocale>
            </div>
          </aside>
        </div>
      </section>
    </div>

    <ClientOnly>
      <EventsEventRegistrationModal
        v-if="event"
        v-model="showRegistrationModal"
        :event="event"
        :resume-token="resumeToken || undefined"
        @success="refresh()"
        @resumed="resumeToken = ''"
      />

      <UiBaseModal v-model="paymentStatus.show" :title="paymentStatus.title" max-width="420px">
        <p class="payment-status" :class="`payment-status--${paymentStatus.type}`" role="status">{{ paymentStatus.message }}</p>
        <template #footer>
          <button type="button" class="btn btn--primary" @click="paymentStatus.show = false">{{ $t('common.actions.close') }}</button>
        </template>
      </UiBaseModal>
    </ClientOnly>
  </div>
</template>

<script setup lang="ts">
interface EventDetail {
  id: string
  title: string
  description: string | null
  coverImage: string | null
  type: 'france' | 'benin' | 'online'
  city: string | null
  eventDate: string
  registrationDeadline: string | null
  registrationUrl: string | null
  isPaid: boolean
  priceEur: number | null
  registration: { status: 'open' | 'closed' | 'full' | 'past', seatsLeft: number | null }
}

const route = useRoute()
const router = useRouter()
const { t } = useI18n()
const format = useLocaleFormat()
const eventId = route.params.id as string

const { data: response, pending, refresh } = await useFetch<{ data: EventDetail }>(`/api/events/${eventId}`)
const event = computed(() => response.value?.data)
const { data: galleryRes } = await useFetch<{ data: { id: string } | null }>(`/api/galleries/by-event/${eventId}`)
const gallery = computed(() => galleryRes.value?.data)

const status = computed(() => event.value?.registration.status ?? 'past')
const canRegister = computed(() => status.value === 'open')
const isPaid = computed(() => Boolean(event.value?.isPaid && (event.value.priceEur ?? 0) > 0))

const showRegistrationModal = ref(false)
// Lien de reprise reçu par email (#resume=…) : lu dans le fragment, jamais envoyé au serveur avec la page.
const resumeToken = ref('')
const paymentStatus = reactive({ show: false, title: '', message: '', type: 'success' as 'success' | 'info' | 'error' })

function showStatus(kind: 'success' | 'pending' | 'unknown' | 'failed' | 'cancelled') {
  const titles = { success: 'success_title', pending: 'pending_title', unknown: 'pending_title', failed: 'failed_title', cancelled: 'cancelled_title' } as const
  paymentStatus.title = t(`content.event.payment.${titles[kind]}`)
  paymentStatus.message = t(`content.event.payment.${kind}`)
  paymentStatus.type = kind === 'success' ? 'success' : kind === 'pending' || kind === 'unknown' ? 'info' : 'error'
  paymentStatus.show = true
}

interface VerifyResponse { success: boolean, status?: string }

async function verify(body: Record<string, string>) {
  try {
    const res = await $fetch<VerifyResponse>(`/api/events/${eventId}/verify`, { method: 'POST', body })
    // Paiement pas encore définitif chez l'opérateur : le serveur le confirmera de lui-même (rapprochement).
    if (res.success && (res.status === 'pending' || res.status === 'needs_review')) showStatus('pending')
    else if (res.success) {
      showStatus('success')
      refresh()
    }
    else showStatus('failed')
  }
  catch (error) {
    const code = (error as { statusCode?: number }).statusCode
    showStatus(!code || code >= 500 ? 'unknown' : 'failed')
  }
}

// Retour après un paiement Stripe ou Kkiapay : la place n'est confirmée qu'après vérification par le serveur.
onMounted(async () => {
  const resume = new URLSearchParams(window.location.hash.slice(1)).get('resume')
  if (resume) {
    window.history.replaceState(window.history.state, '', window.location.pathname + window.location.search)
    resumeToken.value = resume
    showRegistrationModal.value = true
  }

  const payment = route.query.payment
  const attendeeId = typeof route.query.attendeeId === 'string' ? route.query.attendeeId : ''
  const sessionId = typeof route.query.session_id === 'string' ? route.query.session_id : ''
  const transactionId = typeof route.query.transaction_id === 'string' ? route.query.transaction_id : ''
  if (payment === 'canceled') showStatus('cancelled')
  else if (payment === 'success' && sessionId && attendeeId) await verify({ attendeeId, provider: 'stripe', sessionId })
  else if (payment === 'kkiapay_success' && transactionId && attendeeId) await verify({ attendeeId, provider: 'kkiapay', transactionId })
  if (payment) router.replace({ query: {} })
})

function typeEmoji(type: string) {
  return ({ france: '🇫🇷', benin: '🇧🇯', online: '🌐' } as Record<string, string>)[type] ?? '📅'
}

const absoluteUrl = useAbsoluteUrl()
useSeoMeta({
  title: () => event.value?.title ? t('content.event.seo_suffix', { title: event.value.title }) : t('content.event.seo_default'),
  description: () => (event.value?.description || t('content.event.seo_description')).slice(0, 300),
  ogImage: () => absoluteUrl(event.value?.coverImage),
})
</script>

<style scoped>
.btn--gold { background: var(--gold-600); border-color: var(--gold-600); }
.event-status-pill { display: inline-block; padding: var(--space-2) var(--space-5); border-radius: var(--radius-full); background: rgba(255,255,255,0.12); color: white; font-weight: 600; }
.sidebar-status { text-align: center; font-weight: 600; color: var(--neutral-600); }
.sidebar-card__title { font-size: var(--text-lg); margin-bottom: var(--space-4); }
.sidebar-list > div { display: flex; justify-content: space-between; gap: var(--space-3); }
.sidebar-list dd { margin: 0; text-align: right; }
.payment-status { padding: var(--space-3) var(--space-4); border-radius: var(--radius-md); }
.payment-status--success { background: var(--green-50); color: var(--green-800); }
.payment-status--info { background: var(--gold-50, #fdf8e8); color: var(--neutral-800); }
.payment-status--error { background: var(--red-50); color: var(--red-700, #b91c1c); }
.event-description--text { white-space: pre-line; }
.loading-state, .empty-state {
  padding: var(--space-24) 0;
  text-align: center;
}
.empty-state h2 { font-size: var(--text-2xl); font-weight: 700; margin-bottom: var(--space-4); color: var(--neutral-900); }
.empty-state p { color: var(--neutral-600); margin-bottom: var(--space-8); }

.event-hero {
  background-color: var(--green-900);
  background-size: cover;
  background-position: center;
  color: white;
  padding: var(--space-20) 0;
  min-height: 400px;
  display: flex;
  align-items: center;
}

.event-actions{
  margin-top: 16px;
}

.event-hero__content {
  max-width: 800px;
}

.event-type-badge {
  display: inline-block;
  background: rgba(255, 255, 255, 0.2);
  backdrop-filter: blur(8px);
  padding: 6px 16px;
  border-radius: var(--radius-full);
  font-weight: 600;
  font-size: var(--text-sm);
  margin-bottom: var(--space-6);
}

.event-title {
  font-family: var(--font-serif);
  font-size: clamp(32px, 5vw, 56px);
  font-weight: 700;
  line-height: 1.1;
  margin-bottom: var(--space-6);
}

.event-meta {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-6);
}

.meta-item {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  font-size: var(--text-lg);
  color: rgba(255, 255, 255, 0.9);
}

.event-content-section {
  padding: var(--space-16) var(--space-4);
}

.event-content-layout {
  display: grid;
  grid-template-columns: 2fr 1fr;
  gap: var(--space-12);
}

.event-main-content h2 {
  font-family: var(--font-serif);
  font-size: var(--text-2xl);
  font-weight: 700;
  margin-bottom: var(--space-6);
  color: var(--neutral-900);
}

.event-description {
  font-size: var(--text-base);
  line-height: 1.7;
  color: var(--neutral-700);
}

.event-description :deep(p) {
  margin-bottom: var(--space-4);
}

.sidebar-card {
  background: white;
  border-radius: var(--radius-xl);
  border: 1px solid var(--neutral-200);
  padding: var(--space-6);
  box-shadow: 0 4px 20px rgba(0, 0, 0, 0.05);
}

.sidebar-card h2 {
  font-size: var(--text-lg);
  font-weight: 700;
  margin-bottom: var(--space-4);
  color: var(--neutral-900);
  padding-bottom: var(--space-4);
  border-bottom: 1px solid var(--neutral-100);
}

.sidebar-list {
  list-style: none;
  padding: 0;
  margin: 0 0 var(--space-6) 0;
}

.sidebar-list > div {
  margin-bottom: var(--space-4);
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.sidebar-list .label {
  font-size: var(--text-sm);
  color: var(--neutral-500);
  font-weight: 500;
}

.price-highlight {
  font-size: var(--text-lg);
  font-weight: 700;
}

.sidebar-list .value {
  font-size: var(--text-base);
  color: var(--neutral-900);
  font-weight: 600;
}

@media (max-width: 768px) {
  .event-content-layout {
    grid-template-columns: 1fr;
  }
}
</style>
