<template>
  <section class="section section--green impact">
    <div class="container">
      <div class="impact__header reveal">
        <span class="impact__overtitle">{{ $t('impact.overtitle') }}</span>
        <h2 class="impact__title">{{ $t('impact.title') }}</h2>
      </div>
      <template v-if="figures.length">
        <dl class="impact__grid reveal-stagger">
          <div v-for="item in figures" :key="item.key" class="impact__stat">
            <dt class="impact__label">{{ $t(`impact.${item.key}`) }}</dt>
            <dd class="impact__number">{{ format.number(item.value) }}</dd>
          </div>
        </dl>
        <p class="impact__source">{{ $t('impact.source', { n: stats?.minimum ?? 10 }) }}</p>
      </template>
      <p v-else class="impact__early reveal">{{ $t('impact.early') }}</p>
      <div class="impact__cta reveal">
        <button type="button" class="btn btn--gold btn--lg btn--donate" @click="useDonationModal().open()">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z" /></svg>
          {{ $t('nav.donate') }}
        </button>
      </div>
    </div>
  </section>
</template>

<script setup lang="ts">
/** Impact réel de la communauté : seuls les chiffres atteignant le seuil de publication sont affichés (§13). */
const format = useLocaleFormat()
const { data: stats } = await usePublicStats()
const figures = computed(() => (['mentorships', 'mentors', 'events', 'resources', 'members'] as const)
  .map(key => ({ key, value: stats.value?.[key] }))
  .filter((item): item is { key: typeof item.key, value: number } => typeof item.value === 'number'))
</script>

<style scoped>
.impact__stat { display: flex; flex-direction: column-reverse; }
.impact__stat dd { margin: 0; }
.impact__source { margin-top: var(--space-6); text-align: center; font-size: var(--text-sm); opacity: 0.8; }
.impact__early { max-width: 60ch; margin: 0 auto; text-align: center; font-size: var(--text-lg); line-height: 1.6; }
.impact__header { text-align: center; margin-bottom: var(--space-12); }
.impact__overtitle { display: inline-flex; align-items: center; gap: var(--space-2); font-size: var(--text-sm); font-weight: 600; text-transform: uppercase; letter-spacing: 0.1em; color: var(--gold-300); margin-bottom: var(--space-4); }
.impact__overtitle::before { content: ''; width: 24px; height: 2px; background: var(--gold-400); }
.impact__title { font-family: var(--font-serif); font-size: var(--text-4xl); font-weight: 700; color: var(--neutral-0); }

.impact__grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: var(--space-8); margin-bottom: var(--space-12); }

.impact__stat { text-align: center; padding: var(--space-8); background: rgba(255,255,255,0.08); border-radius: var(--radius-xl); border: 1px solid rgba(255,255,255,0.1); transition: all var(--transition-base); }
.impact__stat:hover { background: rgba(255,255,255,0.14); transform: translateY(-4px); }

.impact__number { display: block; font-family: var(--font-serif); font-size: var(--text-5xl); font-weight: 700; color: var(--gold-400); margin-bottom: var(--space-2); }
.impact__label { font-size: var(--text-sm); color: rgba(255,255,255,0.8); line-height: 1.5; }

.impact__cta { text-align: center; }

@media (max-width: 768px) {
  .impact__grid { grid-template-columns: repeat(2, 1fr); gap: var(--space-4); }
  .impact__number { font-size: var(--text-3xl); }
  .impact__title { font-size: var(--text-3xl); }
}
</style>
