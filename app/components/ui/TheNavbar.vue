<template>
  <header class="navbar" :class="{ 'on-dark': overlay && !isScrolled && !isMobileOpen, 'navbar--scrolled': isScrolled || !overlay, 'navbar--open': isMobileOpen }" @keydown.esc="closeMobile(true)">
    <div class="navbar__inner container container--wide">
      <!-- Logo -->
      <NuxtLinkLocale to="/" class="navbar__logo" :aria-label="$t('common.misc.home_aria')">
        <NuxtImg format="webp" src="/logo-192.png" alt="" width="48" height="48" />
        <span class="navbar__logo-text">CAP <span class="navbar__logo-highlight">ALI</span></span>
      </NuxtLinkLocale>

      <!-- Desktop Navigation -->
      <nav id="main-nav" class="navbar__nav" :class="{ 'navbar__nav--open': isMobileOpen }" :aria-label="$t('nav.main_label')">
        <ul class="navbar__links">
          <li v-for="link in links" :key="link.to">
            <NuxtLinkLocale
              :to="link.to"
              class="navbar__link"
              :class="{ 'navbar__link--active': isCurrent(link.to) }"
              :aria-current="isCurrent(link.to) ? 'page' : undefined"
              @click="closeMobile()"
            >
              {{ link.label }}
            </NuxtLinkLocale>
          </li>
        </ul>

        <div class="navbar__actions">
          <UiLanguageSwitcher class="navbar__lang" @changed="closeMobile()" />

          <!-- Donate Button -->
          <button type="button" class="btn btn--gold btn--sm" @click="openDonationModal">
            <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/></svg>
            {{ $t('nav.donate') }}
          </button>

          <!-- Auth Buttons -->
          <template v-if="isAuthenticated">
            <NuxtLinkLocale :to="isAdmin ? '/admin' : '/dashboard'" class="btn btn--primary btn--sm" @click="closeMobile()">
              {{ $t('nav.my_space') }}
            </NuxtLinkLocale>
          </template>
          <template v-else>
            <NuxtLinkLocale to="/auth/login" class="navbar__link navbar__link--auth" @click="closeMobile()">{{ $t('nav.login') }}</NuxtLinkLocale>
            <NuxtLinkLocale to="/auth/register" class="btn btn--primary btn--sm" @click="closeMobile()">{{ $t('nav.register') }}</NuxtLinkLocale>
          </template>
        </div>
      </nav>

      <!-- Mobile Hamburger -->
      <button
        ref="toggleButton"
        type="button"
        class="navbar__hamburger"
        :class="{ 'navbar__hamburger--open': isMobileOpen }"
        :aria-label="isMobileOpen ? $t('common.actions.close_menu') : $t('common.actions.open_menu')"
        :aria-expanded="isMobileOpen ? 'true' : 'false'"
        aria-controls="main-nav"
        @click="toggleMobile"
      >
        <span/>
        <span/>
        <span/>
      </button>
    </div>

    <!-- Mobile overlay -->
    <div v-if="isMobileOpen" class="navbar__overlay" @click="closeMobile()" />
  </header>
</template>

<script setup lang="ts">
/** overlay : barre transparente au-dessus de la photo de l'accueil, jusqu'au premier défilement. */
withDefaults(defineProps<{ overlay?: boolean }>(), { overlay: false })

const { t } = useI18n()
const route = useRoute()
/** Rubrique courante, fiches comprises (/mentors/… est dans « Mentorat ») et dans les deux langues (/en/mentors). */
const currentPath = computed(() => route.path.replace(/^\/en(?=\/|$)/, '') || '/')
const isCurrent = (path: string) => currentPath.value === path || currentPath.value.startsWith(`${path}/`)
// Vraies pages (et non des ancres de l'accueil) : le menu fonctionne depuis n'importe quelle page.
const links = computed(() => [
  { to: '/mentors', label: t('nav.mentorship') },
  { to: '/resources', label: t('nav.resources') },
  { to: '/events', label: t('nav.events') },
  { to: '/forum', label: t('nav.forum') },
  { to: '/orientation', label: t('nav.orientation') },
  { to: '/galleries', label: t('nav.gallery') },
])
const { isAuthenticated, isAdmin } = useAuth()
const isScrolled = ref(false)
const isMobileOpen = ref(false)
const toggleButton = ref<HTMLButtonElement | null>(null)

