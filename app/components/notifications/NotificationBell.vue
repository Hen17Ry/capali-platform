<template>
  <div ref="root" class="bell">
    <button
      type="button"
      class="bell__button"
      :aria-expanded="open"
      aria-controls="notification-panel"
      :aria-label="unread ? $t('notifications.bell_unread', { n: unread }, unread) : $t('notifications.bell')"
      @click="toggle"
    >
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" /><path d="M13.73 21a2 2 0 0 1-3.46 0" /></svg>
      <span v-if="unread" class="bell__badge" aria-hidden="true">{{ unread > 99 ? '99+' : unread }}</span>
    </button>

    <div v-if="open" id="notification-panel" class="bell__panel" role="region" :aria-label="$t('notifications.title')">
      <div class="bell__head">
        <h2 class="bell__title">{{ $t('notifications.title') }}</h2>
        <button v-if="unread" type="button" class="bell__link" @click="markAllRead">{{ $t('notifications.mark_all') }}</button>
      </div>
      <p v-if="!latest.length" class="bell__empty">{{ $t('notifications.empty') }}</p>
      <ul v-else class="bell__list">
        <li v-for="item in latest" :key="item.id">
          <NuxtLinkLocale :to="item.payload?.link || '/dashboard/notifications'" class="bell__item" :class="{ 'bell__item--unread': !item.isRead }" @click="openItem(item)">
            <span class="bell__text">{{ text(item) }}</span>
            <span class="bell__time">{{ format.relative(item.createdAt) }}<span v-if="!item.isRead" class="sr-only"> · {{ $t('notifications.unread') }}</span></span>
          </NuxtLinkLocale>
        </li>
      </ul>
      <NuxtLinkLocale to="/dashboard/notifications" class="bell__all" @click="open = false">{{ $t('notifications.see_all') }}</NuxtLinkLocale>
    </div>
  </div>
</template>

<script setup lang="ts">
import type { AppNotification } from '~/composables/useNotifications'

/** Cloche de notifications : badge des non lues, dernières notifications, fermeture par Échap ou clic extérieur. */
const { unread, latest, loaded, refresh, markRead, markAllRead, text } = useNotifications()
const format = useLocaleFormat()
const open = ref(false)
const root = ref<HTMLElement | null>(null)

async function toggle() {
  open.value = !open.value
  if (open.value) await refresh()
}

function openItem(item: AppNotification) {
  void markRead(item)
  open.value = false
}

function onDocument(event: Event) {
  if (open.value && root.value && !root.value.contains(event.target as Node)) open.value = false
}
function onKey(event: KeyboardEvent) {
  if (event.key === 'Escape') open.value = false
}

onMounted(() => {
  if (!loaded.value) void refresh()
  document.addEventListener('click', onDocument)
  document.addEventListener('keydown', onKey)
})
onBeforeUnmount(() => {
  document.removeEventListener('click', onDocument)
  document.removeEventListener('keydown', onKey)
})
</script>

<style scoped>
.bell { position: relative; }
.bell__button { position: relative; display: inline-flex; align-items: center; justify-content: center; width: 40px; height: 40px; border-radius: var(--radius-full); color: var(--neutral-700); background: none; border: none; cursor: pointer; }
.bell__button:hover { background: var(--neutral-100); }
.bell__button:focus-visible { outline: 3px solid var(--green-400); outline-offset: 2px; }
.bell__badge { position: absolute; top: 2px; right: 0; min-width: 18px; height: 18px; padding: 0 4px; border-radius: 9px; background: var(--red-600); color: #fff; font-size: 11px; font-weight: 700; display: flex; align-items: center; justify-content: center; }
.bell__panel { position: absolute; right: 0; top: calc(100% + 8px); width: min(360px, calc(100vw - 24px)); background: var(--neutral-0); border: 1px solid var(--neutral-200); border-radius: var(--radius-xl); box-shadow: 0 12px 32px rgba(0,0,0,0.12); z-index: 60; overflow: hidden; }
.bell__head { display: flex; align-items: center; justify-content: space-between; padding: var(--space-3) var(--space-4); border-bottom: 1px solid var(--neutral-100); }
.bell__title { font-size: var(--text-sm); font-weight: 700; color: var(--neutral-900); }
.bell__link { font-size: 12px; color: var(--green-700); background: none; border: none; cursor: pointer; text-decoration: underline; }
.bell__empty { padding: var(--space-6) var(--space-4); font-size: var(--text-sm); color: var(--neutral-600); text-align: center; }
.bell__list { list-style: none; margin: 0; padding: 0; max-height: 360px; overflow-y: auto; }
.bell__item { display: flex; flex-direction: column; gap: 2px; padding: var(--space-3) var(--space-4); font-size: var(--text-sm); color: var(--neutral-700); text-decoration: none; border-bottom: 1px solid var(--neutral-50); }
.bell__item:hover, .bell__item:focus-visible { background: var(--neutral-50); }
.bell__item--unread { background: var(--green-50); color: var(--neutral-900); font-weight: 500; }
.bell__time { font-size: 11px; color: var(--neutral-500); }
.bell__all { display: block; padding: var(--space-3); text-align: center; font-size: var(--text-sm); color: var(--green-700); font-weight: 600; border-top: 1px solid var(--neutral-100); }
.sr-only { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip: rect(0,0,0,0); border: 0; }
</style>
