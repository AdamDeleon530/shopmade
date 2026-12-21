<script setup lang="ts">
/** A dimension: extension lines from the two measured points, a line with arrowheads, and the size */
const props = defineProps<{ x1: number, y1: number, x2: number, y2: number, dir: 'h' | 'v', at: number, text: string }>()
const A = 6 // arrowhead length
const g = computed(() => {
  const { x1, y1, x2, y2, dir, at } = props
  if (dir === 'h') {
    const away = at > Math.max(y1, y2) ? 1 : -1
    const a = Math.min(x1, x2), b = Math.max(x1, x2)
    return {
      ext: [`M${x1} ${y1 + 3 * away}V${at + 4 * away}`, `M${x2} ${y2 + 3 * away}V${at + 4 * away}`],
      line: `M${a} ${at}H${b}`,
      arrows: [`${a},${at} ${a + A},${at - 2.2} ${a + A},${at + 2.2}`, `${b},${at} ${b - A},${at - 2.2} ${b - A},${at + 2.2}`],
      tx: (a + b) / 2, ty: at + (away > 0 ? 15 : -5), rot: ''
    }
  }
  const away = at > Math.max(x1, x2) ? 1 : -1
  const a = Math.min(y1, y2), b = Math.max(y1, y2)
  const tx = at + (away > 0 ? 15 : -5), ty = (a + b) / 2
  return {
    ext: [`M${x1 + 3 * away} ${y1}H${at + 4 * away}`, `M${x2 + 3 * away} ${y2}H${at + 4 * away}`],
    line: `M${at} ${a}V${b}`,
    arrows: [`${at},${a} ${at - 2.2},${a + A} ${at + 2.2},${a + A}`, `${at},${b} ${at - 2.2},${b - A} ${at + 2.2},${b - A}`],
    tx, ty, rot: `rotate(-90 ${tx} ${ty})`
  }
})
</script>

<template>
  <g>
    <path v-for="(d, i) in g.ext" :key="i" :d="d" class="bp-dim-line" opacity="0.7" />
    <path :d="g.line" class="bp-dim-line" />
    <polygon v-for="(p, i) in g.arrows" :key="`a${i}`" :points="p" class="bp-arrow" />
    <text :x="g.tx" :y="g.ty" :transform="g.rot || undefined" text-anchor="middle" class="bp-dim-text">{{ text }}</text>
  </g>
</template>
