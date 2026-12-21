<script setup lang="ts">
import type { Product } from '#shared/types/product'
import type { ReadingStep as Step } from '#shared/types/steps'
import type { PhotoAnswers, PhotoCheck } from '#shared/types/photoCheck'
import type { DiagramReading } from '#shared/types/diagram'
import type { ResumeAction, ResumeState } from '#shared/utils/resume'

const route = useRoute()
const host = useRequestURL().hostname
const target = computed(() => targetFromPath(route.fullPath, [host]))

const { data: product, status, error, refresh } = await useFetch<Product>('/api/extract', {
  method: 'POST',
  body: computed(() => ({ url: target.value })),
  key: computed(() => `listing:${target.value}`),
  immediate: !!target.value,
  watch: [target]
})

// Ask for the size when the listing doesn't give it (never guess from the photo first)
const askSize = reactive({ width: undefined as number | undefined, depth: undefined as number | undefined, height: undefined as number | undefined })
// The listing counts as giving the size only when it has all three numbers
const hasDims = computed(() => !!(product.value?.dims?.width && product.value.dims.depth && product.value.dims.height))
const missingDims = computed(() => (['width', 'depth', 'height'] as const).filter(k => !product.value?.dims?.[k]))
const userDimsDone = computed(() => !!(askSize.width && askSize.depth && askSize.height))
// Pre-fill whatever the store did list
watch(() => product.value?.dims, (d) => {
  for (const k of ['width', 'depth', 'height'] as const) if (d?.[k] && !askSize[k]) askSize[k] = d[k]!.value
}, { immediate: true })

// The store's dimension drawing: numbers that only exist in a picture
const drawing = ref<{ readings: DiagramReading[], limited?: boolean, unavailable?: boolean }>()
const drawingStatus = ref<'idle' | 'reading' | 'done' | 'error'>('idle')
const piece = ref<string>()
const piecePicked = ref(false)
const drawingAnswers = ref<Record<string, string>>({})
const drawingPieces = computed(() => drawing.value?.readings.flatMap(r => r.pieces) ?? [])
const selectedPiece = computed(() => drawingPieces.value.find(p => p.name === piece.value) ?? drawingPieces.value[0])
const drawingDims = computed(() => {
  const o = selectedPiece.value?.overall
  return o?.width && o.depth && o.height ? { width: o.width, depth: o.depth, height: o.height } : undefined
})
// Use the drawing's size when the listing has none, or when the customer picked a piece from a set
const useDrawingSize = computed(() => !!drawingDims.value && (!hasDims.value || piecePicked.value))
watch(piece, (v, old) => { if (old !== undefined || drawingPieces.value.length > 1) piecePicked.value = !!v })

async function readDrawing() {
  if (!import.meta.client || !product.value?.diagrams?.length || product.value.blocked) return
  drawingStatus.value = 'reading'
  try {
    drawing.value = await $fetch('/api/diagram', { method: 'POST', body: { url: target.value }, timeout: 90_000 })
    drawingStatus.value = 'done'
  } catch {
    drawingStatus.value = 'error'
  }
}
onMounted(readDrawing)
watch(() => product.value?.url, () => { drawing.value = undefined; drawingStatus.value = 'idle'; piece.value = undefined; piecePicked.value = false; readDrawing() })

/** Size to send with a photo check or save */
function sizeBody() {
  if (useDrawingSize.value) return { size: drawingDims.value, sizeFrom: 'diagram', piece: selectedPiece.value?.name }
  return hasDims.value ? {} : { size: { ...askSize } }
}

// Photo check (signed-in; needs the size first)
const check = ref<PhotoCheck>()
const answers = ref<PhotoAnswers>({})
const checking = ref(false)
const checkError = ref('')
const openQuestions = computed(() => check.value?.questions.filter(q => !answers.value[q.id]).length ?? 0)

