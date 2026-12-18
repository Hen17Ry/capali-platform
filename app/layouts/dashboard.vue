<template>
  <div class="dashboard-layout">
    <!-- Fond du menu mobile -->
    <div v-if="menuOpen" class="sidebar-backdrop" aria-hidden="true" @click="menuOpen = false" />

    <!-- Sidebar (tiroir sous 900 px) -->
    <aside id="dashboard-menu" class="dashboard-sidebar" :class="{ 'is-open': menuOpen }" :aria-label="$t('common.layout.member_menu')">
      <div class="sidebar-header">
        <NuxtLinkLocale to="/" :aria-label="$t('common.home_link')">
          <img src="/logo-192.png" alt="" width="48" height="48">
        </NuxtLinkLocale>
        <div class="brand-text">CAP <strong>ALI</strong></div>
        <button ref="closeButton" type="button" class="menu-close" :aria-label="$t('common.actions.close_menu')" @click="menuOpen = false">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" /></svg>
        </button>
      </div>
      
      <nav class="sidebar-nav">
        <NuxtLinkLocale to="/dashboard" class="nav-item nav-item--home">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/></svg>
          {{ $t('common.layout.home') }}
        </NuxtLinkLocale>
        <NuxtLinkLocale to="/dashboard/profile" class="nav-item">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>
          {{ $t('common.layout.profile') }}
        </NuxtLinkLocale>
        <NuxtLinkLocale v-if="user?.status !== 'mentor'" to="/dashboard/requests" class="nav-item">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M22 2 11 13" /><path d="M22 2 15 22l-4-9-9-4 20-7z" /></svg>
          {{ $t('common.layout.requests') }}
        </NuxtLinkLocale>
        <NuxtLinkLocale v-if="user?.status !== 'mentor'" to="/dashboard/mentors" class="nav-item">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="11" cy="11" r="8" /><line x1="21" y1="21" x2="16.65" y2="16.65" /></svg>
          {{ $t('common.layout.find_mentor') }}
        </NuxtLinkLocale>
        <!-- Mentors specific links -->
        <template v-if="user?.status === 'mentor'">
          <NuxtLinkLocale to="/dashboard/mentorship" class="nav-item">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>
            {{ $t('common.layout.mentees') }}
          </NuxtLinkLocale>
        </template>
        <NuxtLinkLocale to="/dashboard/messages" class="nav-item">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"/></svg>
          {{ $t('common.layout.messages') }}
          <span v-if="unreadMessagesCount > 0" class="unread-badge">{{ unreadMessagesCount }}<span class="sr-only"> {{ $t('common.layout.unread') }}</span></span>
        </NuxtLinkLocale>
        <NuxtLinkLocale to="/dashboard/notifications" class="nav-item">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" /><path d="M13.73 21a2 2 0 0 1-3.46 0" /></svg>
          {{ $t('common.layout.notifications') }}
          <span v-if="unreadNotifications > 0" class="unread-badge">{{ unreadNotifications }}<span class="sr-only"> {{ $t('common.layout.unread') }}</span></span>
        </NuxtLinkLocale>

        <!-- Retour vers les espaces publics de la communauté, sans repasser par l'accueil -->
        <p class="nav-section-label">{{ $t('common.layout.community') }}</p>
        <NuxtLinkLocale to="/resources" class="nav-item">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z" /><path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z" /></svg>
          {{ $t('common.layout.resources') }}
        </NuxtLinkLocale>
        <NuxtLinkLocale to="/forum" class="nav-item">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M17 8h2a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2h-2v4l-4-4H9a2 2 0 0 1-2-2v-1" /><path d="M15 4H5a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2h2v4l4-4h4a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2z" /></svg>
          {{ $t('common.layout.forum') }}
        </NuxtLinkLocale>
        <NuxtLinkLocale to="/events" class="nav-item">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="3" y="4" width="18" height="18" rx="2" ry="2" /><line x1="16" y1="2" x2="16" y2="6" /><line x1="8" y1="2" x2="8" y2="6" /><line x1="3" y1="10" x2="21" y2="10" /></svg>
          {{ $t('common.layout.events') }}
        </NuxtLinkLocale>
      </nav>

      <div class="sidebar-footer">
        <button type="button" class="nav-item nav-item--logout" @click="handleLogout">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/></svg>
          {{ $t('common.layout.logout') }}
        </button>
      </div>
    </aside>

    <!-- Main Content -->
    <main id="main" class="dashboard-main">
      <header class="dashboard-header">
        <button
          type="button"
          class="menu-toggle"
          aria-controls="dashboard-menu"
          :aria-expanded="menuOpen"
          :aria-label="$t('common.actions.open_menu')"
          @click="menuOpen = true"
        >
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><line x1="3" y1="6" x2="21" y2="6" /><line x1="3" y1="12" x2="21" y2="12" /><line x1="3" y1="18" x2="21" y2="18" /></svg>
          <span v-if="unreadMessagesCount > 0" class="menu-toggle__dot" />
        </button>
        <h1 class="header-title">{{ pageTitle }}</h1>
        <div class="header-user">
          <UiLanguageSwitcher class="header-lang" />
          <NotificationsNotificationBell />
          <div class="user-info">
            <span class="user-name">{{ user?.name }}</span>
            <span class="user-role">{{ user?.status === 'mentor' ? $t('common.layout.role_mentor') : $t('common.layout.role_member') }}</span>
          </div>
          <UiUserAvatar :src="user?.avatarUrl" :name="user?.name" :size="40" decorative />
        </div>
      </header>

      <div class="dashboard-content">
        <AccountEmailVerificationBanner />
        <slot />
      </div>
    </main>
  </div>