async function toggleMobile() {
  isMobileOpen.value = !isMobileOpen.value
  document.body.style.overflow = isMobileOpen.value ? 'hidden' : ''
  if (isMobileOpen.value) {
    // Menu ouvert : le focus va au premier lien (le menu n'est plus masqué une fois le rendu fait).
    await nextTick()
    document.querySelector<HTMLElement>('#main-nav a')?.focus()
  }
}

/** Ferme le menu mobile ; au clavier (Échap), le focus revient au bouton du menu. */
function closeMobile(returnFocus = false) {
  if (!isMobileOpen.value) return
  isMobileOpen.value = false
  document.body.style.overflow = ''
  if (returnFocus === true) toggleButton.value?.focus()
}

function openDonationModal() {
  closeMobile()
  useDonationModal().open()
}

const onScroll = () => {
  isScrolled.value = window.scrollY > 20
}
onMounted(() => {
  onScroll()
  window.addEventListener('scroll', onScroll, { passive: true })
})
onBeforeUnmount(() => window.removeEventListener('scroll', onScroll))
// Changement de page : le menu mobile se referme.
watch(() => route.fullPath, () => closeMobile())
</script>

<style scoped>
.navbar {
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  z-index: 1000;
  height: var(--navbar-height);
  /* Propriétés listées (et non « all ») : une « visibility » héritée et animée laisserait les liens du menu mobile
     masqués, donc hors d'atteinte au clavier, pendant l'ouverture. */
  transition: background-color var(--transition-base), box-shadow var(--transition-base), border-color var(--transition-base);
  background: transparent;
}

.navbar--scrolled,
.navbar--open {
  background: rgba(255, 255, 255, 0.95);
  backdrop-filter: blur(12px);
  box-shadow: var(--shadow-md);
}

.navbar__inner {
  display: flex;
  align-items: center;
  justify-content: space-between;
  height: 100%;
  gap: var(--space-8);
}

/* Logo */
.navbar__logo {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  z-index: 1001;
  flex-shrink: 0;
}

.navbar__logo img {
  width: 48px;
  height: 48px;
  border-radius: var(--radius-full);
  transition: transform var(--transition-spring);
}



.navbar__logo-text {
  font-family: var(--font-serif);
  font-size: var(--text-xl);
  font-weight: 700;
  color: var(--neutral-0);
  transition: color var(--transition-base);
}

.navbar--scrolled .navbar__logo-text,
.navbar--open .navbar__logo-text {
  color: var(--neutral-900);
}

.navbar__logo-highlight {
  color: var(--color-accent);
}

/* Sur fond blanc, l'or de la marque est trop clair pour du texte (contraste 2,4:1) : teinte foncée (4,6:1). */
.navbar--scrolled .navbar__logo-highlight,
.navbar--open .navbar__logo-highlight {
  color: var(--gold-700);
}

/* Navigation */
.navbar__nav {
  display: flex;
  align-items: center;
  gap: var(--space-4);
  flex: 1;
  justify-content: flex-end;
}

.navbar__links {
  display: flex;
  align-items: center;
  gap: var(--space-1);
}

.navbar__link {
  padding: var(--space-2) var(--space-2);
  white-space: nowrap;
  font-size: var(--text-sm);
  font-weight: 500;
  color: rgba(255, 255, 255, 0.85);
  border-radius: var(--radius-md);
  transition: color var(--transition-fast), background-color var(--transition-fast);
  position: relative;
}

.navbar--scrolled .navbar__link {
  color: var(--neutral-600);
}

.navbar__link:hover {
  color: var(--neutral-0);
  background: rgba(255, 255, 255, 0.1);
}

.navbar--scrolled .navbar__link:hover {
  color: var(--color-primary);
  background: var(--green-50);
}

/* Page courante (aria-current="page" posé par NuxtLink) */
.navbar__link--active {
  color: var(--neutral-0);
  font-weight: 600;
}

.navbar--scrolled .navbar__link--active {
  color: var(--color-primary);
  background: var(--green-50);
}

.navbar__link--auth {
  font-weight: 600;
}

/* Language Switcher */
.navbar__lang {
  display: flex;
  align-items: center;
  gap: 2px;
  background: rgba(255, 255, 255, 0.12);
  border-radius: var(--radius-full);
  padding: 2px;
}

