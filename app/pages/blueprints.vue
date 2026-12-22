<script setup lang="ts">
import type { BoardToBuy, Detail, SheetToBuy } from '#shared/types/plan'
import type { PartCellPlace } from '~/utils/partPages'
import { buildPlan } from '#shared/utils/engine/plan'
import { overallLayout } from '#shared/utils/engine/draw'
import { decodeBlueprint } from '#shared/utils/blueprintLink'

const route = useRoute()
const data = computed(() => decodeBlueprint(typeof route.query.d === 'string' ? route.query.d : ''))
const plan = computed(() => {
  if (!data.value) return undefined
  try { return buildPlan(data.value.spec, data.value.tier) } catch { return undefined }
})
const back = computed(() => (typeof route.query.from === 'string' && route.query.from.startsWith('/') && !route.query.from.startsWith('//') ? route.query.from : '/'))
const date = useState('bp-date', () => new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }))

const chunk = <T,>(a: T[], n: number): T[][] => Array.from({ length: Math.ceil(a.length / n) }, (_, i) => a.slice(i * n, i * n + n))

type SheetDef =
  | { kind: 'cover', title: string, scale: string }
  | { kind: 'overall', title: string, scale: string }
  | { kind: 'exploded', title: string, scale: string }
  | { kind: 'details', title: string, scale: string, details: Detail[], start: number }
  | { kind: 'notes', title: string, scale: string }
  | { kind: 'parts', title: string, scale: string, cells: PartCellPlace[] }
  | { kind: 'cuts', title: string, scale: string, boards: BoardToBuy[], sheets: SheetToBuy[] }
  | { kind: 'lists', title: string, scale: string }

const layout = computed(() => (plan.value ? overallLayout(plan.value) : undefined))
const sheets = computed<SheetDef[]>(() => {
  const p = plan.value
  if (!p || !layout.value) return []
  const out: SheetDef[] = [
    { kind: 'cover', title: 'Cover', scale: 'Not to scale' },
    { kind: 'overall', title: 'General arrangement', scale: `${layout.value.scale.label} (1:${layout.value.scale.n})` },
    { kind: 'exploded', title: 'Exploded view and parts', scale: 'Not to scale' }
  ]
  for (const [i, details] of chunk(p.details, 4).entries()) out.push({ kind: 'details', title: 'Joinery details', scale: 'Enlarged', details, start: i * 4 })
  const pages = partPages(p.parts.filter(x => x.base))
  for (const [i, cells] of pages.entries()) out.push({ kind: 'parts', title: `Part drawings${pages.length > 1 ? ` ${i + 1}` : ''}`, scale: 'As dimensioned', cells })
  if (p.boards.length <= 6 && p.sheets.length <= 5) {
    out.push({ kind: 'cuts', title: 'Cut diagrams', scale: 'Boards to one scale', boards: p.boards, sheets: p.sheets })
  } else {
    for (const boards of chunk(p.boards, 12)) out.push({ kind: 'cuts', title: 'Board cut diagrams', scale: 'Boards to one scale', boards, sheets: [] })
    for (const sheets of chunk(p.sheets, 5)) out.push({ kind: 'cuts', title: 'Sheet cut diagrams', scale: 'Sheets to one scale', boards: [], sheets })
  }
  out.push({ kind: 'lists', title: 'Cut and shopping lists', scale: 'None' })
  out.push({ kind: 'notes', title: 'Notes and build steps', scale: 'None' })
  return out
})

function print() { window.print() }

useSeoMeta({ title: () => plan.value ? `Blueprints: ${plan.value.spec.name}` : 'Blueprints', robots: 'noindex' })
</script>

<template>
  <div class="min-h-dvh">
    <div class="no-print">
      <AppHeader>
        <UButton :to="back" variant="ghost" color="neutral" class="min-h-11 whitespace-nowrap">Back<span class="max-sm:hidden">&nbsp;to plan</span></UButton>
      </AppHeader>
    </div>
    <main class="mx-auto w-full max-w-[1240px] px-5 pb-16">
      <template v-if="plan">
        <div class="no-print flex flex-wrap items-end justify-between gap-4 py-6">
          <div>
            <h1 class="stamp text-[34px] leading-tight">{{ plan.spec.name }}</h1>
            <p class="text-graphite">{{ sheets.length }} sheets, drawn from the same model as your cut list.</p>
          </div>
          <UButton size="xl" class="min-h-12" @click="print">Print or save as PDF</UButton>
        </div>

        <!-- Phones: one drawing per card, big enough to read -->
        <div class="phone-views no-print grid gap-4">
          <p class="text-[14px] text-graphite">Full sheets are easier on a bigger screen or printed. Here are the drawings one at a time.</p>
          <BlueprintViewCard v-for="v in (['iso', 'front', 'side', 'top'] as const)" :key="v" :plan="plan" :view="v" />
          <figure class="bp overflow-hidden rounded-[14px]">
            <svg viewBox="0 0 1050 700" class="block h-auto w-full" role="img" aria-label="Exploded view">
              <BlueprintIso :plan="plan" :x="0" :y="0" :w="1050" :h="700" exploded balloons />
            </svg>
          </figure>
          <h2 class="stamp mt-4 text-[22px]">Parts</h2>
          <figure v-for="p in plan.parts.filter(x => x.base)" :key="p.letter" class="bp overflow-hidden rounded-[14px]">
            <svg :viewBox="`0 0 ${cellSize(p).w} ${cellSize(p).h}`" class="block h-auto w-full" role="img" :aria-label="`Part ${p.letter}, ${p.name}`">
              <BlueprintPartCell :part="p" :x="0" :y="0" :w="cellSize(p).w" :h="cellSize(p).h" />
            </svg>
          </figure>
        </div>

        <!-- Full sheets: wide screens and print -->
        <div class="sheets grid gap-6">
          <BlueprintSheet v-for="(s, i) in sheets" :key="i" :project="plan.spec.name" :title="s.title" :n="i + 1" :total="sheets.length" :scale="s.scale" :date="date">
            <BlueprintCover v-if="s.kind === 'cover'" :plan="plan" />
            <BlueprintOverall v-else-if="s.kind === 'overall'" :plan="plan" :layout="layout!" />
            <BlueprintExploded v-else-if="s.kind === 'exploded'" :plan="plan" />
            <BlueprintDetails v-else-if="s.kind === 'details'" :details="s.details" :start="s.start" />
            <BlueprintParts v-else-if="s.kind === 'parts'" :cells="s.cells" />
            <BlueprintNotes v-else-if="s.kind === 'notes'" :plan="plan" />
            <BlueprintCuts v-else-if="s.kind === 'cuts'" :boards="s.boards" :sheets="s.sheets" />
            <BlueprintLists v-else-if="s.kind === 'lists'" :plan="plan" />
          </BlueprintSheet>
        </div>
      </template>
      <div v-else class="py-16">
        <h1 class="stamp text-[34px]">This blueprint link is incomplete</h1>
        <p class="mt-2 text-graphite">Open the plan again and use Open blueprints.</p>
        <UButton to="/" class="mt-6 min-h-11">Start with a product link</UButton>
      </div>
    </main>
  </div>
</template>

<style scoped>
.phone-views { display: grid; }
.sheets { display: none; }
@media (min-width: 760px) {
  .phone-views { display: none; }
  .sheets { display: grid; }
}
@media print {
  .sheets { display: block; gap: 0; }
  main { padding: 0 !important; max-width: none; }
}
</style>
