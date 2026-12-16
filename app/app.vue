<template>
  <div id="app" style="overflow-x: hidden; width: 100%; max-width: 100vw;">
    <VitePwaManifest />
    <NuxtRouteAnnouncer />
    <NuxtLayout>
      <NuxtPage />
    </NuxtLayout>
    <UiDonationModal />
    <UiPwaInstallPrompt />
  </div>
</template>

<script setup lang="ts">
const BRAND = 'CAP ALI'
const DEFAULT_DESCRIPTION = 'CAP ALI accompagne les jeunes Béninois et Africains francophones dans leur parcours vers et en France : mentorat, ressources, communauté.'

const route = useRoute()
const { locale } = useI18n()
const config = useRuntimeConfig()
// URL publique configurée (NUXT_PUBLIC_APP_URL) ; à défaut, l'origine de la requête (développement).
const origin = (config.public.appUrl || useRequestURL().origin).replace(/\/$/, '')
const pageUrl = computed(() => origin + route.path)

useHead({
  htmlAttrs: { lang: () => locale.value },
  titleTemplate: title => !title ? `${BRAND} · Mentorat et communauté pour réussir en France` : title.includes(BRAND) ? title : `${title} · ${BRAND}`,
  link: [{ rel: 'canonical', href: pageUrl }],
})

// Valeurs par défaut : chaque page peut les remplacer (useSeoMeta) ; l'image de partage doit être une URL absolue.
useSeoMeta({
  description: DEFAULT_DESCRIPTION,
  ogSiteName: BRAND,
  ogType: 'website',
  ogLocale: () => (locale.value === 'en' ? 'en_GB' : 'fr_FR'),
  ogUrl: pageUrl,
  ogDescription: DEFAULT_DESCRIPTION,
  ogImage: `${origin}/og-image.jpg`,
  ogImageWidth: 1200,
  ogImageHeight: 630,
  ogImageAlt: 'CAP ALI : mentorat, ressources et communauté',
  twitterCard: 'summary_large_image',
})
</script>
