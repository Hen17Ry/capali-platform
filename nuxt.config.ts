export default defineNuxtConfig({
  compatibilityDate: '2025-07-15',
  // Outils de développement uniquement en local, jamais dans un build de production.
  devtools: { enabled: process.env.NODE_ENV !== 'production' },

  modules: [
    '@nuxtjs/i18n',
    '@nuxt/eslint',
    '@nuxt/image',
    '@vite-pwa/nuxt',
  ],

  i18n: {
    locales: [
      { code: 'fr', name: 'Français', file: 'fr.json' },
      { code: 'en', name: 'English', file: 'en.json' },
    ],
    defaultLocale: 'fr',
    langDir: '../i18n/locales',
    strategy: 'prefix_except_default',
    detectBrowserLanguage: {
      useCookie: true,
      cookieKey: 'i18n_redirected',
      redirectOn: 'root',
    },
  },

  app: {
    head: {
      title: 'CAP ALI',
      meta: [
        { charset: 'utf-8' },
        { name: 'viewport', content: 'width=device-width, initial-scale=1' },
        { name: 'description', content: 'CAP ALI accompagne les jeunes Béninois et Africains francophones dans leur parcours vers et en France : mentorat, ressources, communauté.' },
        { name: 'theme-color', content: '#1B6B3A' },
        { property: 'og:title', content: 'CAP ALI' },
        { property: 'og:description', content: 'Mentorat, ressources et communauté pour les jeunes Africains en France.' },
        { property: 'og:image', content: '/logo.png' },
        { property: 'og:type', content: 'website' },
      ],
      link: [
        { rel: 'icon', type: 'image/x-icon', href: '/logo.png' },
        { rel: 'preconnect', href: 'https://fonts.googleapis.com' },
        { rel: 'preconnect', href: 'https://fonts.gstatic.com', crossorigin: '' },
        { rel: 'stylesheet', href: 'https://fonts.googleapis.com/css2?family=Inter:wght@300;400;500;600;700;800;900&family=Playfair+Display:ital,wght@0,400;0,600;0,700;1,400&display=swap' },
      ],
      // Le widget Kkiapay est chargé à la demande au moment du paiement (composable useKkiapay).
    },
  },

  pwa: {
    registerType: 'autoUpdate',
    manifest: {
      name: 'CAP ALI Platform',
      short_name: 'CAP ALI',
      theme_color: '#1B6B3A',
      background_color: '#ffffff',
      display: 'standalone',
      start_url: '/',
      icons: [
        {
          src: '/logo.png',
          sizes: '192x192',
          type: 'image/png'
        },
        {
          src: '/logo.png',
          sizes: '512x512',
          type: 'image/png'
        },
        {
          src: '/logo.png',
          sizes: '512x512',
          type: 'image/png',
          purpose: 'any maskable'
        }
      ]
    },
    workbox: {
      navigateFallback: '/',
      globPatterns: ['**/*.{js,css,html,png,svg,ico}'],
      maximumFileSizeToCacheInBytes: 3000000,
    },
    client: {
      installPrompt: true,
    },
    devOptions: {
      enabled: true,
      suppressWarnings: true,
      navigateFallbackAllowlist: [/^\/$/],
      type: 'module',
    }
  },

  /**
   * Configuration publique, surchargeable au démarrage par NUXT_PUBLIC_* (rien n'est figé dans l'image Docker).
   * La configuration serveur (secrets) est lue au runtime par server/utils/config.ts : voir .env.example.
   */
  runtimeConfig: {
    public: {
      appName: 'CAP ALI',
      // NUXT_PUBLIC_APP_URL (ex. https://capali.org) : liens absolus, Open Graph, URL canonique.
      appUrl: process.env.NUXT_PUBLIC_APP_URL || process.env.APP_URL || '',
    },
  },

  nitro: {
    experimental: {
      tasks: true,
      websocket: true,
    },
  },

  // Les fichiers stockés (/s3/**) sont servis par server/routes/s3/[...key].get.ts (en-têtes de sécurité, cible au runtime).
  routeRules: {
    // Cache SSR (SWR) des pages publiques : rendues sans cookie, donc sans donnée personnelle.
    '/': { swr: 300 },
    '/events': { swr: 300 },
    '/galleries': { swr: 300 },
    '/resources': { swr: 300 },
  },

  devServer: {
    host: '0.0.0.0',
  },

  css: ['~/assets/css/main.css'],

  typescript: {
    strict: true,
  },
})