const steps = computed<Step[]>(() => {
  if (status.value === 'pending') {
    return [
      { label: 'Reading the product page', state: 'now' },
      { label: 'Finding the size', state: 'todo' },
      { label: 'Checking each part against the photos', state: 'later' },
      { label: 'Drawing your blueprints', state: 'later' }
    ]
  }
  const p = product.value
  if (!p) return []
  if (p.blocked) {
    return [
      { label: `${p.store} didn't let us read this page`, state: 'problem', detail: blockedDetail(p) },
      { label: 'Checking each part against the photos', state: 'later' },
      { label: 'Drawing your blueprints', state: 'later' }
    ]
  }
  return [
    { label: `Found the product${p.photos.length ? ` and ${p.photos.length} photo${p.photos.length > 1 ? 's' : ''}` : ''}`, state: 'done' },
    ...(p.diagrams?.length ? [drawingStep()] : []),
    useDrawingSize.value
      ? { label: 'Size from the store\'s drawing', state: 'done', detail: drawingPieces.value.length > 1 ? `Building the ${selectedPiece.value?.name.toLowerCase()}` : undefined }
      : hasDims.value
      ? { label: 'Store dimensions found', state: 'done', detail: p.dims?.orderAssumed ? 'Listed without labels, read as width × depth × height. Check it below.' : undefined }
      : userDimsDone.value
        ? { label: 'Size from you', state: 'done' }
        : { label: 'We need the size', state: 'problem', detail: missingDims.value.length < 3 ? `The store doesn't list the ${missingDims.value.join(' or ')}.` : 'This page doesn\'t list dimensions.' },
    checking.value
      ? { label: 'Two readers checking the photos', state: 'now', detail: 'Each reads them on its own, then we compare. About 30 seconds.' }
      : checkError.value
        ? { label: 'Photo check didn\'t finish', state: 'problem', detail: checkError.value }
        : check.value
          ? { label: 'Photos checked', state: openQuestions.value ? 'problem' : 'done', detail: openQuestions.value ? `${openQuestions.value} question${openQuestions.value > 1 ? 's' : ''} for you below` : `${check.value.parts.length} parts agreed` }
          : { label: 'Check each part against the photos', state: 'todo' },
    { label: 'Drawing your blueprints', state: 'later', detail: 'Arrives in week 5' }
  ]
})

function drawingStep(): Step {
  const d = drawing.value
  if (drawingStatus.value === 'reading' || drawingStatus.value === 'idle') return { label: 'Reading the store\'s measurement drawing', state: 'now', detail: 'The numbers are in a picture, so we read the picture. About 15 seconds.' }
  if (drawingStatus.value === 'error') return { label: 'Couldn\'t read the store\'s drawing', state: 'problem', detail: 'Enter the size below instead.' }
  if (d?.limited) return { label: 'Drawing not read', state: 'problem', detail: 'You\'ve reached today\'s limit for new drawings. Enter the size below, or try again tomorrow.' }
  if (!d?.readings.length) return { label: 'No measurements found in the drawing', state: 'todo' }
  const n = drawingPieces.value.reduce((t, p) => t + p.measurements.length, 0)
  const open = d.readings.flatMap(r => r.questions).filter(q => !drawingAnswers.value[q.id]).length
  return { label: 'Read the store\'s measurement drawing', state: open ? 'problem' : 'done', detail: open ? `${n} measurements; ${open} unclear, see below` : `${n} measurements across ${drawingPieces.value.length} piece${drawingPieces.value.length > 1 ? 's' : ''}` }
}

function blockedDetail(p: Product) {
  switch (p.blocked?.reason) {
    case 'robots': return 'The store asks automated readers to skip this page, so we did.'
    case 'challenge': return 'The store showed a bot check instead of the product.'
    case 'empty': return 'The store sent back a blank page instead of the product.'
    case 'http': return p.blocked.status === 404 ? 'That page no longer exists at the store. The product may have moved or sold out.' : `The store answered with error ${p.blocked.status ?? ''}.`.trim()
    default: return 'We couldn\'t reach the store.'
  }
}

// Detail measurements from the specifications (overall size is shown on its own)
const detailMeasurements = computed(() => (product.value?.measurements ?? []).filter(m => m.inches != null && !/^(?:overall |product |item )?(?:width|depth|height|length)$/i.test(m.label.replace(/\s*\(.*\)/, '').trim())).slice(0, 10))
function fmtIn(n: number) {
  const whole = Math.floor(n), frac = Math.round((n - whole) * 16)
  if (!frac) return `${whole} in`
  const g = (a: number, b: number): number => (b ? g(b, a % b) : a)
  const d = g(frac, 16)
  return `${whole ? `${whole}-` : ''}${frac / d}/${16 / d} in`
}

const money = (p?: Product['price']) => p ? new Intl.NumberFormat('en-US', { style: 'currency', currency: p.currency, maximumFractionDigits: 0 }).format(p.amount) : ''

// Save to the user's account
const { loggedIn } = useUserSession()
const toast = useToast()
const saving = ref(false)
const savedId = ref<string>()
const sizeKnown = computed(() => hasDims.value || userDimsDone.value || useDrawingSize.value)
const canSave = computed(() => !!product.value && !product.value.blocked && sizeKnown.value)

