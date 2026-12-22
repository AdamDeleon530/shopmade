<script setup lang="ts">
import type { DesignMatch, Plan, Tier } from '#shared/types/plan'
import { fmtIn } from '#shared/utils/engine/fraction'
import { encodeBlueprint } from '#shared/utils/blueprintLink'

const props = defineProps<{ plan: Plan, storePrice?: number, sizeEstimated?: boolean, match?: DesignMatch, photo?: string }>()
const tier = defineModel<Tier>('tier', { default: 'mid' })

const usd = (n: number) => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }).format(n)
const tiers: Array<{ id: Tier, label: string, hint: string }> = [
  { id: 'budget', label: 'Budget', hint: 'Pine and construction lumber' },
  { id: 'mid', label: 'Mid-range', hint: 'Select pine, poplar, birch plywood' },
  { id: 'premium', label: 'Premium', hint: 'Oak boards and oak plywood' }
]
const save = computed(() => (props.storePrice ? Math.max(0, Math.round(props.storePrice - props.plan.cost.high)) : 0))
const failed = computed(() => props.plan.asserts.filter(a => !a.ok))
const warnings = computed(() => props.plan.checks.filter(c => c.level !== 'ok'))
const notes = computed(() => props.plan.checks.filter(c => c.level === 'ok'))
const size = computed(() => props.plan.spec.size)
const groups = computed(() => {
  const g = new Map<string, Plan['shopping']>()
  for (const i of props.plan.shopping) g.set(i.group, [...(g.get(i.group) ?? []), i])
  return [...g.entries()]
})
const makeLabel: Record<string, string> = { 'as-is': 'Cut to length', rip: 'Rip, then cut', 'glue-up': 'Glue up', 'cut-from-sheet': 'Cut from sheet', buy: 'Buy' }
const route = useRoute()
const blueprintsTo = computed(() => ({ path: '/blueprints', query: { d: encodeBlueprint(props.plan.spec, props.plan.tier), from: route.fullPath.split('#')[0] } }))
const lengthLabel = (inches: number) => `${inches / 12} ft`
</script>

