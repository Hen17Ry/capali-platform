<template>
  <section id="resources" class="section resources" aria-labelledby="resources-title">
    <div class="container">
      <div class="resources__header">
        <span class="section__overtitle">{{ $t('resources.overtitle') }}</span>
        <h2 id="resources-title" class="section__title">{{ $t('resources.title') }}</h2>
        <p class="section__description">{{ $t('resources.description') }}</p>
      </div>

      <nav :aria-label="$t('resources.themes_label')">
        <ul class="resources__themes">
          <li v-for="theme in THEMES" :key="theme.code">
            <NuxtLinkLocale :to="`/resources?theme=${theme.code}`" class="resources__theme">
              <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path v-for="d in theme.icon" :key="d" :d="d" /></svg>
              {{ themeLabel(theme.code) }}
            </NuxtLinkLocale>
          </li>
        </ul>
      </nav>

      <div v-if="resourcesList.length" class="resources__latest">
        <h3 class="resources__latest-title">{{ $t('resources.latest') }}</h3>
        <ul class="resources__grid">
          <li v-for="resource in resourcesList" :key="resource.id" class="resource-card">
            <p class="resource-card__meta">
              {{ themeLabel(resource.theme) }} · {{ resourceLevelLabel(resource.targetLevel) }} · {{ resourceTypeLabel(resource.type) }}
            </p>
            <h4 class="resource-card__title">
              <NuxtLinkLocale :to="`/resources/${resource.id}`" class="resource-card__link">{{ resource.title }}</NuxtLinkLocale>
            </h4>
            <p v-if="resource.excerpt" class="resource-card__excerpt">{{ resource.excerpt }}</p>
          </li>
        </ul>
        <NuxtLinkLocale to="/resources" class="link resources__more">{{ $t('resources.all') }}</NuxtLinkLocale>
      </div>
      <p v-else class="resources__empty">{{ $t('resources.empty') }}</p>
    </div>
  </section>
</template>

<script setup lang="ts">
/** Ressources : accès direct par thème (liens filtrés) et les trois derniers guides publiés. */
interface HomeResource { id: string, title: string, excerpt: string | null, theme: string, targetLevel: string, type: string }

const { themeLabel, resourceLevelLabel, resourceTypeLabel } = useLabels()
const { data: response } = await useFetch<{ data: HomeResource[] }>('/api/resources', { key: 'home-resources', query: { perPage: 3 } })
const resourcesList = computed(() => response.value?.data?.slice(0, 3) ?? [])

// Pictogrammes au trait (décoratifs) ; libellés : common.themes.
const THEMES = [
  { code: 'logement', icon: ['m3 9 9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z', 'M9 22V12h6v10'] },
  { code: 'banque', icon: ['M12 1v22', 'M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6'] },
  { code: 'etudes', icon: ['M22 10v6M2 10l10-5 10 5-10 5z', 'M6 12v5c0 2 3 3 6 3s6-1 6-3v-5'] },
  { code: 'emploi', icon: ['M4 7h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2z', 'M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16'] },
  { code: 'vie_quotidienne', icon: ['M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20z', 'M12 6v6l4 2'] },
  { code: 'sante', icon: ['M22 12h-4l-3 9L9 3l-3 9H2'] },
  { code: 'orientation', icon: ['M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20z', 'm16.24 7.76-2.12 6.36-6.36 2.12 2.12-6.36z'] },
  { code: 'droits', icon: ['M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z'] },
]
</script>

<style scoped>
.resources {
  background: var(--color-surface-muted);
}

.resources__header {
  margin-bottom: var(--space-8);
}

.resources__themes {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: var(--space-3);
}

.resources__theme {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  min-height: 56px;
  padding: var(--space-3) var(--space-4);
  border-radius: var(--radius-lg);
  background: var(--color-surface);
  border: 1px solid var(--color-border);
  color: var(--color-heading);
  font-weight: 600;
  font-size: var(--text-sm);
  transition: border-color var(--duration-fast) var(--ease-standard), background-color var(--duration-fast) var(--ease-standard);
}

.resources__theme svg {
  color: var(--green-600);
  flex-shrink: 0;
}

.resources__theme:hover {
  border-color: var(--green-500);
  background: var(--green-50);
}

.resources__latest {
  margin-top: var(--space-12);
}

.resources__latest-title {
  font-family: var(--font-serif);
  font-size: var(--text-xl);
  color: var(--color-heading);
  margin-bottom: var(--space-5);
}

.resources__grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: var(--space-5);
}

.resource-card {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  padding: var(--space-5);
  background: var(--color-surface);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-lg);
  transition: border-color var(--duration-fast) var(--ease-standard), box-shadow var(--duration-fast) var(--ease-standard);
}

.resource-card:hover {
  border-color: var(--green-200);
  box-shadow: var(--shadow-md);
}

.resource-card__meta {
  font-size: var(--text-xs);
  font-weight: 600;
  color: var(--green-700);
}

.resource-card__title {
  font-family: var(--font-serif);
  font-size: var(--text-lg);
  line-height: 1.3;
  color: var(--color-heading);
}

/* Toute la carte est cliquable, le lien reste le titre (un seul arrêt au clavier). */
.resource-card__link::after {
  content: '';
  position: absolute;
  inset: 0;
  border-radius: inherit;
}

.resource-card__link:focus-visible {
  outline: none;
}

.resource-card:has(.resource-card__link:focus-visible) {
  outline: var(--focus-ring);
  outline-offset: 2px;
}

.resource-card__excerpt {
  color: var(--color-text-muted);
  font-size: var(--text-sm);
  line-height: 1.6;
  display: -webkit-box;
  -webkit-line-clamp: 3;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.resources__more {
  display: inline-block;
  margin-top: var(--space-6);
}

.resources__empty {
  margin-top: var(--space-8);
  color: var(--color-text-muted);
}

@media (max-width: 900px) {
  .resources__grid {
    grid-template-columns: 1fr;
  }
}

@media (max-width: 768px) {
  .resources__themes {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
</style>
