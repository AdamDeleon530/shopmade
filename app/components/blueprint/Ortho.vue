<script setup lang="ts">
import type { Plan } from '#shared/types/plan'
import { boundsOf, labelSpots, orthoRects, type OrthoView } from '#shared/utils/engine/draw'
import { fmtIn } from '#shared/utils/engine/fraction'

/** One flat view, drawn far-to-near from the model so nearer parts hide what's behind them */
const props = defineProps<{ plan: Plan, view: OrthoView, k: number, x?: number, y?: number, dims?: boolean }>()
const NAMES = { front: 'FRONT', side: 'RIGHT SIDE', top: 'TOP' } as const

const rects = computed(() => orthoRects(props.plan, props.view))
const b = computed(() => boundsOf(rects.value))
const W = computed(() => (b.value.maxX - b.value.minX) * props.k)
const H = computed(() => (b.value.maxY - b.value.minY) * props.k)
const draw = computed(() => rects.value.map(r => ({ ...r, x: (r.x - b.value.minX) * props.k, y: (r.y - b.value.minY) * props.k, w: r.w * props.k, h: r.h * props.k })))
const spots = computed(() => labelSpots(rects.value, 16 / props.k).map(s => ({ ...s, x: (s.x - b.value.minX) * props.k, y: (s.y - b.value.minY) * props.k })))
const realW = computed(() => fmtIn(b.value.maxX - b.value.minX))
const realH = computed(() => fmtIn(b.value.maxY - b.value.minY))
</script>

<template>
  <g :transform="`translate(${x ?? 0} ${y ?? 0})`">
    <rect v-for="(r, i) in draw" :key="i" :x="r.x" :y="r.y" :width="Math.max(r.w, 0.5)" :height="Math.max(r.h, 0.5)" class="bp-part"><title>{{ r.letter }} {{ r.name }}</title></rect>
    <text v-for="s in spots" :key="s.letter" :x="s.x" :y="s.y + 4" text-anchor="middle" class="bp-letter">{{ s.letter }}</text>
    <template v-if="dims">
      <template v-if="view === 'top'">
        <BlueprintDim dir="h" :x1="0" :y1="0" :x2="W" :y2="0" :at="-30" :text="realW" />
        <BlueprintDim dir="v" :x1="0" :y1="0" :x2="0" :y2="H" :at="-30" :text="realH" />
      </template>
      <template v-else-if="view === 'front'">
        <BlueprintDim dir="h" :x1="0" :y1="H" :x2="W" :y2="H" :at="H + 30" :text="realW" />
        <BlueprintDim dir="v" :x1="0" :y1="0" :x2="0" :y2="H" :at="-30" :text="realH" />
      </template>
      <template v-else>
        <BlueprintDim dir="h" :x1="0" :y1="H" :x2="W" :y2="H" :at="H + 30" :text="realW" />
        <BlueprintDim dir="v" :x1="W" :y1="0" :x2="W" :y2="H" :at="W + 30" :text="realH" />
      </template>
    </template>
    <text :x="W / 2" :y="view === 'top' ? H + 22 : H + (dims ? 74 : 22)" text-anchor="middle" class="bp-caption">{{ NAMES[view] }}</text>
  </g>
</template>
