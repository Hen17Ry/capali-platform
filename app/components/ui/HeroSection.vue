<template>
  <section id="hero" class="hero on-dark">
    <div class="hero__bg">
      <NuxtImg format="webp" src="/hero-community.jpg" alt="" aria-hidden="true" sizes="100vw lg:1024px" preload fetchpriority="high" />
      <div class="hero__overlay" />
    </div>

    <div class="hero__content container">
      <div class="hero__text">
        <p class="hero__tagline">{{ $t('hero.tagline') }}</p>

        <h1 class="hero__title">
          {{ $t('hero.title_line1') }}
          <span class="hero__highlight">{{ $t('hero.title_highlight') }}</span>
          <br>{{ $t('hero.title_line2') }}
        </h1>

        <p class="hero__subtitle">{{ $t('hero.subtitle') }}</p>

        <div class="hero__cta">
          <NuxtLinkLocale to="/auth/register" class="btn btn--white btn--lg">
            {{ $t('hero.cta_join') }}
          </NuxtLinkLocale>
          <NuxtLinkLocale to="/orientation" class="btn btn--outline-white btn--lg">
            {{ $t('hero.cta_orientation') }}
          </NuxtLinkLocale>
        </div>
        <p class="hero__cta-note">{{ $t('hero.cta_note') }}</p>
      </div>

      <!-- Chiffres réels publiés (seuil de 10, server/api/public/stats.get.ts), complétés par des faits sur le service. -->
      <dl class="hero__stats" :aria-label="$t('hero.stats_label')">
        <div v-for="item in heroItems" :key="item.label" class="hero__stat">
          <dt class="hero__stat-label">{{ item.label }}</dt>
          <dd class="hero__stat-number">{{ item.value }}</dd>
        </div>
      </dl>
    </div>
  </section>
</template>

<script setup lang="ts">
const { t } = useI18n()
const format = useLocaleFormat()
const { data: stats } = await usePublicStats()

/** Quatre repères : d'abord les chiffres réellement publiés, puis des faits vérifiables sur le service. */
const heroItems = computed(() => {
  const figures = [
    { value: stats.value?.members, label: t('hero.stat_members') },
    { value: stats.value?.mentors, label: t('hero.stat_mentors') },
    { value: stats.value?.resources, label: t('hero.stat_resources') },
  ].filter((item): item is { value: number, label: string } => typeof item.value === 'number')
    .map(item => ({ value: format.number(item.value), label: item.label }))
  const facts = [
    { value: t('hero.facts.free'), label: t('hero.facts.free_label') },
    { value: t('hero.facts.mentors'), label: t('hero.facts.mentors_label') },
    { value: t('hero.facts.themes'), label: t('hero.facts.themes_label') },
    { value: t('hero.facts.languages'), label: t('hero.facts.languages_label') },
  ]
  return [...figures, ...facts].slice(0, 4)
})
</script>

<style scoped>
/* Accueil : photo de la communauté sous un voile vert (identité CAP ALI). Aucun contenu masqué au chargement :
   le titre est l'élément le plus grand de la page (LCP) et s'affiche dès le HTML. */
.hero {
  position: relative;
  min-height: min(100svh, 860px);
  display: flex;
  align-items: center;
  overflow: hidden;
}

.hero__bg {
  position: absolute;
  inset: 0;
  z-index: 0;
}

.hero__bg img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  object-position: center 30%;
}

.hero__overlay {
  position: absolute;
  inset: 0;
  background: linear-gradient(110deg, rgba(10, 46, 24, 0.94) 0%, rgba(19, 79, 43, 0.88) 55%, rgba(19, 79, 43, 0.72) 100%);
}

.hero__content {
  position: relative;
  z-index: 2;
  padding-top: calc(var(--navbar-height) + var(--space-12));
  padding-bottom: var(--space-12);
}

.hero__text {
  max-width: 680px;
}

.hero__tagline {
  font-size: var(--text-sm);
  font-weight: 600;
  color: var(--gold-300);
  letter-spacing: 0.04em;
  margin-bottom: var(--space-4);
}

.hero__title {
  font-family: var(--font-serif);
  font-size: clamp(2.1rem, 5.5vw, 3.6rem);
  font-weight: 700;
  color: var(--neutral-0);
  line-height: 1.1;
  margin-bottom: var(--space-5);
}

.hero__highlight {
  color: var(--gold-300);
  font-style: italic;
}

.hero__subtitle {
  font-size: var(--text-lg);
  color: rgba(255, 255, 255, 0.92);
  line-height: 1.65;
  max-width: 580px;
  margin-bottom: var(--space-8);
}

.hero__cta {
  display: flex;
  gap: var(--space-3);
  flex-wrap: wrap;
}

.hero__cta-note {
  margin-top: var(--space-3);
  font-size: var(--text-sm);
  color: rgba(255, 255, 255, 0.88);
}

.hero__stats {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  margin-top: var(--space-12);
  border-top: 1px solid rgba(255, 255, 255, 0.22);
  padding-top: var(--space-6);
  gap: var(--space-6);
  max-width: 920px;
}

.hero__stat {
  /* Libellé (dt) avant la valeur (dd) pour les lecteurs d'écran ; la valeur reste affichée au-dessus, alignée en haut
     d'une colonne à l'autre même si un libellé passe sur deux lignes. */
  display: grid;
  grid-template-rows: auto auto;
  align-content: start;
  gap: 2px;
}

.hero__stat dt {
  grid-row: 2;
}

.hero__stat dd {
  grid-row: 1;
  margin: 0;
}

.hero__stat-number {
  font-family: var(--font-serif);
  font-variant-numeric: lining-nums tabular-nums; /* chiffres de la hauteur des capitales (Playfair : elzéviriens par défaut) */
  line-height: 1.2;
  font-size: var(--text-2xl);
  font-weight: 700;
  color: var(--neutral-0);
}

.hero__stat-label {
  font-size: var(--text-sm);
  color: rgba(255, 255, 255, 0.85);
  line-height: 1.4;
}

@media (max-width: 768px) {
  .hero__subtitle {
    font-size: var(--text-base);
  }

  .hero__stats {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    margin-top: var(--space-8);
  }

  .hero__content {
    padding-top: calc(var(--navbar-height) + var(--space-8));
  }
}

@media (max-width: 480px) {
  .hero__cta .btn {
    width: 100%;
  }
}
</style>
