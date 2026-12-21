// https://nuxt.com/docs/api/configuration/nuxt-config
export default defineNuxtConfig({
  compatibilityDate: '2026-12-01',
  modules: ['@nuxt/ui', 'nuxt-auth-utils'],
  css: ['~/assets/css/main.css'],
  devtools: { enabled: true },
  app: {
    head: {
      title: 'Shopmade: build plans from any furniture link',
      htmlAttrs: { lang: 'en' },
      meta: [
        { name: 'description', content: 'Put shopmade.app/ in front of any furniture product link to get blueprints, a cut list and a buy-vs-build price.' },
        { name: 'theme-color', content: '#183F86' }
      ]
    }
  },
  ui: { colorMode: true },
  // Two photo readings plus a comparison can take ~40 s
  nitro: { vercel: { functions: { maxDuration: 120 } } },
  runtimeConfig: {
    anthropicApiKey: '',
    // Model for the photo readers; override with NUXT_PHOTO_MODEL
    photoModel: 'claude-sonnet-5-5',
    // Photo checks per user per 24 hours (each check is three model calls)
    photoChecksPerDay: 20,
    // Visitors who haven't signed in, and the whole site (links already checked are free)
    photoChecksPerVisitor: 5,
    photoChecksSiteCap: 300,
    // New diagram reads (cached ones are free): per visitor and for the whole site, per 24 hours
    diagramReadsPerDay: 15,
    diagramReadsSiteCap: 500,
    // Postgres (Neon on Vercel). Falls back to DATABASE_URL at runtime (see server/utils/db.ts).
    databaseUrl: '',
    // Contact info sent in the User-Agent when reading store pages.
    botContact: 'https://shopmade.vercel.app/bot'
  }
})
