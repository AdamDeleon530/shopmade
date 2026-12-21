<script setup lang="ts">
import type { Detail } from '#shared/types/plan'
import { fmtIn } from '#shared/utils/engine/fraction'

/** One joinery detail, drawn large in its cell with its own dimensions */
const props = defineProps<{ d: Detail, tag: string, x: number, y: number, w: number, h: number }>()
const ox = computed(() => props.x + 110)
const oy = computed(() => props.y + 70)
// Scale so the drawn region fills the cell: each kind says how big it is in inches
const size = computed(() => {
  const d = props.d
  switch (d.kind) {
    case 'leg-corner': return { w: d.legSize * 3.2, h: d.legSize * 3.2 }
    case 'apron-joint': return { w: d.legSize * 3.4, h: d.apronH * 1.9 + 1 }
    case 'top-attach': return { w: 8, h: d.topT + Math.max(d.apronH, 2) + 1.5 }
    case 'shelf': return { w: 8, h: d.railH + d.shelfT + 1.5 }
    case 'case-corner': return { w: d.t * 7, h: d.t * 7 }
    case 'drawer': return { w: 6, h: 7 }
  }
})
const k = computed(() => Math.min((props.w - 230) / size.value.w, (props.h - 150) / size.value.h))
const P = (u: number) => u * k.value
const note = computed(() => {
  const d = props.d
  switch (d.kind) {
    case 'leg-corner': return d.tenon ? `Tenons ${fmtIn(d.tenon.thick)} thick, centered on the apron. Cut mortises 1/16" deeper than the tenon.` : `Aprons sit ${fmtIn(d.setback)} back from the leg face, joined with ${jText(d.joinery)}.`
    case 'apron-joint': return d.tenon ? `Tenon ${fmtIn(d.tenon.thick)} x ${fmtIn(d.tenon.width)} x ${fmtIn(d.tenon.length)}; 1/2" shoulders top and bottom. Top of apron flush with top of leg.` : `Top of apron flush with top of leg; ${jText(d.joinery)} and glue.`
    case 'top-attach': return d.how === 'figure8' ? 'Figure-8 fastener in a shallow recess on top of the apron; screw up into the top with screws 1/8" shorter than it is thick. Never glue the top.' : 'Screw up through the case top with slotted holes so the top can move.'
    case 'shelf': return 'Shelf boards sit on the rails; one 1-1/4" screw down into the rail at each end of every board.'
    case 'case-corner': return `Top and bottom sit between the sides; ${jText(d.joinery)} and glue. Edge-band the front edges.`
    case 'drawer': return `Side-mount slides need 1/2" each side. Boxes are ${fmtIn(d.slide)} deep for ${fmtIn(d.slide)} slides.`
  }
})
const noteLines = computed(() => wrapText(note.value, props.w - 40, 11, 3))
const jText = (j: string) => ({ pocket: 'pocket screws', screws: 'screws', dowels: 'dowels', mortise: 'mortise and tenon' } as Record<string, string>)[j] ?? j
</script>

