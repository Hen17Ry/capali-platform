<template>
  <div>
    <div class="admin-page-header">
      <NuxtLinkLocale to="/admin/events" class="back-link"><span aria-hidden="true">←</span> {{ $t('admin.events.back') }}</NuxtLinkLocale>
      <h1 class="admin-page-title">{{ event ? $t('admin.events.attendees_page.title', { title: event.title }) : $t('admin.events.attendees_page.title_fallback') }}</h1>
      <p v-if="event" class="admin-page-desc">
        {{ event.isLimited && event.maxAttendees ? $t('admin.events.attendees_of', { count: attendees.length, max: event.maxAttendees }) : $t('admin.events.attendees', { count: attendees.length }, attendees.length) }}
      </p>
    </div>

    <p v-if="error" class="form-error" role="alert">{{ $t('admin.common.load_failed') }} <button type="button" class="link" @click="refresh()">{{ $t('common.actions.retry') }}</button></p>
    <UiSkeletonList v-else-if="pending" :count="3" :label="$t('admin.common.loading')" />
    <p v-else-if="!attendees.length" class="empty-state">{{ $t('admin.events.attendees_page.empty') }}</p>

    <div v-else class="admin-table-wrap">
      <table class="admin-table" role="table">
        <caption class="sr-only">{{ $t('admin.events.attendees_page.caption') }}</caption>
        <thead role="rowgroup">
          <tr role="row">
            <th scope="col" role="columnheader">{{ $t('admin.events.attendees_page.columns.name') }}</th>
            <th scope="col" role="columnheader">{{ $t('admin.events.attendees_page.columns.contact') }}</th>
            <th scope="col" role="columnheader">{{ $t('admin.events.attendees_page.columns.profession') }}</th>
            <th scope="col" role="columnheader">{{ $t('admin.events.attendees_page.columns.registered') }}</th>
            <th scope="col" role="columnheader">{{ $t('admin.events.attendees_page.columns.payment') }}</th>
          </tr>
        </thead>
        <tbody role="rowgroup">
          <tr v-for="attendee in attendees" :key="attendee.id" role="row">
            <td role="cell" :data-label="$t('admin.events.attendees_page.columns.name')" class="cell-strong">{{ attendee.name }}</td>
            <td role="cell" :data-label="$t('admin.events.attendees_page.columns.contact')">
              <span class="contact">
                <a :href="`mailto:${attendee.email}`" class="link">{{ attendee.email }}</a>
                <a v-if="attendee.phone" :href="`tel:${attendee.phone}`" class="link">{{ attendee.phone }}</a>
              </span>
            </td>
            <td role="cell" :data-label="$t('admin.events.attendees_page.columns.profession')" class="cell-muted">{{ attendee.profession || '—' }}</td>
            <td role="cell" :data-label="$t('admin.events.attendees_page.columns.registered')" class="cell-muted"><time :datetime="attendee.registeredAt">{{ format.dateTime(attendee.registeredAt) }}</time></td>
            <td role="cell" :data-label="$t('admin.events.attendees_page.columns.payment')">
              <span class="status" :class="`status--${PAYMENT_TONE[attendee.paymentStatus] ?? 'neutral'}`">{{ $t(`admin.events.payment_status.${attendee.paymentStatus}`) }}</span>
              <span v-if="attendee.paymentProvider" class="provider">{{ $t('admin.events.attendees_page.via', { provider: providerName(attendee.paymentProvider) }) }}</span>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  </div>
</template>

<script setup lang="ts">
/** Inscrits à un événement : coordonnées (contact de l'équipe) et état du paiement du billet. */
definePageMeta({ layout: 'admin' })

interface Attendee { id: string, name: string, email: string, phone: string | null, profession: string | null, registeredAt: string, paymentStatus: string, paymentProvider: string | null }
interface Response { data: { event: { title: string, isLimited: boolean, maxAttendees: number | null }, attendees: Attendee[] } }

const PAYMENT_TONE: Record<string, string> = { paid: 'success', free: 'neutral', pending: 'warning', failed: 'danger', refunded: 'info' }

const route = useRoute()
const format = useLocaleFormat()
const { data: response, pending, error, refresh } = await useFetch<Response>(`/api/admin/events/${route.params.id}/attendees`)
const event = computed(() => response.value?.data?.event)
const attendees = computed(() => response.value?.data?.attendees ?? [])
const providerName = (provider: string) => ({ stripe: 'Stripe', kkiapay: 'Kkiapay' } as Record<string, string>)[provider] ?? provider
</script>

<style scoped>
.empty-state { padding: var(--space-10) 0; color: var(--color-text-muted); }
.contact { display: grid; gap: 2px; overflow-wrap: anywhere; }
.provider { display: block; margin-top: 2px; font-size: var(--text-xs); color: var(--color-text-muted); }
</style>
