<template>
  <div id="app" style="overflow-x: hidden; width: 100%; max-width: 100vw;">
    <VitePwaManifest />
    <NuxtRouteAnnouncer />
    <NuxtLayout>
      <NuxtPage />
    </NuxtLayout>
    <UiDonationModal />
    <UiPwaInstallPrompt />
    <UiConfirmHost />
    <UiToastHost />
  </div>
</template>

<script setup lang="ts">
const BRAND = 'CAP ALI'

const route = useRoute()
const { locale, locales, t } = useI18n()
const switchLocalePath = useSwitchLocalePath()
const config = useRuntimeConfig()
// URL publique configurée (NUXT_PUBLIC_APP_URL) ; à défaut, l'origine de la requête (développement).
const origin = (config.public.appUrl || useRequestURL().origin).replace(/\/$/, '')
const pageUrl = computed(() => origin + route.path)

// Versions linguistiques de la page (hreflang) : le français est la version par défaut (x-default).
const alternates = computed(() => [
  ...(locales.value as Array<{ code: 'fr' | 'en', language?: string }>).map(item => ({
    rel: 'alternate' as const,
    hreflang: item.language ?? item.code,
    href: origin + switchLocalePath(item.code),
  })),
  { rel: 'alternate' as const, hreflang: 'x-default', href: origin + switchLocalePath('fr') },
])

useHead({
  htmlAttrs: { lang: () => locale.value },
  titleTemplate: title => !title ? `${BRAND} · ${t('common.seo.tagline')}` : title.includes(BRAND) ? title : `${title} · ${BRAND}`,
  link: computed(() => [{ rel: 'canonical' as const, href: pageUrl.value }, ...alternates.value]),
})

// Valeurs par défaut : chaque page peut les remplacer (useSeoMeta) ; l'image de partage doit être une URL absolue.
useSeoMeta({
  description: () => t('common.seo.description'),
  ogSiteName: BRAND,
  ogType: 'website',
  ogLocale: () => (locale.value === 'en' ? 'en_GB' : 'fr_FR'),
  ogLocaleAlternate: () => (locale.value === 'en' ? 'fr_FR' : 'en_GB'),
  ogUrl: pageUrl,
  ogDescription: () => t('common.seo.description'),
  ogImage: `${origin}/og-image.jpg`,
  ogImageWidth: 1200,
  ogImageHeight: 630,
  ogImageAlt: () => t('common.seo.og_alt'),
  twitterCard: 'summary_large_image',
})
</script>
