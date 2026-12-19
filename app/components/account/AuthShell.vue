<template>
  <div class="auth-page">
    <div class="auth-page__side">
      <div class="auth-page__brand">
        <NuxtLinkLocale to="/" :aria-label="$t('common.home_link')">
          <img src="/logo-192.png" :alt="$t('common.brand_alt')" width="60" height="60">
        </NuxtLinkLocale>
        <p class="auth-page__name">CAP <strong>ALI</strong></p>
        <p v-if="tagline" class="auth-page__tagline">{{ tagline }}</p>
      </div>
    </div>
    <main id="main" class="auth-page__main">
      <div class="auth-card" :class="{ 'auth-card--wide': wide }">
        <slot />
      </div>
    </main>
  </div>
</template>

<script setup lang="ts">
/** Cadre commun des pages de connexion et d'inscription (panneau de marque, carte centrale). */
defineProps<{ tagline?: string, wide?: boolean }>()
</script>

<style scoped>
.auth-page { display: flex; min-height: 100vh; }
.auth-page__side { width: 38%; background: linear-gradient(135deg, var(--green-700), var(--green-500)); display: flex; align-items: center; justify-content: center; padding: var(--space-12); position: relative; overflow: hidden; }
.auth-page__side::before { content: ''; position: absolute; width: 400px; height: 400px; border-radius: 50%; background: rgba(212,160,23,0.08); top: -100px; right: -100px; }
.auth-page__brand { text-align: center; color: var(--neutral-0); position: relative; z-index: 1; }
.auth-page__brand img { border-radius: var(--radius-full); margin-bottom: var(--space-6); box-shadow: 0 8px 32px rgba(0,0,0,0.2); }
.auth-page__name { font-family: var(--font-serif); font-size: var(--text-4xl); margin-bottom: var(--space-4); }
.auth-page__name strong { color: var(--gold-400); }
.auth-page__tagline { font-size: var(--text-base); line-height: 1.7; opacity: 0.85; max-width: 300px; }
.auth-page__main { flex: 1; display: flex; align-items: center; justify-content: center; padding: var(--space-8); background: #f7f8fa; overflow-y: auto; }
.auth-card { width: 100%; max-width: 460px; background: var(--neutral-0); border-radius: var(--radius-2xl); padding: var(--space-10); box-shadow: 0 4px 24px rgba(0,0,0,0.06); }
.auth-card--wide { max-width: 540px; }
@media (max-width: 768px) {
  .auth-page { flex-direction: column; }
  .auth-page__side { width: 100%; min-height: 140px; padding: var(--space-6); }
  .auth-page__name { font-size: var(--text-2xl); margin-bottom: 0; }
  .auth-page__brand img { width: 48px; height: 48px; margin-bottom: var(--space-3); }
  .auth-page__tagline { display: none; }
  .auth-page__main { padding: var(--space-4); }
  .auth-card { padding: var(--space-6); }
}
</style>
