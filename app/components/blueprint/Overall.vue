<script setup lang="ts">
import type { Plan } from '#shared/types/plan'
import type { OverallLayout } from '#shared/utils/engine/draw'

/** Sheet 1: top, front and right side views to scale, plus the isometric */
defineProps<{ plan: Plan, layout: OverallLayout }>()
</script>

<template>
  <svg viewBox="0 0 1050 700" class="h-full w-full" role="img" :aria-label="`Front, side, top and isometric views of the ${plan.spec.name}`">
    <BlueprintOrtho :plan="plan" view="top" :k="layout.k" :x="layout.top.x" :y="layout.top.y" dims balloons />
    <BlueprintOrtho :plan="plan" view="front" :k="layout.k" :x="layout.front.x" :y="layout.front.y" dims balloons />
    <BlueprintOrtho :plan="plan" view="side" :k="layout.k" :x="layout.side.x" :y="layout.side.y" dims balloons />
    <BlueprintIso :plan="plan" v-bind="layout.iso" />
    <g v-if="layout.free" :transform="`translate(${layout.free.x + 10} ${layout.free.y + 16})`">
      <text x="0" y="0" class="bp-caption">GENERAL NOTES</text>
      <text v-for="(n, i) in plan.notes.slice(0, Math.floor((layout.free.h - 24) / 17))" :key="i" x="0" :y="22 + i * 17" class="bp-note" style="font-size: 12px">{{ i + 1 }}. {{ n }}</text>
    </g>
  </svg>
</template>
