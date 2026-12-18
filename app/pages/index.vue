<template>
  <div>
    <UiHeroSection />
    <UiPathwaysSection />
    <LazyUiMentorshipSection />
    <LazyUiResourcesSection />
    <LazyUiCommunitySection />
    <LazyUiAssociationSection />
    <LazyUiCtaSection />
  </div>
</template>

<script setup lang="ts">
/**
 * Accueil : qui nous sommes et pour qui (bandeau), par où commencer selon sa situation, puis les services réels
 * (mentorat, ressources, événements, forum), l'association et l'invitation finale. Les chiffres publics apparaissent
 * dans le bandeau dès qu'ils dépassent le seuil de publication ; aucune section n'est affichée sans contenu réel.
 */
useScrollReveal()

// Titre et description par défaut (app.vue).
useSeoMeta({ title: '' })
</script>
