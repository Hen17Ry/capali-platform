<template>
  <section class="section pathways" aria-labelledby="pathways-title">
    <div class="container">
      <div class="pathways__header">
        <h2 id="pathways-title" class="section__title">{{ $t('pathways.title') }}</h2>
        <p class="section__description">{{ $t('pathways.intro') }}</p>
      </div>

      <ul class="pathways__grid">
        <li v-for="path in paths" :key="path.key" class="pathways__item">
          <h3 class="pathways__title">
            <span class="pathways__icon" aria-hidden="true">
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path v-for="d in path.icon" :key="d" :d="d" /></svg>
            </span>
            {{ $t(`pathways.${path.key}.title`) }}
          </h3>
          <p class="pathways__desc">{{ $t(`pathways.${path.key}.desc`) }}</p>
          <ul class="pathways__links">
            <li v-for="link in path.links" :key="link.label">
              <button v-if="link.action === 'donate'" type="button" class="pathways__link" @click="openDonation">
                {{ $t(link.label) }}
              </button>
              <a v-else-if="link.href" :href="link.href" class="pathways__link">{{ $t(link.label) }}</a>
              <NuxtLinkLocale v-else :to="link.to!" class="pathways__link">{{ $t(link.label) }}</NuxtLinkLocale>
            </li>
          </ul>
        </li>
      </ul>
    </div>
  </section>
</template>

<script setup lang="ts">
/**
 * « Par où commencer ? » : quatre situations (cahier des charges §2, profils membres) et, pour chacune, les services
 * réellement disponibles. Chaque lien mène à une page existante, filtrée quand c'est utile.
 */
interface PathLink { label: string, to?: string, href?: string, action?: 'donate' }

const contactEmail = useRuntimeConfig().public.contactEmail as string | undefined
const { open: openDonation } = useDonationModal()

// Pictogrammes au trait (tracés SVG), décoratifs.
const ICONS = {
  plane: ['M17.8 19.2 16 11l3.5-3.5C21 6 21.5 4 21 3c-1-.5-3 0-4.5 1.5L13 8 4.8 6.2c-.5-.1-.9.1-1.1.5l-.3.5c-.2.5-.1 1 .3 1.3L9 12l-2 3H4l-1 1 3 2 2 3 1-1v-3l3-2 3.5 5.3c.3.4.8.5 1.3.3l.5-.2c.4-.3.6-.7.5-1.2z'],
  home: ['m3 9 9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z', 'M9 22V12h6v10'],
  briefcase: ['M4 7h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2z', 'M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16'],
  heart: ['M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z'],
}

const paths: Array<{ key: string, icon: string[], links: PathLink[] }> = [
  {
    key: 'predeparture',
    icon: ICONS.plane,
    links: [
      { label: 'pathways.links.orientation', to: '/orientation' },
      { label: 'pathways.links.predeparture_guides', to: '/resources?level=predeparture' },
      { label: 'pathways.links.events', to: '/events' },
    ],
  },
  {
    key: 'newcomer',
    icon: ICONS.home,
    links: [
      { label: 'pathways.links.first_month_guides', to: '/resources?level=first_month' },
      { label: 'pathways.links.find_mentor', to: '/mentors' },
      { label: 'pathways.links.forum', to: '/forum' },
    ],
  },
  {
    key: 'installed',
    icon: ICONS.briefcase,
    links: [
      { label: 'pathways.links.jobs', to: '/resources?theme=emploi' },
      { label: 'pathways.links.forum_share', to: '/forum' },
      { label: 'pathways.links.become_mentor', to: '/auth/register?profil=mentor' },
    ],
  },
  {
    key: 'support',
    icon: ICONS.heart,
    links: [
      { label: 'pathways.links.become_mentor', to: '/auth/register?profil=mentor' },
      { label: 'pathways.links.donate', action: 'donate' },
      ...(contactEmail ? [{ label: 'pathways.links.partner', href: `mailto:${contactEmail}` }] : []),
    ],
  },
]
</script>

<style scoped>
.pathways {
  background: var(--color-surface);
}

.pathways__header {
  margin-bottom: var(--space-10);
}

.pathways__grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: var(--space-6);
}

.pathways__item {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  padding-top: var(--space-5);
  border-top: 3px solid var(--green-500);
}

.pathways__item:nth-child(2) { border-top-color: var(--gold-500); }
.pathways__item:nth-child(3) { border-top-color: var(--green-700); }
.pathways__item:nth-child(4) { border-top-color: var(--red-500); }

.pathways__title {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  font-family: var(--font-serif);
  font-size: var(--text-xl);
  color: var(--color-heading);
}

.pathways__icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 40px;
  height: 40px;
  border-radius: var(--radius-full);
  background: var(--green-50);
  color: var(--green-600);
  flex-shrink: 0;
}

.pathways__desc {
  color: var(--color-text-muted);
  font-size: var(--text-sm);
  line-height: 1.6;
}

.pathways__links {
  display: flex;
  flex-direction: column;
  margin-top: auto;
}

.pathways__link {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
  width: 100%;
  min-height: var(--control-height);
  padding: var(--space-2) 0;
  border-bottom: 1px solid var(--color-border);
  color: var(--color-link);
  font-weight: 600;
  font-size: var(--text-sm);
  text-align: left;
}

.pathways__link::after {
  content: '→';
  transition: transform var(--duration-fast) var(--ease-standard);
}

.pathways__link:hover {
  text-decoration: underline;
  text-underline-offset: 3px;
}

@media (prefers-reduced-motion: no-preference) {
  .pathways__link:hover::after {
    transform: translateX(3px);
  }
}

@media (max-width: 1024px) {
  .pathways__grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: var(--space-8) var(--space-6);
  }
}

@media (max-width: 600px) {
  .pathways__grid {
    grid-template-columns: 1fr;
  }
}
</style>