</template>

<script setup lang="ts">
const { user, logout } = useAuth()
const { connect, unreadMessagesCount } = useWebsocket()
const { unread: unreadNotifications } = useNotifications()
const route = useRoute()
const { t } = useI18n()
// Titre de la page (definePageMeta : titleKey traduit, ou ancien titre fixe), espace privé jamais indexé.
const pageTitle = computed(() => (route.meta.titleKey ? t(route.meta.titleKey) : route.meta.title) || t('common.layout.my_space'))
useSeoMeta({ title: () => pageTitle.value, robots: 'noindex, nofollow' })

// Menu mobile : fermé à chaque navigation et avec la touche Échap.
const menuOpen = ref(false)
const closeButton = ref<HTMLButtonElement | null>(null)
watch(() => route.fullPath, () => { menuOpen.value = false })
watch(menuOpen, (open) => { if (open) nextTick(() => closeButton.value?.focus()) })
function onKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape') menuOpen.value = false
}

onMounted(() => {
  connect()
  window.addEventListener('keydown', onKeydown)
})
onBeforeUnmount(() => window.removeEventListener('keydown', onKeydown))

async function handleLogout() {
  await logout()
}
</script>

<style scoped>
.dashboard-layout {
  display: flex;
  min-height: 100vh;
  background: var(--neutral-50);
}

.dashboard-sidebar {
  width: 260px;
  background: white;
  border-right: 1px solid var(--neutral-200);
  display: flex;
  flex-direction: column;
  position: sticky;
  top: 0;
  height: 100vh;
}

.sidebar-header {
  padding: var(--space-6);
  display: flex;
  align-items: center;
  gap: var(--space-3);
  border-bottom: 1px solid var(--neutral-100);
}

.sidebar-header img {
  border-radius: var(--radius-full);
}

.brand-text {
  font-family: var(--font-serif);
  font-size: var(--text-xl);
  font-weight: 700;
  color: var(--neutral-900);
}
.brand-text strong {
  color: var(--green-600);
}

.sidebar-nav {
  padding: var(--space-6) var(--space-4);
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
  overflow-y: auto;
}

.nav-item {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  padding: var(--space-3) var(--space-4);
  border-radius: var(--radius-lg);
  color: var(--neutral-600);
  font-size: var(--text-sm);
  font-weight: 500;
  text-decoration: none;
  transition: color 0.2s, background-color 0.2s; /* pas « all » : la visibilité héritée du menu mobile ne doit pas être animée */
  background: transparent;
  border: none;
  width: 100%;
  cursor: pointer;
}

.nav-item:hover {
  background: var(--neutral-100);
  color: var(--neutral-900);
}

