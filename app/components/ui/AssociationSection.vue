<template>
  <section id="association" class="section association" aria-labelledby="association-title">
    <div class="container association__layout">
      <div class="association__intro">
        <p class="section__overtitle">{{ $t('association.overtitle') }}</p>
        <h2 id="association-title" class="section__title">{{ $t('mission.title') }}</h2>
        <p class="association__text">{{ $t('mission.description') }}</p>
        <ul class="association__pillars">
          <li v-for="index in [1, 2, 3]" :key="index">
            <strong>{{ $t(`mission.pillar${index}_title`) }}</strong> — {{ $t(`mission.pillar${index}_desc`) }}
          </li>
        </ul>
      </div>

      <div class="association__founders">
        <h3 class="association__subtitle">{{ $t('founders.title') }}</h3>
        <figure v-for="person in founders" :key="person.key" class="founder">
          <NuxtImg format="webp" :src="person.photo" alt="" width="112" height="112" sizes="112px" loading="lazy" class="founder__photo" />
          <div>
            <blockquote class="founder__quote">
              <p>{{ $t(`founders.${person.key}_quote`) }}</p>
            </blockquote>
            <figcaption class="founder__caption">
              <span class="founder__name">{{ $t(`founders.${person.key}_name`) }}</span>
              <span class="founder__role">{{ $t(`founders.${person.key}_role`) }}</span>
            </figcaption>
          </div>
        </figure>
      </div>
    </div>

    <div class="container">
      <div class="association__partners">
        <!-- Logos des partenaires confirmés uniquement (app/utils/partners.ts) : aucun partenaire fictif. -->
        <template v-if="PARTNERS.length">
          <h3 class="association__subtitle">{{ $t('partners.title') }}</h3>
          <ul class="association__logos">
            <li v-for="partner in PARTNERS" :key="partner.name">
              <a :href="partner.url" target="_blank" rel="noopener noreferrer">
                <img :src="partner.logo" :alt="partner.name" loading="lazy" height="48">
              </a>
            </li>
          </ul>
        </template>
        <p v-else class="association__partners-text">{{ $t('partners.none') }}</p>
        <a v-if="contactEmail" :href="`mailto:${contactEmail}`" class="btn btn--secondary">{{ $t('partners.become_partner') }}</a>
      </div>
    </div>
  </section>
</template>

<script setup lang="ts">
/** L'association : mission, fondatrices (contenu fourni par l'association), partenaires confirmés ou invitation. */
const contactEmail = useRuntimeConfig().public.contactEmail as string | undefined
const founders = [
  { key: 'lucinda', photo: '/Lucinda.jpg' },
  { key: 'jessica', photo: '/Jessica.jpg' },
]
</script>

<style scoped>
.association {
  background: var(--color-surface-muted);
}

.association__layout {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  gap: var(--space-12);
  align-items: start;
}

.association__text {
  color: var(--color-text-muted);
  font-size: var(--text-lg);
  line-height: 1.7;
  margin-bottom: var(--space-6);
}

.association__pillars {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  color: var(--color-text);
  line-height: 1.6;
}

.association__pillars li {
  padding-left: var(--space-4);
  border-left: 3px solid var(--gold-400);
}

.association__pillars strong {
  color: var(--color-heading);
}

.association__subtitle {
  font-family: var(--font-serif);
  font-size: var(--text-xl);
  color: var(--color-heading);
  margin-bottom: var(--space-5);
}

.association__founders {
  display: flex;
  flex-direction: column;
  gap: var(--space-5);
}

.founder {
  display: grid;
  grid-template-columns: 112px minmax(0, 1fr);
  gap: var(--space-5);
  align-items: start;
  background: var(--color-surface);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-xl);
  padding: var(--space-5);
}

.founder__photo {
  width: 112px;
  height: 112px;
  border-radius: var(--radius-lg);
  object-fit: cover;
  object-position: center 20%;
}

.founder__quote {
  color: var(--color-text);
  font-size: var(--text-sm);
  line-height: 1.65;
  font-style: italic;
}

.founder__caption {
  display: flex;
  flex-direction: column;
  margin-top: var(--space-3);
}

.founder__name {
  font-weight: 700;
  color: var(--color-heading);
}

.founder__role {
  font-size: var(--text-sm);
  color: var(--color-text-subtle);
}

.association__partners {
  margin-top: var(--space-12);
  padding-top: var(--space-8);
  border-top: 1px solid var(--color-border-strong);
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-4);
}

.association__partners-text {
  max-width: 640px;
  color: var(--color-text-muted);
}

.association__logos {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-8);
  align-items: center;
}

@media (max-width: 900px) {
  .association__layout {
    grid-template-columns: 1fr;
    gap: var(--space-10);
  }
}

@media (max-width: 480px) {
  .founder {
    grid-template-columns: 72px minmax(0, 1fr);
    gap: var(--space-4);
    padding: var(--space-4);
  }

  .founder__photo {
    width: 72px;
    height: 72px;
  }
}
</style>
