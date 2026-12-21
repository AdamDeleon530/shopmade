<script setup lang="ts">
import type { Part } from '#shared/types/plan'
import { fmtIn } from '#shared/utils/engine/fraction'

/** One part drawn flat (length across, width up) with its sizes, thickness and grain */
const props = defineProps<{ part: Part, x: number, y: number, w: number, h: number }>()
const MAKE: Record<Part['make'], string> = { 'as-is': 'Cut to length', rip: 'Rip, then cut', 'glue-up': 'Glue up', 'cut-from-sheet': 'Cut from sheet', buy: 'Buy' }
const g = computed(() => {
  const p = props.part
  const room = { w: props.w - 70, h: props.h - 142 }
  const k = Math.min(room.w / p.l, room.h / p.w)
  const rw = p.l * k, rh = Math.max(p.w * k, 16)
  const rx = props.x + 44 + (room.w - rw) / 2
  const ry = props.y + 52 + (room.h - rh) / 2
  return { rx, ry, rw, rh }
})
/** Notes wrapped to the cell: two lines at most */
const noteLines = computed(() => {
  const words = (props.part.notes ?? '').split(/\s+/).filter(Boolean)
  const max = Math.floor((props.w - 28) / 5.6)
  const lines: string[] = ['']
  for (const w of words) {
    const cur = lines[lines.length - 1]!
    if ((cur + ' ' + w).trim().length <= max) lines[lines.length - 1] = (cur + ' ' + w).trim()
    else if (lines.length < 2) lines.push(w)
    else { lines[1] = lines[1]!.slice(0, max - 1).replace(/\s*\S*$/, '') + '…'; break }
  }
  return lines.filter(Boolean)
})
</script>

<template>
  <g>
    <rect :x="x + 4" :y="y + 4" :width="w - 8" :height="h - 8" class="bp-thin" opacity="0.35" rx="4" />
    <circle :cx="x + 22" :cy="y + 24" r="12" class="bp-thin" />
    <text :x="x + 22" :y="y + 28.5" text-anchor="middle" class="bp-letter">{{ part.letter }}</text>
    <text :x="x + 42" :y="y + 22" class="bp-label">{{ part.name }}<tspan class="bp-note"> × {{ part.qty }}</tspan></text>
    <text :x="x + 42" :y="y + 38" class="bp-note">{{ MAKE[part.make] }}: {{ part.stock.name }}, {{ fmtIn(part.t) }} thick</text>
    <rect :x="g.rx" :y="g.ry" :width="g.rw" :height="g.rh" class="bp-part" />
    <!-- Grain runs along the length -->
    <template v-if="part.make !== 'buy'">
      <path :d="`M${g.rx + g.rw * 0.3} ${g.ry + g.rh / 2 + (g.rh >= 34 && g.rw > 120 ? 6 : 0)}H${g.rx + g.rw * 0.7}m-6 -3l6 3l-6 3`" class="bp-grain" />
      <text v-if="g.rh >= 34 && g.rw > 120" :x="g.rx + g.rw / 2" :y="g.ry + g.rh / 2 - 3" text-anchor="middle" class="bp-note">GRAIN</text>
    </template>
    <BlueprintDim dir="h" :x1="g.rx" :y1="g.ry + g.rh" :x2="g.rx + g.rw" :y2="g.ry + g.rh" :at="g.ry + g.rh + 22" :text="fmtIn(part.l)" />
    <BlueprintDim dir="v" :x1="g.rx" :y1="g.ry" :x2="g.rx" :y2="g.ry + g.rh" :at="g.rx - 18" :text="fmtIn(part.w)" />
    <text v-for="(line, i) in noteLines" :key="i" :x="x + 14" :y="y + h - 30 + i * 14" class="bp-note">{{ line }}</text>
  </g>
</template>
