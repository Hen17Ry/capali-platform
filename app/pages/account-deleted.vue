<template>
  <section class="deleted-page">
    <div class="deleted-card">
      <h1 class="deleted-card__title">{{ $t('common.deleted.title') }}</h1>
      <p>{{ $t('common.deleted.text') }}</p>
      <p>{{ $t('common.deleted.thanks') }}</p>
      <NuxtLinkLocale to="/" class="btn btn--primary">{{ $t('common.misc.back_home') }}</NuxtLinkLocale>
    </div>
  </section>
</template>

<script setup lang="ts">
useSeoMeta({ title: 'Compte supprimé · CAP ALI', robots: 'noindex' })
</script>

<style scoped>
.deleted-page { display: flex; justify-content: center; padding: var(--space-24) var(--space-4) var(--space-16); background: var(--neutral-50); }
.deleted-card { max-width: 560px; padding: var(--space-10); border-radius: var(--radius-2xl); background: var(--neutral-0); box-shadow: var(--shadow-md); }
.deleted-card__title { font-family: var(--font-serif); font-size: var(--text-3xl); margin-bottom: var(--space-4); color: var(--neutral-900); }
.deleted-card p { margin-bottom: var(--space-4); color: var(--neutral-700); line-height: 1.6; }
</style>
