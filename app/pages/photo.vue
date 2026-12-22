<script setup lang="ts">
import type { PhotoAnswers, PhotoCheck } from '#shared/types/photoCheck'
import type { ProductDimensions } from '#shared/types/product'
import type { DesignResult, Tier } from '#shared/types/plan'
import { buildPlan } from '#shared/utils/engine/plan'

// No sign-in needed to check photos; saving asks for it
useSeoMeta({ title: 'Plans from your photos', robots: 'noindex' })

const route = useRoute()
const toast = useToast()
const from = computed(() => typeof route.query.from === 'string' ? route.query.from : undefined)
const store = computed(() => { try { return from.value ? new URL(from.value).hostname.replace(/^www\./, '') : undefined } catch { return undefined } })

const MAX = 4
const photos = ref<string[]>([])
const adding = ref(false)
const item = ref('')
const size = reactive({ width: undefined as number | undefined, depth: undefined as number | undefined, height: undefined as number | undefined })
const sizingObject = ref('')
const sizeGiven = computed(() => !!(size.width && size.depth && size.height))
const ready = computed(() => photos.value.length > 0)

const check = ref<PhotoCheck>()
const answers = ref<PhotoAnswers>({})
const savedDims = ref<ProductDimensions | null>()
const checking = ref(false)
const error = ref('')
const saving = ref(false)
const savedId = ref<string>()
const design = ref<DesignResult>()
const designing = ref(false)
const designError = ref('')
const tier = ref<Tier>('mid')
const spec = computed(() => (design.value && 'spec' in design.value ? design.value.spec : undefined))
const plan = computed(() => {
  if (!spec.value) return undefined
  try { return buildPlan(spec.value, tier.value) } catch (e) { console.error(e); return undefined }
})
const sizeBody = () => (sizeGiven.value ? { ...size } : undefined)

// Reopen a check: from My plans, or back from sign-in with the photos already checked
if (typeof route.query.check === 'string') {
  const { data } = await useFetch(`/api/photo-check/${route.query.check}`)
  if (data.value) {
    check.value = data.value.check
    answers.value = data.value.answers ?? {}
    savedDims.value = data.value.dims
    savedId.value = data.value.planId
    if (data.value.tier) tier.value = data.value.tier
  }
}

async function addFiles(e: Event) {
  const input = e.target as HTMLInputElement
  const files = [...(input.files ?? [])].filter(f => f.type.startsWith('image/')).slice(0, MAX - photos.value.length)
  adding.value = true
  try {
    for (const f of files) photos.value.push(await resizeImage(f))
  } catch {
    toast.add({ title: 'One photo couldn\'t be read', description: 'Try a JPEG or PNG.', color: 'error' })
  } finally {
    adding.value = false
    input.value = ''
  }
}

async function run() {
  checking.value = true
  error.value = ''
  try {
    check.value = await $fetch<PhotoCheck>('/api/photo-check', {
      method: 'POST',
      timeout: 150_000,
      body: { url: from.value, images: photos.value, item: item.value || undefined, size: sizeBody(), sizingObject: sizingObject.value || undefined }
    })
    answers.value = {}
    // Keep the check in the address so a refresh or sign-in comes back to it
    await navigateTo({ query: { ...route.query, check: check.value.id } }, { replace: true })
    await runDesign()
  } catch (e: any) {
    error.value = e?.data?.statusMessage || e?.statusMessage || 'Try again in a minute.'
  } finally {
    checking.value = false
  }
}

let seq = 0
async function runDesign() {
  if (!check.value) return
  const mine = ++seq
  designing.value = true
  designError.value = ''
  try {
    const res = await $fetch<DesignResult>('/api/design', { method: 'POST', timeout: 125_000, body: { checkId: check.value.id, answers: answers.value, size: sizeBody() } })
    if (mine === seq) design.value = res
  } catch (e: any) {
    if (mine === seq) designError.value = e?.data?.statusMessage || e?.statusMessage || 'Try again in a minute.'
  } finally {
    if (mine === seq) designing.value = false
  }
}