<template>
  <g>
    <rect :x="x + 4" :y="y + 4" :width="w - 8" :height="h - 8" class="bp-thin" opacity="0.35" rx="4" />
    <circle :cx="x + 24" :cy="y + 26" r="13" class="bp-balloon" />
    <text :x="x + 24" :y="y + 31" text-anchor="middle" class="bp-letter" style="font-size: 13px">{{ tag }}</text>
    <text :x="x + 46" :y="y + 31" class="bp-label" v-bind="fitText(`DETAIL ${tag}: ${d.label}`, w - 60, 13)">DETAIL {{ tag }}: {{ d.label }}</text>

    <g :transform="`translate(${ox} ${oy})`">
      <!-- Leg corner, plan section -->
      <template v-if="d.kind === 'leg-corner'">
        <rect x="0" y="0" :width="P(d.legSize)" :height="P(d.legSize)" class="bp-part" />
        <!-- long apron along x, end apron along y -->
        <rect :x="P(d.legSize)" :y="P(d.setback)" :width="P(d.legSize * 2)" :height="P(d.apronT)" class="bp-part" />
        <rect :x="P(d.setback)" :y="P(d.legSize)" :width="P(d.apronT)" :height="P(d.legSize * 2)" class="bp-part" />
        <template v-if="d.tenon">
          <rect :x="P(d.legSize - d.tenon.length)" :y="P(d.setback + (d.apronT - d.tenon.thick) / 2)" :width="P(d.tenon.length)" :height="P(d.tenon.thick)" class="bp-hidden" style="stroke: var(--bp-line)" />
          <rect :x="P(d.setback + (d.apronT - d.tenon.thick) / 2)" :y="P(d.legSize - d.tenon.length)" :width="P(d.tenon.thick)" :height="P(d.tenon.length)" class="bp-hidden" style="stroke: var(--bp-line)" />
        </template>
        <template v-else-if="d.joinery === 'pocket'">
          <path :d="`M${P(d.legSize + 1.6)} ${P(d.setback + d.apronT)}L${P(d.legSize - 0.4)} ${P(d.setback + d.apronT / 2)}`" class="bp-thin" stroke-dasharray="3 2" />
          <path :d="`M${P(d.setback + d.apronT)} ${P(d.legSize + 1.6)}L${P(d.setback + d.apronT / 2)} ${P(d.legSize - 0.4)}`" class="bp-thin" stroke-dasharray="3 2" />
        </template>
        <text :x="P(d.legSize / 2)" :y="P(d.legSize / 2) + 4" text-anchor="middle" class="bp-note">LEG</text>
        <text :x="P(d.legSize * 2.1)" :y="P(d.setback) - 6" text-anchor="middle" class="bp-note">LONG APRON</text>
        <text :x="P(d.setback + d.apronT) + 8" :y="P(d.legSize * 2.4)" class="bp-note">END APRON</text>
        <BlueprintChain dir="h" :at="-22" :edge="0" :marks="[0, P(d.legSize)]" :real="[0, d.legSize]" />
        <BlueprintChain dir="v" :at="-22" :edge="0" :marks="[0, P(d.setback), P(d.setback + d.apronT)]" :real="[0, d.setback, d.setback + d.apronT]" />
        <BlueprintChain v-if="d.tenon" dir="h" :at="P(d.setback + d.apronT) + 26" :marks="[P(d.legSize - d.tenon.length), P(d.legSize)]" :real="[0, d.tenon.length]" :labels="['TENON']" />
      </template>

      <!-- Apron to leg, from inside -->
      <template v-else-if="d.kind === 'apron-joint'">
        <rect x="0" y="0" :width="P(d.legSize)" :height="P(d.apronH * 1.9)" class="bp-part" />
        <rect :x="P(d.legSize)" y="0" :width="P(d.legSize * 2.2)" :height="P(d.apronH)" class="bp-part" />
        <path :d="`M0 ${P(d.apronH * 1.9)}l${P(d.legSize) / 3} -6l${P(d.legSize) / 3} 12l${P(d.legSize) / 3} -6`" class="bp-thin" />
        <template v-if="d.tenon">
          <rect :x="P(d.legSize - d.tenon.length)" :y="P((d.apronH - d.tenon.width) / 2)" :width="P(d.tenon.length)" :height="P(d.tenon.width)" class="bp-hidden" style="stroke: var(--bp-line)" />
          <BlueprintChain dir="v" :at="P(d.legSize * 3.2) + 26" :edge="P(d.legSize * 3.2)" :marks="[0, P((d.apronH - d.tenon.width) / 2), P((d.apronH + d.tenon.width) / 2), P(d.apronH)]" :real="[0, (d.apronH - d.tenon.width) / 2, (d.apronH + d.tenon.width) / 2, d.apronH]" :labels="[null, 'TENON', null]" />
        </template>
        <template v-else-if="d.joinery === 'pocket'">
          <template v-for="i in (d.apronH >= 4.5 ? 3 : 2)" :key="i">
            <rect :x="P(d.legSize) + 8" :y="P((d.apronH * i) / ((d.apronH >= 4.5 ? 3 : 2) + 1)) - 3" width="18" height="6" rx="3" class="bp-thin" />
          </template>
          <BlueprintChain dir="v" :at="P(d.legSize * 3.2) + 26" :edge="P(d.legSize * 3.2)" :marks="[0, P(d.apronH)]" :real="[0, d.apronH]" />
        </template>
        <template v-else>
          <BlueprintChain dir="v" :at="P(d.legSize * 3.2) + 26" :edge="P(d.legSize * 3.2)" :marks="[0, P(d.apronH)]" :real="[0, d.apronH]" />
        </template>
        <text :x="P(d.legSize / 2)" :y="P(d.apronH * 1.5)" text-anchor="middle" class="bp-note">LEG</text>
        <text :x="P(d.legSize * 2.1)" :y="P(d.apronH / 2) + 4" text-anchor="middle" class="bp-note">APRON</text>
      </template>

      <!-- Top attachment -->
      <template v-else-if="d.kind === 'top-attach'">
        <rect x="0" y="0" :width="P(8)" :height="P(d.topT)" class="bp-part" />
        <rect :x="P(4)" :y="P(d.topT)" :width="P(d.apronT)" :height="P(Math.max(d.apronH, 2))" class="bp-part" />
        <template v-if="d.how === 'figure8'">
          <circle :cx="P(4 + d.apronT / 2)" :cy="P(d.topT) + 4" r="5" class="bp-thin" />
          <circle :cx="P(4 + d.apronT / 2) - 10" :cy="P(d.topT) + 4" r="5" class="bp-thin" />
          <path :d="`M${P(4 + d.apronT / 2) - 10} ${P(d.topT) + 4}v${-P(d.topT) * 0.6}`" class="bp-thin" stroke-dasharray="3 2" />
        </template>
        <template v-else>
          <path :d="`M${P(4 + d.apronT / 2)} ${P(d.topT + 1.5)}V${P(d.topT * 0.3)}`" class="bp-thin" stroke-dasharray="3 2" />
        </template>
        <text :x="P(8) + 10" :y="P(d.topT / 2) + 4" class="bp-note">TOP</text>
        <text :x="P(4 + d.apronT) + 10" :y="P(d.topT + 1.2)" class="bp-note">{{ d.apronH ? 'APRON' : 'CASE SIDE' }}</text>
        <BlueprintChain dir="v" :at="-24" :edge="0" :marks="[0, P(d.topT)]" :real="[0, d.topT]" />
        <BlueprintChain v-if="d.apronH" dir="v" :at="P(4) - 24" :edge="P(4)" :marks="[P(d.topT), P(d.topT + d.apronH)]" :real="[0, d.apronH]" />
      </template>

      <!-- Shelf -->
      <template v-else-if="d.kind === 'shelf'">
        <rect x="0" :y="P(d.shelfT)" :width="P(0.75)" :height="P(d.railH)" class="bp-part" />
        <rect :x="P(0)" y="0" :width="P(8)" :height="P(d.shelfT)" class="bp-part" />
        <path :d="`M${P(0.375)} ${P(d.shelfT + d.railH * 0.6)}V${P(d.shelfT * 0.25)}`" class="bp-thin" stroke-dasharray="3 2" />
        <text :x="P(1.2)" :y="P(d.shelfT + d.railH / 2)" class="bp-note">RAIL</text>
        <text :x="P(4)" :y="-6" text-anchor="middle" class="bp-note">SHELF BOARD</text>
        <BlueprintChain dir="v" :at="-24" :edge="0" :marks="[0, P(d.shelfT), P(d.shelfT + d.railH)]" :real="[0, d.shelfT, d.shelfT + d.railH]" />
      </template>

      <!-- Carcass corner -->
      <template v-else-if="d.kind === 'case-corner'">
        <rect x="0" y="0" :width="P(d.t * 5)" :height="P(d.t)" class="bp-part" />
        <rect x="0" :y="P(d.t)" :width="P(d.t)" :height="P(d.t * 5)" class="bp-part" />
        <path v-if="d.joinery === 'pocket'" :d="`M${P(d.t * 2.4)} ${P(d.t)}L${P(d.t * 0.6)} ${P(d.t * 0.5)}`" class="bp-thin" stroke-dasharray="3 2" />
        <text :x="P(d.t * 2.5)" :y="-6" text-anchor="middle" class="bp-note">TOP / BOTTOM</text>
        <text :x="P(d.t) + 8" :y="P(d.t * 4)" class="bp-note">SIDE</text>
        <BlueprintChain dir="v" :at="-24" :edge="0" :marks="[0, P(d.t)]" :real="[0, d.t]" />
      </template>

      <!-- Drawer -->
      <template v-else-if="d.kind === 'drawer'">
        <rect x="0" y="0" :width="P(0.75)" :height="P(6)" class="bp-part" />
        <rect :x="P(0.75)" :y="P(0.5)" :width="P(0.5)" :height="P(5)" class="bp-part" />
        <rect :x="P(1.25)" :y="P(2)" :width="P(0.5)" :height="P(1.2)" class="bp-hidden" style="stroke: var(--bp-line)" />
        <rect :x="P(1.75)" y="0" :width="P(0.75)" :height="P(6.5)" class="bp-part" />
        <text :x="P(0.375)" :y="P(6) + 16" text-anchor="middle" class="bp-note">FRONT</text>
        <text :x="P(1)" :y="P(5.5) + 16" text-anchor="middle" class="bp-note">BOX</text>
        <text :x="P(2.1)" :y="P(6.5) + 16" text-anchor="middle" class="bp-note">CASE</text>
        <BlueprintChain dir="h" :at="-16" :edge="0" :marks="[P(1.25), P(1.75)]" :real="[0, 0.5]" :labels="['SLIDE']" />
      </template>
    </g>
    <text v-for="(l, i) in noteLines" :key="i" :x="x + 20" :y="y + h - 18 - (noteLines.length - 1 - i) * 14" class="bp-note">{{ l }}</text>
  </g>
</template>