.nav-item.router-link-exact-active,
.nav-item.router-link-active:not(.nav-item--home) {
  background: var(--green-50);
  color: var(--green-700);
  font-weight: 600;
}
.nav-item--home.router-link-exact-active {
  background: var(--green-50);
  color: var(--green-700);
}

.nav-section-label {
  margin: var(--space-4) var(--space-4) 0;
  font-size: var(--text-xs);
  font-weight: 600;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: var(--neutral-500);
}

.sidebar-footer {
  padding: var(--space-4);
  border-top: 1px solid var(--neutral-100);
}

.nav-item--logout {
  color: var(--red-500);
}
.nav-item--logout:hover {
  background: var(--red-50);
  color: var(--red-600);
}

.unread-badge {
  background: var(--red-500);
  color: white;
  font-size: 11px;
  font-weight: 700;
  padding: 2px 6px;
  border-radius: 10px;
  margin-left: auto;
}

.dashboard-main {
  flex: 1;
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.dashboard-header {
  height: 72px;
  background: white;
  border-bottom: 1px solid var(--neutral-200);
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0 var(--space-8);
  position: sticky;
  top: 0;
  z-index: 10;
}

.header-title {
  font-size: var(--text-lg);
  font-weight: 600;
  color: var(--neutral-900);
}

.header-user {
  display: flex;
  align-items: center;
  gap: var(--space-3);
}

.user-info {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
}

.user-name {
  font-size: var(--text-sm);
  font-weight: 600;
  color: var(--neutral-900);
}

.user-role {
  font-size: 11px;
  color: var(--neutral-500);
  text-transform: uppercase;
  letter-spacing: 0.05em;
}

.user-avatar {
  width: 40px;
  height: 40px;
  border-radius: 50%;
  object-fit: cover;
  border: 2px solid var(--neutral-100);
}

.user-avatar--placeholder {
  background: var(--green-100);
  color: var(--green-700);
  display: flex;
  align-items: center;
  justify-content: center;
  font-weight: 700;
  font-size: var(--text-lg);
  text-transform: uppercase;
}

.dashboard-content {
  padding: var(--space-8);
  flex: 1;
  max-width: 1200px;
  width: 100%;
  margin: 0 auto;
}

.menu-toggle {
  display: none;
  position: relative;
  align-items: center;
  justify-content: center;
  width: 44px;
  height: 44px;
  margin-left: calc(-1 * var(--space-2));
  border: none;
  border-radius: var(--radius-lg);
  background: transparent;
  color: var(--neutral-700);
  cursor: pointer;
}
.menu-toggle:hover { background: var(--neutral-100); }
.menu-toggle__dot { position: absolute; top: 10px; right: 10px; width: 8px; height: 8px; border-radius: 50%; background: var(--red-500); }
.sidebar-backdrop { display: none; }
.menu-close { display: none; margin-left: auto; width: 40px; height: 40px; align-items: center; justify-content: center; border: none; border-radius: var(--radius-lg); background: transparent; color: var(--neutral-600); cursor: pointer; }
.menu-close:hover { background: var(--neutral-100); }

@media (max-width: 900px) {
  .dashboard-sidebar {
    position: fixed;
    inset: 0 auto 0 0;
    z-index: 50;
    width: min(280px, 85vw);
    transform: translateX(-100%);
    visibility: hidden;
    transition: transform var(--transition-base), visibility 0s linear 300ms;
    box-shadow: var(--shadow-xl);
  }
  .dashboard-sidebar.is-open {
    transform: translateX(0);
    visibility: visible;
    transition: transform var(--transition-base);
  }
  .sidebar-backdrop { display: block; position: fixed; inset: 0; z-index: 40; background: rgba(0, 0, 0, 0.4); }
  .menu-toggle, .menu-close { display: inline-flex; }
  .dashboard-header { height: 60px; padding: 0 var(--space-4); gap: var(--space-2); }
  .header-title { flex: 1; font-size: var(--text-base); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .user-info { display: none; }
  .user-avatar { width: 36px; height: 36px; }
  .dashboard-content { padding: var(--space-4); }
}

@media (prefers-reduced-motion: reduce) {
  .dashboard-sidebar, .dashboard-sidebar.is-open { transition: none; }
}
</style>