/** Send to sign-in, remembering what they pressed (and any size or piece they chose) so it finishes on return */
function signInThen(then: ResumeAction) {
  const hash = buildResumeHash({ then, size: hasDims.value ? undefined : { ...askSize }, piece: piecePicked.value ? selectedPiece.value?.name : undefined })
  return navigateTo(`/sign-in?redirect=${encodeURIComponent(route.fullPath.split('#')[0] + hash)}`)
}

// Back from sign-in: restore what they chose, then finish the action once the page has what it needs
const resume = ref<ResumeState>()
onMounted(() => {
  const r = readResumeHash(window.location.hash)
  if (!r) return
  history.replaceState(history.state, '', window.location.pathname + window.location.search)
  if (!loggedIn.value) return
  if (r.size) Object.assign(askSize, r.size)
  resume.value = r
})
watch([resume, () => status.value, drawingStatus, sizeKnown, drawingPieces], () => {
  const r = resume.value
  if (!r || status.value === 'pending' || !product.value || product.value.blocked) return
  if (product.value.diagrams?.length && (drawingStatus.value === 'idle' || drawingStatus.value === 'reading')) return
  // Re-pick the piece once the drawing is back (it loads after the page)
  if (r.piece && drawingPieces.value.some(p => p.name === r.piece)) { piece.value = r.piece; piecePicked.value = true }
  resume.value = undefined
  if (!sizeKnown.value) return // nothing to run yet; the size question is on screen
  if (r.then === 'check') runCheck()
  else savePlan()
})

async function runCheck() {
  if (!loggedIn.value) return signInThen('check')
  checking.value = true
  checkError.value = ''
  try {
    check.value = await $fetch<PhotoCheck>('/api/photo-check', { method: 'POST', body: { url: target.value, ...sizeBody() }, timeout: 125_000 })
    answers.value = {}
  } catch (e: any) {
    checkError.value = e?.data?.statusMessage || e?.statusMessage || 'Try again in a minute.'
  } finally {
    checking.value = false
  }
}
async function savePlan() {
  if (!loggedIn.value) return signInThen('save')
  saving.value = true
  try {
    const res = await $fetch<{ id: string }>('/api/plans', { method: 'POST', body: { url: target.value, ...sizeBody(), checkId: check.value?.id, answers: { ...answers.value, ...drawingAnswers.value } } })
    savedId.value = res.id
    toast.add({ title: 'Plan saved', description: 'Find it any time under My plans.', actions: [{ label: 'My plans', to: '/plans' }] })
  } catch (e: any) {
    toast.add({ title: 'Plan not saved', description: e?.data?.statusMessage || e?.statusMessage || 'Try again in a moment.', color: 'error' })
  } finally {
    saving.value = false
  }
}

useSeoMeta({ title: () => product.value?.title ? `Build plans: ${product.value.title}` : 'Reading the listing' })
</script>

