<script setup lang="ts">
import { fmtIn } from '#shared/utils/engine/fraction'

/**
 * A chain of dimensions along one line: arrows at every mark, each span sized, optional words after
 * the size. Coordinates are paper units; `edge` is where extension lines start (the drawing's edge).
 */
const props = defineProps<{ dir: 'h' | 'v', at: number, marks: number[], real: number[], labels?: Array<string | null | undefined>, edge?: number }>()
const A = 6
const spans = computed(() => props.marks.slice(0, -1).map((m, i) => {
  const a = Math.min(m, props.marks[i + 1]!), b = Math.max(m, props.marks[i + 1]!)
  const label = props.labels?.[i]
  const text = label === null ? '' : `${fmtIn(Math.abs(props.real[i + 1]! - props.real[i]!))}${label ? ` ${label}` : ''}`
  const room = b - a
  const width = text.length * 7.4
  return { a, b, text, fits: width + 8 < room, mid: (a + b) / 2, zero: Math.abs(props.real[i + 1]! - props.real[i]!) < 0.01 }
}))
const away = computed(() => (props.edge == null ? -1 : props.at > props.edge ? 1 : -1))
/** Horizontal spans too short for their words: alternate the words above and below the line */
const hRow = computed(() => {
  let flip = false
  return spans.value.map((s) => { if (s.fits) return false; flip = !flip; return !flip })
})
/** Vertical spans too short for their words: put the words beside the line, pushed apart so they never touch */
const vText = computed(() => {
  let last = -Infinity
  return spans.value.map((s) => {
    if (s.fits || !s.text) return { y: s.mid }
    const y = Math.max(s.mid + 4, last + 14)
    last = y
    return { y }
  })
})
</script>

<template>
  <g>
    <template v-if="edge != null">
      <path v-for="(m, i) in marks" :key="`e${i}`" class="bp-dim-line" opacity="0.6"
            :d="dir === 'h' ? `M${m} ${edge + 4 * away}V${at + 4 * away}` : `M${edge + 4 * away} ${m}H${at + 4 * away}`" />
    </template>
    <path class="bp-dim-line" :d="dir === 'h' ? `M${Math.min(...marks)} ${at}H${Math.max(...marks)}` : `M${at} ${Math.min(...marks)}V${Math.max(...marks)}`" />
    <template v-for="(s, i) in spans" :key="i">
      <template v-if="s.zero" />
      <template v-else-if="s.b - s.a >= 2 * A + 2">
        <polygon class="bp-arrow" :points="dir === 'h' ? `${s.a},${at} ${s.a + A},${at - 2.2} ${s.a + A},${at + 2.2}` : `${at},${s.a} ${at - 2.2},${s.a + A} ${at + 2.2},${s.a + A}`" />
        <polygon class="bp-arrow" :points="dir === 'h' ? `${s.b},${at} ${s.b - A},${at - 2.2} ${s.b - A},${at + 2.2}` : `${at},${s.b} ${at - 2.2},${s.b - A} ${at + 2.2},${s.b - A}`" />
      </template>
      <template v-else>
        <path class="bp-dim-line" :d="dir === 'h' ? `M${s.a} ${at - 4}V${at + 4}M${s.b} ${at - 4}V${at + 4}` : `M${at - 4} ${s.a}H${at + 4}M${at - 4} ${s.b}H${at + 4}`" />
      </template>
      <template v-if="s.text && !s.zero">
        <text v-if="dir === 'h'" :x="s.mid" :y="s.fits ? at - 5 : (hRow[i] ? at + 15 : at - 5)" text-anchor="middle" class="bp-dim-text">{{ s.text }}</text>
        <text v-else-if="s.fits" :x="at + (away > 0 ? 15 : -5)" :y="s.mid" :transform="`rotate(-90 ${at + (away > 0 ? 15 : -5)} ${s.mid})`" text-anchor="middle" class="bp-dim-text">{{ s.text }}</text>
        <text v-else :x="away > 0 ? at + 8 : at - 8" :y="vText[i]!.y" :text-anchor="away > 0 ? 'start' : 'end'" class="bp-dim-text">{{ s.text }}</text>
      </template>
    </template>
  </g>
</template>
