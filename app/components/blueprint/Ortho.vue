<script setup lang="ts">
import type { Plan } from '#shared/types/plan'
import { boundsOf, labelSpots, orthoRects, type OrthoView } from '#shared/utils/engine/draw'

/**
 * One flat view, drawn far-to-near from the model so nearer parts hide what's behind them.
 * The plan (top) view shows the top see-through with its glue seams and the base dashed beneath.
 */
const props = defineProps<{ plan: Plan, view: OrthoView, k: number, x?: number, y?: number, dims?: boolean, balloons?: boolean }>()
const NAMES = { front: 'FRONT', side: 'RIGHT SIDE', top: 'PLAN (TOP SEE-THROUGH, BASE DASHED)' } as const

const rects = computed(() => orthoRects(props.plan, props.view))
const b = computed(() => boundsOf(rects.value))
const k = computed(() => props.k)
const X = (v: number) => (v - b.value.minX) * k.value
const Y = (v: number) => (v - b.value.minY) * k.value
const W = computed(() => (b.value.maxX - b.value.minX) * k.value)
const H = computed(() => (b.value.maxY - b.value.minY) * k.value)
const seeThrough = computed(() => props.view === 'top' && props.plan.spec.kind === 'table')
const draw = computed(() => {
  const list = rects.value.map(r => ({
    ...r, sx: X(r.x), sy: Y(r.y), sw: Math.max(r.w * k.value, 0.6), sh: Math.max(r.h * k.value, 0.6),
    pts: r.poly?.map(([u, v]) => `${X(u)},${Y(v)}`).join(' '),
    seamYs: r.seams?.map(Y)
  }))
  // See-through plan: base first, dashed; the top last, as an outline
  return seeThrough.value ? [...list.filter(r => !r.isTop), ...list.filter(r => r.isTop)] : list
})
const spots = computed(() => labelSpots(seeThrough.value ? rects.value.filter(r => !r.isTop) : rects.value, 14 / k.value)
  .map(s => ({ ...s, x: X(s.x), y: Y(s.y) })))

/** Model value to view coordinate, for a chain along h or v */
function toView(axis: 'h' | 'v', m: number) {
  if (axis === 'h') return X(m)
  return Y(-m) // heights (front/side) and depth (top) are stored as -value in the view's y
}
const chains = computed(() => {
  if (!props.dims) return []
  return props.plan.dims.filter(d => d.view === props.view).map((d) => {
    const marks = d.marks.map(m => toView(d.axis, m))
    let at = 0, edge: number | undefined
    if (d.side === 'below') { edge = H.value; at = H.value + 30 + d.row * 30 }
    else if (d.side === 'above') { edge = 0; at = -30 - d.row * 30 }
    else if (d.side === 'left') { edge = 0; at = -30 - d.row * 30 }
    else if (d.side === 'right') { edge = W.value; at = W.value + 30 + d.row * 30 }
    else at = toView(d.axis === 'h' ? 'v' : 'h', d.at ?? 0)
    return { dir: d.axis, at, edge, marks, real: d.marks, labels: d.labels }
  })
})
const captionY = computed(() => {
  const below = props.plan.dims.filter(d => props.dims && d.view === props.view && d.side === 'below')
  return H.value + (below.length ? 30 + Math.max(...below.map(d => d.row)) * 30 + 26 : 22)
})
</script>

<template>
  <g :transform="`translate(${x ?? 0} ${y ?? 0})`">
    <template v-for="(r, i) in draw" :key="i">
      <polygon v-if="r.pts" :points="r.pts" class="bp-part" :class="{ 'bp-hidden': seeThrough && !r.isTop }"><title>{{ r.letter }} {{ r.name }}</title></polygon>
      <rect v-else :x="r.sx" :y="r.sy" :width="r.sw" :height="r.sh" class="bp-part" :class="{ 'bp-hidden': seeThrough && !r.isTop, 'bp-glass': seeThrough && r.isTop }"><title>{{ r.letter }} {{ r.name }}</title></rect>
      <template v-if="r.seamYs">
        <path v-for="(sy, j) in r.seamYs" :key="j" :d="`M${r.sx} ${sy}h${r.sw}`" class="bp-seam" />
      </template>
    </template>
    <!-- Centerlines on the plan view -->
    <template v-if="view === 'top'">
      <path :d="`M${W / 2} -12V${H + 12}M-12 ${H / 2}H${W + 12}`" class="bp-center" />
    </template>
    <template v-for="s in spots" :key="s.letter">
      <template v-if="balloons">
        <path :d="`M${s.x} ${s.y}l14 -14`" class="bp-thin" />
        <circle :cx="s.x" :cy="s.y" r="1.8" class="bp-arrow" style="fill: var(--bp-line)" />
        <circle :cx="s.x + 23" :cy="s.y - 23" r="10" class="bp-balloon" />
        <text :x="s.x + 23" :y="s.y - 19" text-anchor="middle" class="bp-letter">{{ s.letter }}</text>
      </template>
      <text v-else :x="s.x" :y="s.y + 4" text-anchor="middle" class="bp-letter">{{ s.letter }}</text>
    </template>
    <BlueprintChain v-for="(c, i) in chains" :key="`c${i}`" v-bind="c" />
    <text :x="W / 2" :y="captionY" text-anchor="middle" class="bp-caption">{{ NAMES[view] }}</text>
  </g>
</template>