.navbar--scrolled .navbar__lang {
  background: var(--neutral-100);
}

.navbar__lang-btn {
  padding: var(--space-1) var(--space-3);
  font-size: var(--text-xs);
  font-weight: 600;
  color: rgba(255, 255, 255, 0.7);
  border-radius: var(--radius-full);
  transition: color var(--transition-fast), background-color var(--transition-fast);
}

.navbar--scrolled .navbar__lang-btn {
  color: var(--neutral-500);
}

.navbar__lang-btn--active {
  background: var(--neutral-0);
  color: var(--color-primary) !important;
  box-shadow: var(--shadow-sm);
}

.navbar--scrolled .navbar__lang-btn--active {
  background: var(--color-primary);
  color: var(--neutral-0) !important;
}

/* Actions */
.navbar__actions > * {
  white-space: nowrap;
}

.navbar__actions {
  display: flex;
  align-items: center;
  gap: var(--space-3);
}

/* Hamburger */
.navbar__hamburger {
  display: none;
  flex-direction: column;
  justify-content: center;
  align-items: center;
  gap: 5px;
  z-index: 1001;
  width: var(--control-height);
  height: var(--control-height);
  border-radius: var(--radius-md);
}

.navbar__hamburger span {
  display: block;
  width: 24px;
  height: 2px;
  background: var(--neutral-0);
  transition: transform var(--transition-base), opacity var(--transition-base), background-color var(--transition-base);
  border-radius: 2px;
}

.navbar--scrolled .navbar__hamburger span {
  background: var(--neutral-800);
}

.navbar__hamburger--open span:nth-child(1) {
  transform: rotate(45deg) translate(5px, 5px);
  background: var(--neutral-800) !important;
}

.navbar__hamburger--open span:nth-child(2) {
  opacity: 0;
}

.navbar__hamburger--open span:nth-child(3) {
  transform: rotate(-45deg) translate(5px, -5px);
  background: var(--neutral-800) !important;
}

.navbar__overlay {
  position: fixed;
  inset: 0;
  background: rgba(0, 0, 0, 0.4);
  z-index: 999;
}

/* --- Mobile --- */
/* Menu complet à partir de 1 240 px (en dessous, les liens passaient sur deux lignes) ; menu en tiroir sinon. */
@media (max-width: 1240px) {
  .navbar__hamburger {
    display: flex;
  }

  /* Menu fermé : masqué (visibility) et non seulement décalé, pour sortir ses liens de l'ordre de tabulation. */
  .navbar__nav {
    visibility: hidden;
    position: fixed;
    top: 0;
    right: -100%;
    width: 85%;
    max-width: 380px;
    height: 100vh;
    background: var(--neutral-0);
    flex-direction: column;
    align-items: flex-start;
    justify-content: flex-start;
    padding: calc(var(--navbar-height) + var(--space-8)) var(--space-8) var(--space-8);
    gap: var(--space-6);
    transition: right var(--duration-base) var(--ease-standard), visibility 0s linear var(--duration-base);
    z-index: 1000;
    box-shadow: var(--shadow-2xl);
    overflow-y: auto;
  }

  .navbar__nav--open {
    right: 0;
    visibility: visible;
    transition: right var(--duration-base) var(--ease-standard), visibility 0s;
  }

  .navbar__links {
    flex-direction: column;
    align-items: flex-start;
    width: 100%;
    gap: 0;
  }

  .navbar__link {
    color: var(--neutral-700) !important;
    font-size: var(--text-base);
    padding: var(--space-3) var(--space-4);
    width: 100%;
    border-radius: var(--radius-lg);
  }

  .navbar__link:hover {
    background: var(--green-50) !important;
    color: var(--color-primary) !important;
  }

  .navbar__actions {
    flex-direction: column;
    align-items: stretch;
    width: 100%;
    gap: var(--space-3);
    padding-top: var(--space-4);
    border-top: 1px solid var(--neutral-200);
  }

  .navbar__actions .btn {
    justify-content: center;
  }

  .navbar__lang {
    align-self: flex-start;
    background: var(--neutral-100);
  }

  .navbar__lang-btn {
    color: var(--neutral-500);
  }
}
</style>
