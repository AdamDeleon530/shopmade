<script setup lang="ts">
import type { Plan } from '#shared/types/plan'
import { inPolygon, isoBounds, isoBoxes } from '#shared/utils/engine/draw'

/** The isometric, fitted into a cell. Faces are drawn in depth-buffer order (see isoBoxes). */
const props = defineProps<{ plan: Plan, x: number, y: number, w: number, h: number, caption?: boolean, exploded?: boolean, balloons?: boolean, letters?: boolean }>()
const boxes = computed(() => isoBoxes(props.plan, props.exploded))
const fit = computed(() => {
  const b = isoBounds(boxes.value)
  const pad = props.balloons ? 40 : 8
  const room = { w: props.w - 2 * pad, h: props.h - pad - (props.caption === false ? 16 : 40) }
  const k = Math.min(room.w / (b.maxX - b.minX), room.h / (b.maxY - b.minY))
  const ox = props.x + (props.w - (b.maxX - b.minX) * k) / 2 - b.minX * k
  const oy = props.y + pad - b.minY * k
  return { k, ox, oy, bottom: (b.maxY - b.minY) * k + props.y + pad }
})
const P = (p: [number, number]) => `${fit.value.ox + p[0] * fit.value.k},${fit.value.oy + p[1] * fit.value.k}`
const faces = computed(() => boxes.value.flatMap(b => b.faces.map(f => ({ side: f.side, pts: f.pts.map(P).join(' '), letter: b.letter }))))

// Letter each part once, on its biggest piece that nothing nearer covers
const spots = computed(() => {
  const best = new Map<string, { x: number, y: number, area: number }>()
  const list = boxes.value
  list.forEach((b, i) => {
    const cx = b.hull.reduce((s, p) => s + p[0], 0) / b.hull.length
    const cy = b.hull.reduce((s, p) => s + p[1], 0) / b.hull.length
    if (list.slice(i + 1).some(o => inPolygon(cx, cy, o.hull))) return
    const xs = b.hull.map(p => p[0]), ys = b.hull.map(p => p[1])
    const area = (Math.max(...xs) - Math.min(...xs)) * (Math.max(...ys) - Math.min(...ys)) * fit.value.k ** 2
    if (area < 260) return
    if ((best.get(b.letter)?.area ?? 0) < area) best.set(b.letter, { x: fit.value.ox + cx * fit.value.k, y: fit.value.oy + cy * fit.value.k, area })
  })
  return [...best.entries()].map(([letter, s]) => ({ letter, ...s }))
})
</script>

<template>
  <g>
    <polygon v-for="(f, i) in faces" :key="i" :points="f.pts" class="bp-face" :class="f.side" />
    <template v-for="s in letters === false ? [] : spots" :key="s.letter">
      <template v-if="balloons">
        <path :d="`M${s.x} ${s.y}l-16 -16`" class="bp-thin" />
        <circle :cx="s.x" :cy="s.y" r="1.8" style="fill: var(--bp-line)" />
        <circle :cx="s.x - 25" :cy="s.y - 25" r="10" class="bp-balloon" />
        <text :x="s.x - 25" :y="s.y - 21" text-anchor="middle" class="bp-letter">{{ s.letter }}</text>
      </template>
      <text v-else :x="s.x" :y="s.y + 4" text-anchor="middle" class="bp-letter">{{ s.letter }}</text>
    </template>
    <text v-if="caption !== false" :x="x + w / 2" :y="Math.min(fit.bottom + 24, y + h - 4)" text-anchor="middle" class="bp-caption">{{ exploded ? 'EXPLODED VIEW, NOT TO SCALE' : 'ISOMETRIC, NOT TO SCALE' }}</text>
  </g>
</template>