<template>
  <div class="min-h-dvh">
    <AppHeader>
      <UButton to="/" variant="ghost" color="neutral" class="min-h-11">New link</UButton>
    </AppHeader>

    <main class="mx-auto w-full max-w-[1180px] px-5 py-10">
      <!-- Not a product link -->
      <section v-if="!target" class="max-w-[620px]" aria-labelledby="bad-title">
        <h1 id="bad-title" class="stamp text-[40px]">That isn't a product link</h1>
        <p class="mt-4 text-graphite">After <span class="font-semibold text-ink">shopmade.app/</span>, put the full address of a product page, for example <code class="text-[15px]">shopmade.app/https://www.store.com/products/oak-table</code>.</p>
        <UButton to="/" size="xl" class="mt-6 min-h-12">Paste a link</UButton>
      </section>

      <!-- Request failed (our side) -->
      <section v-else-if="error" class="max-w-[620px]" aria-labelledby="err-title">
        <h1 id="err-title" class="stamp text-[40px]">We couldn't read that link</h1>
        <p class="mt-4 text-graphite">{{ error.statusMessage || 'Something went wrong on our side.' }}</p>
        <UButton size="xl" class="mt-6 min-h-12" @click="refresh()">Try again</UButton>
      </section>

      <div v-else class="grid gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] items-start">
        <!-- Left: what we found -->
        <section aria-labelledby="product-title">
          <p class="text-[15px] text-graphite truncate">
            <a :href="target" target="_blank" rel="noopener" class="underline decoration-rule underline-offset-4 hover:text-ink">{{ product?.store || target }}</a>
          </p>
          <h1 id="product-title" class="stamp mt-2 text-[34px] sm:text-[44px]">
            <template v-if="status === 'pending'">Reading the listing</template>
            <template v-else-if="product?.blocked">Send us the listing another way</template>
            <template v-else>{{ product?.title || 'Untitled product' }}</template>
          </h1>

          <div v-if="product && !product.blocked" class="mt-6 grid grid-cols-2 overflow-hidden rounded-[14px] border-[1.5px] border-rule">
            <div class="p-4">
              <span class="block text-[13.5px] text-graphite">Buy it</span>
              <strong class="stamp block text-[30px] tabular-nums">{{ money(product.price) || 'No price listed' }}</strong>
            </div>
            <div class="border-l-[1.5px] border-rule bg-blueprint-50 p-4 dark:bg-blueprint-950">
              <span class="block text-[13.5px] text-graphite">Build it</span>
              <strong class="mt-1 block text-[17px] font-semibold leading-snug text-graphite">Priced once your plan is drawn</strong>
            </div>
          </div>

          <p v-if="product?.notProduct && !product.blocked" role="note" class="mt-6 max-w-[60ch] rounded-[10px] border-[1.5px] border-tape bg-tape-soft/60 p-3 text-[15px]">
            This doesn't look like a single product. If it's a category page, open one product and paste that link. If it's someone's build plans, follow theirs; they did the work.
          </p>

          <dl v-if="product && !product.blocked" class="mt-6 grid gap-3 text-[16px]">
            <div v-if="useDrawingSize && drawingDims" class="grid grid-cols-[110px_minmax(0,1fr)] gap-3">
              <dt class="text-graphite">Size</dt>
              <dd>
                <MeasureValue :dims="{ width: { value: drawingDims.width, source: 'listing' }, depth: { value: drawingDims.depth, source: 'listing' }, height: { value: drawingDims.height, source: 'listing' } }" />
                <span class="text-graphite text-[14px]"> {{ selectedPiece?.name.toLowerCase() }}, from the store's drawing</span>
              </dd>
            </div>
            <div v-else-if="product.dims" class="grid grid-cols-[110px_minmax(0,1fr)] gap-3">
              <dt class="text-graphite">Size</dt>
              <dd><MeasureValue :dims="product.dims" /> <span class="text-graphite text-[14px]">from the listing</span></dd>
            </div>
            <div v-if="detailMeasurements.length" class="grid grid-cols-[110px_minmax(0,1fr)] gap-3">
              <dt class="text-graphite">Details</dt>
              <dd>
                <ul class="grid gap-1">
                  <li v-for="m in detailMeasurements" :key="m.label">{{ m.label.replace(/\s*\((?:in|cm|mm)\.?\)/i, '') }} <span class="measure">{{ m.inches != null ? fmtIn(m.inches) : m.text }}</span></li>
                </ul>
              </dd>
            </div>
            <div v-if="product.materials.length" class="grid grid-cols-[110px_minmax(0,1fr)] gap-3">
              <dt class="text-graphite">Materials</dt>
              <dd>{{ product.materials.join(', ') }}</dd>
            </div>
            <div v-if="product.brand" class="grid grid-cols-[110px_minmax(0,1fr)] gap-3">
              <dt class="text-graphite">Brand</dt>
              <dd>{{ product.brand }}</dd>
            </div>
          </dl>

          <DiagramPanel v-if="drawing?.readings.length" v-model:piece="piece" v-model:answers="drawingAnswers" :readings="drawing.readings" />

          <details v-if="product?.specs?.length" class="group mt-6 rounded-[14px] border-[1.5px] border-rule">
            <summary class="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 px-4 py-2 font-medium">
              All {{ product.specs.length }} specifications from {{ product.store }}
              <span aria-hidden="true" class="text-graphite transition-transform duration-200 group-open:rotate-180">⌄</span>
            </summary>
            <dl class="grid gap-x-4 gap-y-1 border-t border-rule px-4 py-3 text-[14.5px] sm:grid-cols-[minmax(0,220px)_minmax(0,1fr)]">
              <template v-for="r in product.specs" :key="r.label">
                <dt class="text-graphite">{{ r.label }}</dt>
                <dd class="mb-2 sm:mb-0">{{ r.value }}</dd>
              </template>
            </dl>
          </details>

          <!-- Size question when the listing has none -->
          <form v-if="product && !product.blocked && !hasDims && !useDrawingSize && !(product.diagrams?.length && (drawingStatus === 'idle' || drawingStatus === 'reading'))" class="mt-8 rounded-[16px] bg-blueprint-50 p-5 dark:bg-blueprint-950" @submit.prevent>
            <h2 class="stamp text-[22px]">How big is it, roughly?</h2>
            <p class="mt-1 text-[15px] text-graphite">
              <template v-if="missingDims.length < 3">The store lists part of the size; add the {{ missingDims.join(' and ') }}.</template>
              <template v-else>This page doesn't list a size.</template>
              A rough answer in inches is fine; we never guess sizes from the photo alone.
            </p>
            <div class="mt-4 grid grid-cols-3 gap-3">
              <UFormField label="Width" name="w"><UInput v-model.number="askSize.width" type="number" inputmode="decimal" min="1" placeholder="in" class="w-full" :ui="{ base: 'text-base min-h-11' }" /></UFormField>
              <UFormField label="Depth" name="d"><UInput v-model.number="askSize.depth" type="number" inputmode="decimal" min="1" placeholder="in" class="w-full" :ui="{ base: 'text-base min-h-11' }" /></UFormField>
              <UFormField label="Height" name="h"><UInput v-model.number="askSize.height" type="number" inputmode="decimal" min="1" placeholder="in" class="w-full" :ui="{ base: 'text-base min-h-11' }" /></UFormField>
            </div>
          </form>

          <!-- Blocked: other ways in -->
          <div v-if="product?.blocked" class="mt-6 grid gap-3 max-w-[520px]">
            <p class="text-graphite">{{ blockedDetail(product) }} You can still get a plan:</p>
            <UButton size="xl" :to="`/photo?from=${encodeURIComponent(target ?? '')}`" class="min-h-12 justify-center">Upload screenshots of the page</UButton>
            <UButton size="lg" variant="outline" color="neutral" disabled class="min-h-11 justify-center">Use the Shopmade browser button</UButton>
            <p class="text-[13.5px] text-graphite">The browser button arrives in week 7.</p>
          </div>

          <ul v-if="product?.photos.length" class="mt-8 flex gap-3 overflow-x-auto pb-2" aria-label="Store photos">
            <li v-for="(src, i) in product.photos.slice(0, 6)" :key="src" class="shrink-0">
              <a :href="target" target="_blank" rel="noopener">
                <img :src="src" :alt="`Store photo ${i + 1} of ${product.title}`" referrerpolicy="no-referrer" loading="lazy" class="h-28 w-36 rounded-[10px] object-cover bg-rule">
              </a>
            </li>
          </ul>
          <p v-if="product?.photos.length" class="mt-1 text-[13px] text-graphite">Photos belong to {{ product.store }}; they link back to the product page.</p>

          <PhotoCheckPanel v-if="check" v-model:answers="answers" :check="check" />
        </section>

        <!-- Right: progress -->
        <section aria-labelledby="progress-title" class="rounded-[16px] border-[1.5px] border-rule bg-sheet p-6">
          <h2 id="progress-title" class="stamp text-[24px]">Your plan</h2>
          <div class="mt-5" aria-live="polite">
            <ReadingSteps :steps="steps" />
          </div>
          <div v-if="product && !product.blocked" class="mt-6 border-t-[1.5px] border-rule pt-5 grid gap-3">
            <UButton
              v-if="!check" size="xl" block class="min-h-12 justify-center"
              :loading="checking" :disabled="!sizeKnown || !product.photos.length" @click="runCheck"
            >
              Check the photos
            </UButton>
            <UButton size="xl" block :variant="check ? 'solid' : 'outline'" :color="check ? 'primary' : 'neutral'" class="min-h-12 justify-center" :loading="saving" :disabled="!canSave" @click="savePlan">
              {{ savedId ? 'Saved. Update plan' : 'Save plan' }}
            </UButton>
            <p class="text-[13.5px] text-graphite">
              <template v-if="!canSave">Add the size first so the plan is built to the right measurements.</template>
              <template v-else-if="!product.photos.length">This listing has no photos we can read. <NuxtLink :to="`/photo?from=${encodeURIComponent(target ?? '')}`" class="underline">Upload your own</NuxtLink>.</template>
              <template v-else-if="!loggedIn">Checking photos and saving need a free account. You'll sign in with Google first.</template>
              <template v-else-if="check && openQuestions">Answer the questions, then save. You can also save now and answer later.</template>
              <template v-else>Saved plans update as each step finishes.</template>
            </p>
          </div>
        </section>
      </div>
    </main>
  </div>
</template>
