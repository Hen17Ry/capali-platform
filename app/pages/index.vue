<template>
  <div>
    <UiTheNavbar />

    <main>
      <UiHeroSection />
      <UiMissionSection />
      <LazyUiMentorshipSection />
      <LazyUiResourcesSection />
      <LazyUiEventsSection />
      <LazyUiForumSection />
      <LazyUiFoundersSection />
      <LazyUiImpactSection />
      <LazyUiPartnersSection />
      <LazyUiCtaSection />
    </main>

    <LazyUiTheFooter />
  </div>
</template>

<script setup lang="ts">
useScrollReveal()

// Titre et description par défaut (app.vue).
useSeoMeta({ title: '' })
</script>
