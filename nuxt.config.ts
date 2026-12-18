import { I18N_NAMESPACES } from './i18n/namespaces'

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

  // Français (par défaut, sans préfixe) et anglais (/en/…) : une URL par langue pour le référencement (hreflang).
  // Textes rangés par domaine (i18n/locales/<langue>/<domaine>.json) ; même jeu de clés dans les deux langues
  // (tests/unit/i18n.test.ts). Choix de langue mémorisé (cookie i18n_redirected, et profil du membre connecté).
  i18n: {
    locales: [
      { code: 'fr', language: 'fr-FR', name: 'Français', files: I18N_NAMESPACES.map(name => `fr/${name}.json`) },
      { code: 'en', language: 'en-GB', name: 'English', files: I18N_NAMESPACES.map(name => `en/${name}.json`) },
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
        { name: 'theme-color', content: '#1B6B3A' },
        // Description, Open Graph et URL canonique : app.vue (URL absolues à partir de NUXT_PUBLIC_APP_URL).
      ],
      link: [
        { rel: 'icon', href: '/favicon.ico', sizes: '48x48' },
        { rel: 'icon', type: 'image/png', href: '/logo-192.png', sizes: '192x192' },
        { rel: 'apple-touch-icon', href: '/apple-touch-icon.png' },
      ],
      // Le widget Kkiapay est chargé à la demande au moment du paiement (composable useKkiapay).
    },
  },

  pwa: {
    registerType: 'autoUpdate',
    manifest: {
      name: 'CAP ALI',
      description: 'Mentorat, ressources et communauté pour réussir en France.',
      lang: 'fr',
      short_name: 'CAP ALI',
      theme_color: '#1B6B3A',
      background_color: '#ffffff',
      display: 'standalone',
      start_url: '/',
      icons: [
        { src: '/logo-192.png', sizes: '192x192', type: 'image/png' },
        { src: '/logo.png', sizes: '512x512', type: 'image/png' },
        { src: '/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
      ],
    },
    // Données mobiles coûteuses : on ne précharge que l'essentiel ; les scripts et styles (noms hachés, donc
    // immuables) sont mis en cache au fil des pages visitées. Pas de page de repli hors ligne : l'application est
    // rendue côté serveur et une page d'accueil servie à la place d'une autre URL serait trompeuse.
    workbox: {
      navigateFallback: null,
      globPatterns: ['favicon.ico', 'logo-192.png', 'manifest.webmanifest'],
      runtimeCaching: [
        {
          urlPattern: ({ url }) => url.pathname.startsWith('/_nuxt/'),
          handler: 'CacheFirst',
          options: { cacheName: 'capali-assets', expiration: { maxEntries: 150, maxAgeSeconds: 30 * 24 * 60 * 60 } },
        },
      ],
    },
    client: {
      installPrompt: true,
    },
    devOptions: {
      enabled: false,
    },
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
      // Adresses publiques de l'association (pied de page, pages légales, partenariats) : à confirmer par
      // l'association. Vides : les pages légales affichent les adresses déjà publiées, le bouton partenaires est masqué.
      contactEmail: '',
      privacyEmail: '',
      // Mentions légales (LCEN, art. 6) : renseignées par l'association. Vides, la page signale qu'elles sont à compléter.
      legal: {
        publicationDirector: '',
        hostName: '',
        hostAddress: '',
        hostUrl: '',
      },
    },
  },

  nitro: {
    // Fichiers statiques précompressés (gzip + brotli), servis selon Accept-Encoding.
    compressPublicAssets: { gzip: true, brotli: true },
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
    // Espaces privés : jamais indexés (voir aussi /robots.txt, server/utils/seo.ts).
    '/admin/**': { headers: { 'X-Robots-Tag': 'noindex, nofollow' } },
    '/dashboard/**': { headers: { 'X-Robots-Tag': 'noindex, nofollow' } },
    '/auth/**': { headers: { 'X-Robots-Tag': 'noindex' } },
  },

  devServer: {
    host: '0.0.0.0',
  },

  // Polices auto-hébergées (aucune requête vers Google : RGPD, et pas de connexion tierce sur réseau lent).
  css: [
    '@fontsource-variable/inter/index.css',
    '@fontsource-variable/playfair-display/wght.css',
    '@fontsource-variable/playfair-display/wght-italic.css',
    '~/assets/css/main.css',
  ],

  typescript: {
    strict: true,
  },
})