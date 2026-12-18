<template>
  <section id="donate" class="cta-section on-dark" aria-labelledby="cta-title">
    <div class="container">
      <div class="cta-section__content">
        <h2 id="cta-title" class="cta-section__title">{{ $t('cta_section.title') }}</h2>
        <p class="cta-section__subtitle">{{ $t('cta_section.subtitle') }}</p>
        <div class="cta-section__buttons">
          <NuxtLinkLocale to="/auth/register" class="btn btn--white btn--lg">
            {{ $t('cta_section.cta_join') }}
          </NuxtLinkLocale>
          <!-- Le don ouvre une fenêtre : c'est une action (bouton), pas une navigation. -->
          <button type="button" class="btn btn--gold btn--lg" @click="openDonation">
            <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z" /></svg>
            {{ $t('cta_section.cta_donate') }}
          </button>
        </div>
      </div>
    </div>
  </section>
</template>

<script setup lang="ts">
const { open: openDonation } = useDonationModal()
</script>

<style scoped>
.cta-section {
  padding: var(--space-20) 0;
  background: var(--green-700);
}

.cta-section__content {
  text-align: center;
  max-width: 680px;
  margin: 0 auto;
}

.cta-section__title {
  font-family: var(--font-serif);
  font-size: var(--text-4xl);
  font-weight: 700;
  color: var(--neutral-0);
  margin-bottom: var(--space-4);
}

.cta-section__subtitle {
  font-size: var(--text-lg);
  color: rgba(255, 255, 255, 0.92);
  line-height: 1.7;
  margin-bottom: var(--space-8);
}

.cta-section__buttons {
  display: flex;
  gap: var(--space-3);
  justify-content: center;
  flex-wrap: wrap;
}

@media (max-width: 480px) {
  .cta-section {
    padding: var(--space-16) 0;
  }

  .cta-section__title {
    font-size: var(--text-2xl);
  }

  .cta-section__buttons .btn {
    width: 100%;
  }
}
</style>