<template>
  <section aria-labelledby="plan-title" class="mt-10">
    <div class="flex flex-wrap items-end justify-between gap-3">
      <div>
        <h2 id="plan-title" class="stamp text-[28px]">Your build plan</h2>
        <p class="text-graphite text-[15px]">
          {{ plan.spec.name }},
          <span class="measure">{{ fmtIn(size.width) }} × {{ fmtIn(size.depth) }} × {{ fmtIn(size.height) }}</span>
          <template v-if="sizeEstimated"> (estimated size)</template>
        </p>
      </div>
      <p v-if="failed.length === 0" class="text-[14px] text-graphite">✓ All {{ plan.asserts.length }} self-checks pass</p>
    </div>

    <!-- Price tier -->
    <fieldset class="mt-5">
      <legend class="sr-only">Materials</legend>
      <div class="grid grid-cols-3 gap-1 rounded-full bg-rule/60 p-1">
        <button
          v-for="t in tiers" :key="t.id" type="button" class="min-h-11 rounded-full px-2 text-[14.5px] font-semibold transition-colors duration-150"
          :class="tier === t.id ? 'bg-sheet text-blueprint-700 shadow-sm dark:text-blueprint-200' : 'text-graphite hover:text-ink'"
          :aria-pressed="tier === t.id" @click="tier = t.id"
        >
          {{ t.label }}
        </button>
      </div>
      <p class="mt-2 text-[14px] text-graphite">
        {{ tiers.find(t => t.id === tier)?.hint }}: <b class="text-ink">{{ usd(plan.cost.low) }}–{{ usd(plan.cost.high) }}</b>
        <template v-if="save"> · about {{ usd(save) }} less than buying it</template>
      </p>
    </fieldset>

    <!-- Problems the engine found in its own model (should never happen) and structural warnings -->
    <ul v-if="failed.length || warnings.length" class="mt-5 grid gap-2">
      <li v-for="a in failed" :key="a.what" class="rounded-[10px] border-[1.5px] border-pencil/40 bg-pencil/5 p-3 text-[14.5px]"><b>Model problem:</b> {{ a.what }}</li>
      <li v-for="c in warnings" :key="c.id" class="flex gap-2 rounded-[10px] border-[1.5px] border-pencil/40 bg-pencil/5 p-3 text-[14.5px]">
        <span aria-hidden="true" class="mt-0.5 size-4 shrink-0 rounded-full bg-pencil text-center text-[11px] font-bold leading-4 text-white">!</span>
        <span><b>{{ c.title }}.</b> {{ c.detail }}</span>
      </li>
    </ul>

    <!-- The photo beside our drawing, so anyone can see at a glance whether they match -->
    <div v-if="photo" class="mt-6 grid gap-3 sm:grid-cols-2">
      <figure class="overflow-hidden rounded-[14px] border-[1.5px] border-rule bg-sheet">
        <img :src="photo" alt="The piece in the store's photo" class="aspect-[4/3] w-full object-contain">
        <figcaption class="px-3 py-2 text-[13.5px] text-graphite">Store photo</figcaption>
      </figure>
      <figure class="overflow-hidden rounded-[14px] border-[1.5px] border-rule">
        <BlueprintViewCard :plan="plan" view="iso" class="!rounded-none" />
        <figcaption class="px-3 py-2 text-[13.5px] text-graphite">Your plan, drawn from the cut list</figcaption>
      </figure>
    </div>

    <!-- What the reviewer found comparing a drawing of this design with the photos -->
    <div v-if="match" class="mt-6 rounded-[16px] border-[1.5px] border-rule p-4">
      <div class="flex flex-wrap items-baseline justify-between gap-2">
        <h3 class="text-[16px] font-semibold">Checked against your photos</h3>
        <p class="text-[15px]"><span class="stamp text-[22px] tabular-nums">{{ match.score }}</span><span class="text-graphite">/100 photo match</span></p>
      </div>
      <p class="text-[14px] text-graphite">A reviewer compared a drawing of this design with the photos, part by part{{ match.fixed.length ? ', and we redrew what was off' : '' }}.</p>
      <div class="mt-3 grid gap-4 text-[14.5px] sm:grid-cols-3">
        <div v-if="match.matches.length">
          <p class="font-medium">Matches</p>
          <ul class="mt-1 grid gap-1"><li v-for="m in match.matches" :key="m" class="flex gap-2"><span aria-hidden="true" class="text-[#22704A]">✓</span>{{ m }}</li></ul>
        </div>
        <div v-if="match.fixed.length">
          <p class="font-medium">Corrected</p>
          <ul class="mt-1 grid gap-1"><li v-for="m in match.fixed" :key="m" class="flex gap-2"><span aria-hidden="true">↻</span>{{ m }}</li></ul>
        </div>
        <div v-if="match.cannot.length">
          <p class="font-medium">Not in these plans</p>
          <ul class="mt-1 grid gap-1"><li v-for="m in match.cannot" :key="m" class="flex gap-2"><span aria-hidden="true" class="text-pencil">!</span>{{ m }}</li></ul>
        </div>
      </div>
    </div>

    <!-- Drawings, projected from the same model as the cut list -->
    <div class="mt-8 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h3 class="text-[18px] font-semibold">Drawings</h3>
        <p class="text-[14px] text-graphite">Drawn from the same parts as the cut list below, so the numbers always agree.</p>
      </div>
      <UButton :to="blueprintsTo" class="min-h-11">Open blueprints</UButton>
    </div>
    <div class="mt-3 grid gap-3 sm:grid-cols-2">
      <BlueprintViewCard :plan="plan" view="iso" />
      <BlueprintViewCard :plan="plan" view="front" />
      <BlueprintViewCard :plan="plan" view="side" />
      <BlueprintViewCard :plan="plan" view="top" />
    </div>

    <!-- Cut list -->
    <h3 class="mt-8 text-[18px] font-semibold">Cut list</h3>
    <ul class="mt-3 grid gap-2 sm:hidden">
      <li v-for="p in plan.parts" :key="p.letter" class="rounded-[14px] border-[1.5px] border-rule p-4">
        <p class="flex justify-between gap-3 font-medium"><span><span class="text-blueprint-600 dark:text-blueprint-300">{{ p.letter }}</span> {{ p.name }}</span><span class="tabular-nums text-graphite">× {{ p.qty }}</span></p>
        <p class="mt-1"><span class="measure">{{ fmtIn(p.t) }} × {{ fmtIn(p.w) }} × {{ fmtIn(p.l) }}</span></p>
        <p class="mt-1 text-[14px] text-graphite">{{ makeLabel[p.make] }} from {{ p.stock.name }}<template v-if="p.boards && p.boards > 1"> ({{ p.boards }} boards)</template>. {{ p.notes }}</p>
      </li>
    </ul>
    <div class="mt-3 hidden overflow-x-auto rounded-[16px] border-[1.5px] border-rule sm:block">
      <table class="w-full text-left text-[15px]">
        <thead class="bg-sheet text-[13.5px] text-graphite">
          <tr><th class="p-3 font-medium">Part</th><th class="p-3 font-medium">Qty</th><th class="p-3 font-medium">T × W × L</th><th class="p-3 font-medium">From</th></tr>
        </thead>
        <tbody>
          <tr v-for="p in plan.parts" :key="p.letter" class="border-t border-rule align-top">
            <td class="p-3"><span class="font-semibold text-blueprint-600 dark:text-blueprint-300">{{ p.letter }}</span> {{ p.name }}<span v-if="p.notes" class="block text-[13.5px] text-graphite">{{ p.notes }}</span></td>
            <td class="p-3 tabular-nums">{{ p.qty }}</td>
            <td class="p-3 whitespace-nowrap"><span class="measure">{{ fmtIn(p.t) }} × {{ fmtIn(p.w) }} × {{ fmtIn(p.l) }}</span></td>
            <td class="p-3 text-[14px]">{{ makeLabel[p.make] }}: {{ p.stock.name }}<template v-if="p.boards && p.boards > 1"> × {{ p.boards }}</template><span class="block text-graphite">{{ p.stock.material }}</span></td>
          </tr>
        </tbody>
      </table>
    </div>

    <!-- Boards, drawn to scale -->
    <template v-if="plan.boards.length">
      <h3 class="mt-8 text-[18px] font-semibold">Boards to buy and how to cut them</h3>
      <p class="text-[14px] text-graphite">Each bar is one board, to scale. Cut from the left; 1/8" saw kerf and 1/2" trim on each end are included.</p>
      <ul class="mt-3 grid gap-3">
        <li v-for="b in plan.boards" :key="b.id">
          <p class="text-[14.5px]"><b>{{ b.id }}</b> {{ b.stock.name }} × {{ lengthLabel(b.length) }} <span class="text-graphite">{{ b.stock.material }}<template v-if="b.rips"> · rip to {{ b.rips.map(r => fmtIn(r)).join(' + ') }}</template></span></p>
          <div class="mt-1 flex h-9 overflow-hidden rounded-[6px] border border-rule bg-[repeating-linear-gradient(135deg,var(--color-rule)_0_2px,transparent_2px_7px)]" role="img" :aria-label="`${b.id}: ${b.cuts.map(c => `${c.letter} ${fmtIn(c.length)}`).join(', ')}`">
            <span class="w-[calc(0.5/var(--L)*100%)] shrink-0" :style="{ '--L': b.length }" />
            <span
              v-for="(c, i) in b.cuts" :key="i"
              class="flex shrink-0 items-center justify-center overflow-hidden border-r-2 border-film bg-blueprint-100 text-[12.5px] font-semibold text-blueprint-800 dark:bg-blueprint-800 dark:text-blueprint-50"
              :style="{ width: `${(c.length / b.length) * 100}%` }"
            >{{ c.letter }} {{ c.length / b.length > 0.12 ? fmtIn(c.length) : '' }}</span>
          </div>
        </li>
      </ul>
    </template>

    <!-- Plywood sheets -->
    <template v-if="plan.sheets.length">
      <h3 class="mt-8 text-[18px] font-semibold">Plywood sheets</h3>
      <p class="text-[14px] text-graphite">Rip the long strips first, then cut each strip to length. Grain runs the long way.</p>
      <ul class="mt-3 flex flex-wrap gap-4">
        <li v-for="s in plan.sheets" :key="s.id" class="w-[150px]">
          <svg viewBox="-1 -1 50 98" class="w-full rounded-[6px] border border-rule bg-sheet" role="img" :aria-label="`${s.id}: ${s.pieces.map(p => p.letter).join(', ')}`">
            <rect v-for="(p, i) in s.pieces" :key="i" :x="p.x" :y="p.y" :width="p.w" :height="p.l" class="fill-blueprint-100 stroke-blueprint-600 dark:fill-blueprint-800" stroke-width="0.4" />
            <text v-for="(p, i) in s.pieces" :key="`t${i}`" :x="p.x + p.w / 2" :y="p.y + p.l / 2" text-anchor="middle" dominant-baseline="middle" class="fill-blueprint-800 dark:fill-blueprint-50" :font-size="Math.min(6, p.w / 2, p.l / 2)" font-weight="700">{{ p.letter }}</text>
          </svg>
          <p class="mt-1 text-[13.5px]"><b>{{ s.id }}</b> {{ s.stock.name }}<span class="block text-graphite">{{ Math.round((s.usedArea / (48 * 96)) * 100) }}% used</span></p>
        </li>
      </ul>
    </template>

    <!-- Shopping list -->
    <h3 class="mt-8 text-[18px] font-semibold">Shopping list</h3>
    <div class="mt-3 rounded-[16px] border-[1.5px] border-rule">
      <div v-for="[g, items] in groups" :key="g" class="border-b border-rule last:border-b-0 p-4">
        <p class="text-[13.5px] font-medium capitalize text-graphite">{{ g }}</p>
        <ul class="mt-1 grid gap-1">
          <li v-for="i in items" :key="i.item" class="flex justify-between gap-4 text-[15px]">
            <span>{{ i.qty }} × {{ i.item }}<span v-if="i.notes" class="block text-[13.5px] text-graphite">{{ i.notes }}</span></span>
            <span class="shrink-0 tabular-nums text-graphite">{{ usd(i.low) }}–{{ usd(i.high) }}</span>
          </li>
        </ul>
      </div>
      <p class="flex justify-between gap-4 bg-sheet p-4 font-semibold"><span>Total</span><span class="tabular-nums">{{ usd(plan.cost.low) }}–{{ usd(plan.cost.high) }}</span></p>
    </div>
    <p class="mt-2 text-[13px] text-graphite">Prices are rough estimates for a typical US home center. Your store's prices will differ.</p>

    <ul v-if="notes.length" class="mt-6 grid gap-2 text-[14.5px]">
      <li v-for="c in notes" :key="c.id"><b>{{ c.title }}.</b> <span class="text-graphite">{{ c.detail }}</span></li>
    </ul>

    <!-- Upgrades stay apart from the photo-faithful design -->
    <div v-if="plan.upgrades.length" class="mt-8">
      <h3 class="text-[18px] font-semibold">Not in the photo, worth considering</h3>
      <p class="text-[14px] text-graphite">Suggestions only; the plan above matches the photo.</p>
      <ul class="mt-3 grid gap-2">
        <li v-for="u in plan.upgrades" :key="u.id" class="rounded-[10px] border border-dashed border-rule p-3">
          <span class="font-medium">{{ u.title }}.</span> <span class="text-graphite">{{ u.why }} Adds {{ u.adds }}.</span>
        </li>
      </ul>
    </div>
  </section>
</template>
