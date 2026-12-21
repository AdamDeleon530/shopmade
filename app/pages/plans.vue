<script setup lang="ts">
definePageMeta({ middleware: 'auth' })
useSeoMeta({ title: 'My plans', robots: 'noindex' })

const { data: plans, status, error, refresh } = await useFetch('/api/plans', { key: 'my-plans' })
const date = (d: string | Date) => new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric' }).format(new Date(d))
const statusLabel = { draft: 'Size set', checking: 'Questions to answer', ready: 'Photos checked' } as const
const planLink = (p: { sourceUrl: string, checkId: string | null }) => p.sourceUrl.startsWith('upload:') ? `/photo?check=${p.checkId}` : `/${p.sourceUrl}`
</script>

<template>
  <div class="min-h-dvh flex flex-col">
    <AppHeader>
      <UButton to="/" variant="ghost" color="neutral" class="min-h-11">New link</UButton>
    </AppHeader>
    <main class="mx-auto w-full max-w-[1180px] px-5 py-10">
      <h1 class="stamp text-[44px]">My plans</h1>

      <div v-if="status === 'pending'" class="mt-8 grid gap-3" aria-busy="true">
        <div v-for="i in 3" :key="i" class="h-[76px] animate-pulse rounded-[16px] bg-rule/60" />
      </div>

      <div v-else-if="error" role="alert" class="mt-8 max-w-[560px]">
        <p>{{ error.statusMessage || 'We couldn\'t load your plans.' }}</p>
        <UButton class="mt-4 min-h-11" @click="() => refresh()">Try again</UButton>
      </div>

      <div v-else-if="!plans?.length" class="mt-8 max-w-[560px] rounded-[16px] border-[1.5px] border-dashed border-rule p-8">
        <h2 class="stamp text-[22px]">No plans yet</h2>
        <p class="mt-2 text-graphite">Paste a furniture link, check the size, then press Save plan.</p>
        <UButton to="/" class="mt-5 min-h-11">Paste a link</UButton>
      </div>

      <ul v-else class="mt-8 grid gap-3">
        <li v-for="p in plans" :key="p.id">
          <NuxtLink :to="planLink(p)" class="group grid gap-1 rounded-[16px] border-[1.5px] border-rule bg-sheet p-5 sm:grid-cols-[minmax(0,1fr)_auto_auto] sm:items-center sm:gap-6 focus-visible:outline-3 focus-visible:outline-primary/40">
            <span>
              <span class="block font-semibold text-[17px] group-hover:underline">{{ p.title }}</span>
              <span class="text-[14px] text-graphite">{{ p.store }} · saved {{ date(p.updatedAt) }}</span>
            </span>
            <MeasureValue v-if="p.dims" :dims="p.dims" />
            <span class="text-[14px] text-graphite">{{ statusLabel[p.status] }}</span>
          </NuxtLink>
        </li>
      </ul>
    </main>
  </div>
</template>
