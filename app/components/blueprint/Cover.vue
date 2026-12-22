<script setup lang="ts">
import type { Plan } from '#shared/types/plan'
import { describeDesign } from '#shared/utils/engine/describe'

/** Cover sheet: the whole piece large, and what it is in plain words, to hold up against the product photo */
const props = defineProps<{ plan: Plan }>()
const facts = computed(() => describeDesign(props.plan.spec, props.plan))
const nameLines = computed(() => {
  const big = wrapText(props.plan.spec.name, 300, 26 * 1.12, 3)
  return big.at(-1)?.endsWith('…') ? wrapText(props.plan.spec.name, 300, 20 * 1.12, 4) : big
})
const nameSize = computed(() => (wrapText(props.plan.spec.name, 300, 26 * 1.12, 3).at(-1)?.endsWith('…') ? 20 : 26))
const lines = computed(() => facts.value.map(f => ({ label: f.label.toUpperCase(), lines: wrapText(f.text, 300, 13.5, 4) })))
const rows = computed(() => {
  let y = 40 + nameLines.value.length * (nameSize.value + 6) + 26
  return lines.value.map((f) => { const r = { ...f, y }; y += 20 + f.lines.length * 18 + 12; return r })
})
</script>

<template>
  <svg viewBox="0 0 1050 700" class="h-full w-full" role="img" :aria-label="`${plan.spec.name}: 3D view and description`">
    <BlueprintIso :plan="plan" :x="10" :y="10" :w="690" :h="680" :caption="false" :letters="false" />
    <path d="M718 20V680" class="bp-thin" opacity="0.5" />
    <g transform="translate(740 0)">
      <text v-for="(l, i) in nameLines" :key="i" x="0" :y="50 + i * (nameSize + 6)" class="bp-label" :style="{ fontSize: `${nameSize}px`, fontWeight: 800 }" v-bind="fitText(l, 300, nameSize * 1.12)">{{ l }}</text>
      <g v-for="r in rows" :key="r.label">
        <text x="0" :y="r.y" class="bp-note" style="letter-spacing: 0.06em">{{ r.label }}</text>
        <text v-for="(t, j) in r.lines" :key="j" x="0" :y="r.y + 20 + j * 18" class="bp-label" style="font-size: 13.5px; font-weight: 500">{{ t }}</text>
      </g>
    </g>
  </svg>
</template>