const { loggedIn } = useUserSession()
const resumeSave = ref(false)
onMounted(() => {
  const r = readResumeHash(window.location.hash)
  if (r) {
    history.replaceState(history.state, '', window.location.pathname + window.location.search)
    if (r.size) Object.assign(size, r.size)
    resumeSave.value = r.then === 'save' && loggedIn.value
  }
  if (check.value && !design.value) runDesign()
  let timer: ReturnType<typeof setTimeout> | undefined
  watch([() => JSON.stringify(answers.value), () => JSON.stringify(sizeBody())], () => {
    if (!check.value) return
    clearTimeout(timer)
    timer = setTimeout(runDesign, 700)
  })
})
watch([plan, resumeSave], () => { if (resumeSave.value && plan.value && !designing.value) { resumeSave.value = false; save() } })

async function save() {
  if (!check.value) return
  if (!loggedIn.value) {
    const back = `${route.path}?${new URLSearchParams({ ...(from.value ? { from: from.value } : {}), check: check.value.id })}`
    return navigateTo(`/sign-in?redirect=${encodeURIComponent(back + buildResumeHash({ then: 'save', size: sizeBody() }))}`)
  }
  saving.value = true
  try {
    const res = await $fetch<{ id: string }>('/api/plans', {
      method: 'POST',
      body: { url: from.value, checkId: check.value.id, answers: answers.value, size: sizeBody(), spec: spec.value, tier: tier.value }
    })
    savedId.value = res.id
    toast.add({ title: 'Plan saved', description: 'Find it any time under My plans.', actions: [{ label: 'My plans', to: '/plans' }] })
  } catch (e: any) {
    toast.add({ title: 'Plan not saved', description: e?.data?.statusMessage || 'Try again in a moment.', color: 'error' })
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <div class="min-h-dvh flex flex-col">
    <AppHeader>
      <UButton to="/" variant="ghost" color="neutral" class="min-h-11">New link</UButton>
    </AppHeader>
    <main class="mx-auto w-full max-w-[860px] px-5 py-10">
      <p v-if="store" class="text-[15px] text-graphite">{{ store }}</p>
      <h1 class="stamp text-[44px] leading-[1.02]">{{ store ? 'Screenshots of the listing' : 'Plans from your photos' }}</h1>
      <p class="mt-3 max-w-[60ch] text-graphite">
        {{ store ? 'Take screenshots of the product photos (and the size, if it\'s listed). We read the photos, never the store page.' : 'A photo of something you saw in a store, a friend\'s house or a magazine. Two readers check every part, a reviewer settles what they can\'t see, and you get a cut list and shopping list.' }}
      </p>

      <form v-if="!check" class="mt-8 grid gap-8" @submit.prevent="run">
        <!-- Photos -->
        <fieldset>
          <legend class="text-[18px] font-semibold">Photos <span class="font-normal text-graphite text-[15px]">(up to {{ MAX }})</span></legend>
          <p class="text-[14px] text-graphite">Different angles help most: front, side, and a close-up of a leg or corner.</p>
          <ul class="mt-3 flex flex-wrap gap-3">
            <li v-for="(src, i) in photos" :key="i" class="relative">
              <img :src="src" :alt="`Your photo ${i + 1}`" class="h-28 w-28 rounded-[10px] object-cover">
              <UButton size="xs" color="neutral" variant="solid" class="absolute -right-2 -top-2 min-h-8 min-w-8 justify-center rounded-full" :aria-label="`Remove photo ${i + 1}`" @click="photos.splice(i, 1)">×</UButton>
            </li>
            <li v-if="photos.length < MAX">
              <label class="flex h-28 w-28 cursor-pointer flex-col items-center justify-center gap-1 rounded-[10px] border-[1.5px] border-dashed border-blueprint-400 text-center text-[14px] text-blueprint-700 hover:bg-blueprint-50 focus-within:outline-3 focus-within:outline-primary/40 dark:text-blueprint-200 dark:hover:bg-blueprint-950">
                <span aria-hidden="true" class="text-[24px] leading-none">+</span>
                {{ adding ? 'Adding…' : 'Add photos' }}
                <input type="file" accept="image/*" multiple class="sr-only" @change="addFiles">
              </label>
            </li>
          </ul>
        </fieldset>

        <UFormField v-if="!store" label="What is it?" hint="Optional" name="item">
          <UInput v-model="item" placeholder="Outdoor cooler cart" class="w-full" :ui="{ base: 'text-base min-h-11' }" />
        </UFormField>

        <!-- Size first -->
        <fieldset class="rounded-[16px] bg-blueprint-50 p-5 dark:bg-blueprint-950">
          <legend class="sr-only">Size</legend>
          <h2 class="stamp text-[22px]">How big is it? <span class="font-sans text-[15px] font-normal text-graphite">Optional</span></h2>
          <p class="mt-1 text-[15px] text-graphite">A rough answer in inches makes the plan fit. Leave it blank and we'll use standard sizes for this kind of piece.</p>
          <div class="mt-4 grid grid-cols-3 gap-3">
            <UFormField label="Width" name="w"><UInput v-model.number="size.width" type="number" inputmode="decimal" min="1" placeholder="in" class="w-full" :ui="{ base: 'text-base min-h-11' }" /></UFormField>
            <UFormField label="Depth" name="d"><UInput v-model.number="size.depth" type="number" inputmode="decimal" min="1" placeholder="in" class="w-full" :ui="{ base: 'text-base min-h-11' }" /></UFormField>
            <UFormField label="Height" name="h"><UInput v-model.number="size.height" type="number" inputmode="decimal" min="1" placeholder="in" class="w-full" :ui="{ base: 'text-base min-h-11' }" /></UFormField>
          </div>
          <UFormField class="mt-4" label="Or: something in the photo with a known size" name="sizing" hint="Include its measurements">
            <UInput v-model="sizingObject" placeholder="48-quart cooler, 24 × 14 × 15 in" class="w-full" :ui="{ base: 'text-base min-h-11' }" />
          </UFormField>
        </fieldset>

        <div>
          <UButton type="submit" size="xl" block class="min-h-12 justify-center" :loading="checking" :disabled="!ready">
            {{ checking ? 'Checking your photos' : 'Make my plan' }}
          </UButton>
          <p class="mt-2 text-[13.5px] text-graphite" aria-live="polite">
            <template v-if="checking">Two readers look on their own, then a reviewer settles what they disagree on. About 45 seconds.</template>
            <template v-else-if="!photos.length">Add at least one photo.</template>
            <template v-else>No sign-in needed.</template>
          </p>
          <p v-if="error" role="alert" class="mt-3 text-pencil">{{ error }}</p>
        </div>
      </form>

      <template v-else>
        <div class="mt-6 flex flex-wrap items-center gap-3" aria-live="polite">
          <p v-if="designing" class="text-graphite">Planning the build: designing from the photos, then a reviewer checks a drawing against them. About a minute…</p>
          <p v-else-if="designError" role="alert" class="text-pencil">{{ designError }}</p>
          <UButton v-if="designError" variant="outline" color="neutral" class="min-h-11" @click="runDesign">Try again</UButton>
        </div>
        <p v-if="design && 'unsupported' in design" role="note" class="mt-6 rounded-[10px] border-[1.5px] border-tape bg-tape-soft/60 p-3 text-[15px]">
          {{ design.reason }} We plan tables, benches, desks and boxes like nightstands, sideboards, bookcases and dressers today; more kinds are coming.
        </p>
        <PlanPanel v-if="plan" v-model:tier="tier" :plan="plan" :size-estimated="!!(design && 'spec' in design && design.sizeEstimated)" :match="design && 'spec' in design ? design.match : undefined" :photo="photos[0]" />
        <PhotoCheckPanel v-model:answers="answers" :check="check" />
        <div class="mt-8 grid gap-2 sm:max-w-[360px]">
          <UButton size="xl" block class="min-h-12 justify-center" :loading="saving" :disabled="!plan" @click="save">
            {{ savedId ? 'Saved. Update plan' : 'Save plan' }}
          </UButton>
          <p class="text-[13.5px] text-graphite">{{ loggedIn ? 'Saved plans keep your answers, size and price tier.' : 'Free to look. Sign in with Google to save it.' }}</p>
        </div>
      </template>
    </main>
  </div>
</template>
