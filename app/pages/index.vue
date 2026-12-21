<script setup lang="ts">
const link = ref('')
const error = ref('')
const sending = ref(false)

async function submit() {
  error.value = ''
  const target = targetFromPath(link.value)
  if (!target) {
    error.value = 'That isn\'t a product link. Paste the full address of a product page, starting with https://'
    return
  }
  sending.value = true
  await navigateTo(`/${target}`)
}

useSeoMeta({
  title: 'Shopmade: build plans from any furniture link',
  ogTitle: 'Shopmade',
  description: 'Paste a furniture link and get blueprints, a cut list and a buy-vs-build price.'
})
</script>

<template>
  <div class="min-h-dvh flex flex-col">
    <AppHeader />

    <main class="mx-auto w-full max-w-[1180px] px-5 flex-1 grid gap-12 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] items-center py-12 lg:py-20">
      <section aria-labelledby="home-title">
        <h1 id="home-title" class="stamp text-[44px] sm:text-[60px] lg:text-[68px] max-w-[13ch]">
          Paste a furniture link. Get the plans.
        </h1>
        <p class="mt-5 text-[19px] text-graphite max-w-[48ch]">
          Blueprints, a cut list and a shopping list for anything you can buy, sized from the store's own measurements.
        </p>

        <form class="mt-8 grid gap-3 max-w-[560px]" novalidate @submit.prevent="submit">
          <UFormField label="Product link" name="link" :error="error || undefined" size="xl">
            <UInput
              v-model="link"
              type="url"
              inputmode="url"
              autocomplete="off"
              autocapitalize="off"
              spellcheck="false"
              placeholder="https://www.store.com/products/…"
              size="xl"
              class="w-full"
              :ui="{ base: 'bg-white dark:bg-blueprint-950 text-base min-h-12' }"
            />
          </UFormField>
          <UButton type="submit" size="xl" block :loading="sending" class="min-h-12 justify-center text-base">
            Get build plans
          </UButton>
          <UButton size="lg" variant="outline" color="neutral" block disabled class="min-h-11 justify-center">
            Upload a photo instead
          </UButton>
          <p class="text-[13.5px] text-graphite -mt-1">Photo uploads arrive with photo analysis in week 3.</p>
        </form>
      </section>

      <section aria-label="How the link trick works" class="blueprint-grid rounded-[16px] p-6 sm:p-8 text-[#EEF3FB]">
        <h2 class="stamp text-[26px] text-white">Or skip this page</h2>
        <p class="mt-3 text-[#D6E1F4] max-w-[44ch]">Put our address in front of any product link in your browser's address bar.</p>
        <div class="mt-6 flex items-center rounded-[14px] border border-white/25 bg-blueprint-900 p-1.5 font-mono text-[14px] sm:text-[16px] overflow-hidden" role="img" aria-label="shopmade.app/ placed in front of a store product link">
          <span class="px-2 text-blueprint-300" aria-hidden="true">
            <svg width="14" height="14" viewBox="0 0 16 16" fill="none"><rect x="3" y="7" width="10" height="7" rx="1.5" stroke="currentColor" stroke-width="1.5" /><path d="M5 7V5a3 3 0 0 1 6 0v2" stroke="currentColor" stroke-width="1.5" /></svg>
          </span>
          <span class="min-w-0 whitespace-nowrap overflow-hidden py-2 [mask-image:linear-gradient(to_right,#000_85%,transparent)]">
            <span class="rounded-md bg-tape px-1.5 py-0.5 font-bold text-ink">shopmade.app/</span><span class="text-blueprint-50">https://www.store.com/products/oak-table</span>
          </span>
        </div>
        <ol class="mt-6 grid gap-2.5 text-[15.5px]">
          <li><b class="text-white">The store listing</b> gives the photos, price and exact size.</li>
          <li><b class="text-white">Shopmade</b> checks every part against the photos.</li>
          <li><b class="text-white">You get</b> blueprints, a cut list and the cost to build it.</li>
        </ol>
      </section>
    </main>
  </div>
</template>
