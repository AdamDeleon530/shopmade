<script setup lang="ts">
import type { BoardToBuy, SheetToBuy } from '#shared/types/plan'
import { fmtIn } from '#shared/utils/engine/fraction'
import { KERF, TRIM } from '#shared/utils/engine/stock'

/**
 * Cut diagrams. Boards are bars to one scale, cut from the left with the trim and saw kerf shown;
 * waste is hatched. Plywood sheets are 48 × 96 with the parts where they're cut.
 */
const props = defineProps<{ boards: BoardToBuy[], sheets: SheetToBuy[] }>()
const ROW = 50
const sheetTop = computed(() => (props.boards.length ? props.boards.length * ROW + 30 : 10))
const longest = computed(() => Math.max(96, ...props.boards.map(b => b.length)))
const kx = computed(() => 1010 / longest.value)
const bars = computed(() => props.boards.map((b, i) => {
  let at = TRIM / 2
  const cuts = b.cuts.map((c) => { const s = { ...c, x: at * kx.value, w: c.length * kx.value }; at += c.length + KERF; return s })
  return { b, y: i * ROW + 22, w: b.length * kx.value, cuts, used: at * kx.value }
}))
const sk = computed(() => Math.min((700 - sheetTop.value - 40) / 96, 190 / 48))
const plys = computed(() => props.sheets.map((s, i) => ({ s, x: 20 + i * (48 * sk.value + 60), y: sheetTop.value + 20 })))
</script>

<template>
  <svg viewBox="0 0 1050 700" class="h-full w-full" role="img" aria-label="Cut diagrams for boards and sheets">
    <defs>
      <pattern id="bp-hatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><path d="M0 0V6" class="bp-hatch-line" /></pattern>
    </defs>
    <g v-for="r in bars" :key="r.b.id" :transform="`translate(20 ${r.y})`">
      <text x="0" y="-6" class="bp-label">{{ r.b.id }} <tspan class="bp-note">{{ r.b.stock.name }} × {{ r.b.length / 12 }} ft, {{ r.b.stock.material }}<tspan v-if="r.b.rips">, rip to {{ r.b.rips.map(x => fmtIn(x)).join(' + ') }} first</tspan></tspan></text>
      <rect x="0" y="0" :width="r.w" height="18" class="bp-waste" />
      <rect x="0" y="0" :width="r.w" height="18" class="bp-thin" />
      <g v-for="(c, i) in r.cuts" :key="i">
        <rect :x="c.x" y="0" :width="c.w" height="18" class="bp-part" />
        <text v-if="c.w > 34" :x="c.x + c.w / 2" y="13" text-anchor="middle" class="bp-note" style="fill: var(--bp-line)">{{ c.letter }} {{ c.w > 70 ? fmtIn(c.length) : '' }}</text>
      </g>
    </g>
    <g v-for="p in plys" :key="p.s.id" :transform="`translate(${p.x} ${p.y})`">
      <text x="0" y="-6" class="bp-label">{{ p.s.id }} <tspan class="bp-note">{{ p.s.stock.name }}</tspan></text>
      <rect x="0" y="0" :width="48 * sk" :height="96 * sk" class="bp-waste" />
      <rect x="0" y="0" :width="48 * sk" :height="96 * sk" class="bp-thin" />
      <g v-for="(q, i) in p.s.pieces" :key="i">
        <rect :x="q.x * sk" :y="q.y * sk" :width="q.w * sk" :height="q.l * sk" class="bp-part" />
        <text :x="(q.x + q.w / 2) * sk" :y="(q.y + q.l / 2) * sk + 4" text-anchor="middle" class="bp-letter" :style="{ fontSize: `${Math.min(12, q.w * sk / 1.6, q.l * sk / 1.6)}px` }">{{ q.letter }}</text>
      </g>
    </g>
    <text v-if="sheets.length" x="20" :y="696" class="bp-note">Sheets: rip the long strips first, then crosscut. Grain runs the long way. Waste is hatched.</text>
  </svg>
</template>
