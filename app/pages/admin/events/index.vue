<template>
  <div>
    <div class="admin-list-header">
      <div class="admin-page-header">
        <h1 class="admin-page-title">{{ $t('admin.events.title') }}</h1>
        <p class="admin-page-desc">{{ $t('admin.events.count', { count: eventsList.length }, eventsList.length) }}</p>
      </div>
      <NuxtLinkLocale to="/admin/events/new" class="btn btn--primary btn--sm">{{ $t('admin.events.new') }}</NuxtLinkLocale>
    </div>

    <p v-if="error" class="form-error" role="alert">{{ $t('admin.common.load_failed') }} <button type="button" class="link" @click="refresh()">{{ $t('common.actions.retry') }}</button></p>

    <div class="admin-table-wrap">
      <table class="admin-table" role="table">
        <caption class="sr-only">{{ $t('admin.events.caption') }}</caption>
        <thead role="rowgroup">
          <tr role="row">
            <th scope="col" role="columnheader">{{ $t('admin.events.columns.title') }}</th>
            <th scope="col" role="columnheader">{{ $t('admin.events.columns.date') }}</th>
            <th scope="col" role="columnheader">{{ $t('admin.events.columns.place') }}</th>
            <th scope="col" role="columnheader">{{ $t('admin.events.columns.attendees') }}</th>
            <th scope="col" role="columnheader">{{ $t('admin.events.columns.price') }}</th>
            <th scope="col" role="columnheader"><span class="sr-only">{{ $t('admin.common.actions') }}</span></th>
          </tr>
        </thead>
        <tbody role="rowgroup">
          <tr v-for="item in eventsList" :key="item.id" role="row">
            <td role="cell" :data-label="$t('admin.events.columns.title')">
              <span class="cell-strong">{{ item.title }}</span>
              <span v-if="isPast(item.eventDate)" class="status status--neutral event-past">{{ $t('admin.events.past') }}</span>
            </td>
            <td role="cell" :data-label="$t('admin.events.columns.date')" class="cell-muted"><time :datetime="item.eventDate">{{ format.dateTime(item.eventDate) }}</time></td>
            <td role="cell" :data-label="$t('admin.events.columns.place')">{{ $t(`content.event_types.${item.type}`) }}<template v-if="item.city"> · {{ item.city }}</template></td>
            <td role="cell" :data-label="$t('admin.events.columns.attendees')">
              <NuxtLinkLocale :to="`/admin/events/${item.id}/attendees`" class="link">
                {{ item.isLimited && item.maxAttendees ? $t('admin.events.attendees_of', { count: item.attendeesCount ?? 0, max: item.maxAttendees }) : $t('admin.events.attendees', { count: item.attendeesCount ?? 0 }, item.attendeesCount ?? 0) }}<span class="sr-only"> : {{ item.title }}</span>
              </NuxtLinkLocale>
            </td>
            <td role="cell" :data-label="$t('admin.events.columns.price')">{{ item.isPaid && item.priceEur ? format.money(item.priceEur, 'EUR') : $t('content.events.free') }}</td>
            <td role="cell" :data-label="$t('admin.common.actions')">
              <span class="row-actions">
                <NuxtLinkLocale :to="`/admin/events/${item.id}/edit`" class="btn btn--ghost btn--sm">{{ $t('admin.common.edit') }}<span class="sr-only"> : {{ item.title }}</span></NuxtLinkLocale>
                <button type="button" class="btn btn--danger-outline btn--sm" :disabled="busyId === item.id" @click="deleteEvent(item)">{{ $t('admin.common.delete') }}<span class="sr-only"> : {{ item.title }}</span></button>
              </span>
            </td>
          </tr>
          <tr v-if="!pending && !eventsList.length" role="row"><td role="cell" colspan="6" class="empty-row">{{ $t('admin.events.empty') }}</td></tr>
        </tbody>
      </table>
    </div>
  </div>
</template>

<script setup lang="ts">
/** Événements : liste, accès aux inscrits, modification et suppression confirmée (refusée s'il y a des billets payés). */
definePageMeta({ layout: 'admin' })

interface EventRow { id: string, title: string, type: string, city: string | null, eventDate: string, isPaid: boolean, priceEur: number | null, isLimited: boolean, maxAttendees: number | null, attendeesCount?: number }

const { t } = useI18n()
const format = useLocaleFormat()
const confirm = useConfirm()
const toast = useToast()

const { data: response, pending, error, refresh } = await useFetch<{ data: EventRow[] }>('/api/admin/events')
const eventsList = computed(() => response.value?.data ?? [])
const isPast = (date: string) => new Date(date) < new Date()

const busyId = ref<string | null>(null)
async function deleteEvent(item: EventRow) {
  const confirmed = await confirm({
    title: t('admin.events.delete_dialog.title'),
    message: t('admin.events.delete_dialog.message', { title: item.title }),
    confirmLabel: t('admin.events.delete_dialog.confirm'),
    tone: 'danger',
  })
  if (!confirmed) return
  busyId.value = item.id
  try {
    await $fetch(`/api/admin/events/${item.id}`, { method: 'DELETE' })
    toast.success(t('admin.events.deleted'))
    await refresh()
  }
  catch (failure) {
    toast.error(apiErrorMessage(failure, t('admin.common.action_failed')))
  }
  finally {
    busyId.value = null
  }
}
</script>

<style scoped>
.event-past { margin-left: var(--space-2); }
</style>
