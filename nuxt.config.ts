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
  runtimeConfig: {
    anthropicApiKey: '',
    // Postgres (Neon on Vercel). Falls back to DATABASE_URL at runtime (see server/utils/db.ts).
    databaseUrl: '',
    // Contact info sent in the User-Agent when reading store pages.
    botContact: 'https://shopmade.app/bot'
  }
})
