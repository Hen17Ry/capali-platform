<template>
  <div class="notif-page">
    <div class="notif-page__toolbar">
      <div class="notif-page__filters" role="group" :aria-label="$t('notifications.title')">
        <button type="button" class="chip" :class="{ 'chip--on': !unreadOnly }" :aria-pressed="!unreadOnly" @click="setFilter(false)">{{ $t('notifications.filter_all') }}</button>
        <button type="button" class="chip" :class="{ 'chip--on': unreadOnly }" :aria-pressed="unreadOnly" @click="setFilter(true)">{{ $t('notifications.filter_unread') }}</button>
      </div>
      <div class="notif-page__actions">
        <button v-if="unread" type="button" class="btn btn--outline btn--sm" @click="markAll">{{ $t('notifications.mark_all') }}</button>
        <NuxtLinkLocale to="/dashboard/profile" class="notif-page__prefs">{{ $t('notifications.preferences') }}</NuxtLinkLocale>
      </div>
    </div>

    <UiSkeletonList v-if="status === 'pending' && !items.length" :count="4" />
    <p v-else-if="error" class="notif-page__empty" role="alert">{{ $t('common.states.error') }}</p>
    <p v-else-if="!items.length" class="notif-page__empty">{{ unreadOnly ? $t('notifications.empty_unread') : $t('notifications.empty') }}</p>
    <ul v-else class="notif-list">
      <li v-for="item in items" :key="item.id" class="notif-list__item" :class="{ 'notif-list__item--unread': !item.isRead }">
        <NuxtLinkLocale :to="item.payload?.link || '/dashboard'" class="notif-list__link" @click="markRead(item)">
          <span class="notif-list__text">{{ text(item) }}</span>
          <time class="notif-list__time" :datetime="item.createdAt">{{ format.dateTime(item.createdAt) }}</time>
        </NuxtLinkLocale>
        <button v-if="!item.isRead" type="button" class="notif-list__read" @click="markRead(item)">{{ $t('notifications.mark_read') }}</button>
      </li>
    </ul>

    <nav v-if="totalPages > 1" class="pager" :aria-label="$t('common.pagination.label')">
      <button type="button" class="btn btn--outline btn--sm" :disabled="page <= 1" @click="page--">{{ $t('common.actions.previous') }}</button>
      <span>{{ $t('common.pagination.page_of', { page, total: totalPages }) }}</span>
      <button type="button" class="btn btn--outline btn--sm" :disabled="page >= totalPages" @click="page++">{{ $t('common.actions.next') }}</button>
    </nav>
    <p class="notif-page__note">{{ $t('notifications.retention') }}</p>
  </div>
</template>

<script setup lang="ts">
import type { AppNotification } from '~/composables/useNotifications'

definePageMeta({ layout: 'dashboard', titleKey: 'notifications.title' })
const { t } = useI18n()
useSeoMeta({ title: () => t('notifications.title') })
const format = useLocaleFormat()
const notifications = useNotifications()
const { text, unread } = notifications

const page = ref(1)
const unreadOnly = ref(false)
const { data, status, error, refresh } = await useFetch<{ data: AppNotification[], meta: { totalPages: number, unread: number } }>('/api/notifications', {
  query: computed(() => ({ page: page.value, limit: 20, ...(unreadOnly.value ? { unread: 'true' } : {}) })),
  watch: [page, unreadOnly],
})
const items = computed(() => data.value?.data ?? [])
const totalPages = computed(() => data.value?.meta.totalPages ?? 1)
watch(data, value => value && (unread.value = value.meta.unread), { immediate: true })

function setFilter(value: boolean) {
  unreadOnly.value = value
  page.value = 1
}

function markRead(item: AppNotification) {
  void notifications.markRead(item)
}

async function markAll() {
  await notifications.markAllRead()
  await refresh()
}
</script>

<style scoped>
.notif-page { display: flex; flex-direction: column; gap: var(--space-5); max-width: 760px; }
.notif-page__toolbar { display: flex; justify-content: space-between; align-items: center; gap: var(--space-3); flex-wrap: wrap; }
.notif-page__filters, .notif-page__actions { display: flex; gap: var(--space-2); align-items: center; flex-wrap: wrap; }
.notif-page__prefs { font-size: var(--text-sm); color: var(--green-700); text-decoration: underline; }
.chip { padding: var(--space-2) var(--space-4); border-radius: var(--radius-full); border: 1px solid var(--neutral-200); background: var(--neutral-0); font-size: var(--text-sm); cursor: pointer; }
.chip--on { background: var(--green-600); border-color: var(--green-600); color: #fff; }
.notif-page__empty { padding: var(--space-10); text-align: center; color: var(--neutral-600); background: var(--neutral-0); border-radius: var(--radius-xl); border: 1px dashed var(--neutral-200); }
.notif-list { list-style: none; margin: 0; padding: 0; background: var(--neutral-0); border: 1px solid var(--neutral-200); border-radius: var(--radius-xl); overflow: hidden; }
.notif-list__item { display: flex; align-items: center; gap: var(--space-3); padding: var(--space-4); border-bottom: 1px solid var(--neutral-100); }
.notif-list__item:last-child { border-bottom: none; }
.notif-list__item--unread { background: var(--green-50); }
.notif-list__link { flex: 1; display: flex; flex-direction: column; gap: 4px; color: var(--neutral-800); text-decoration: none; font-size: var(--text-sm); }
.notif-list__item--unread .notif-list__text { font-weight: 600; }
.notif-list__time { font-size: 12px; color: var(--neutral-500); }
.notif-list__read { font-size: 12px; color: var(--green-700); background: none; border: none; text-decoration: underline; cursor: pointer; white-space: nowrap; }
.pager { display: flex; align-items: center; justify-content: center; gap: var(--space-4); font-size: var(--text-sm); }
.notif-page__note { font-size: 12px; color: var(--neutral-500); }
</style>
