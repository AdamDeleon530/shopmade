<script setup lang="ts">
useSeoMeta({ title: 'ShopmadeBot', description: 'How Shopmade reads product pages, and how to opt out.' })
</script>

<template>
  <div class="min-h-dvh flex flex-col">
    <AppHeader />
    <main class="mx-auto w-full max-w-[680px] px-5 py-14">
      <h1 class="stamp text-[40px]">ShopmadeBot</h1>
      <p class="mt-4">When someone pastes a product link into Shopmade, ShopmadeBot reads that one page so we can show them the product's size and materials and help them build their own. It identifies itself in its user agent as <code>ShopmadeBot/0.1</code>.</p>
      <h2 class="mt-8 text-[20px] font-semibold">What it does</h2>
      <ul class="mt-2 grid gap-1 list-disc pl-5">
        <li>Reads only pages a person asked for, one request each, and caches the result for 24 hours.</li>
        <li>Follows robots.txt, including rules for <code>ShopmadeBot</code>.</li>
        <li>Never adds to carts, signs in, solves bot checks or works around a block. A blocked page is shown to the person as blocked.</li>
        <li>Shows store photos with credit and a link back to the product page.</li>
      </ul>
      <h2 class="mt-8 text-[20px] font-semibold">Opting out</h2>
      <p class="mt-2">Add this to your robots.txt and ShopmadeBot will skip your pages:</p>
      <pre class="mt-2 rounded-[10px] bg-sheet p-4 text-[14px]">User-agent: ShopmadeBot
Disallow: /</pre>
    </main>
  </div>
</template>
