<script setup lang="ts">
import type { Plan } from '#shared/types/plan'
import type { OverallLayout } from '#shared/utils/engine/draw'

/** Sheet 1: top, front and right side views to scale, plus the isometric */
defineProps<{ plan: Plan, layout: OverallLayout }>()
</script>

<template>
  <svg viewBox="0 0 1050 700" class="h-full w-full" role="img" :aria-label="`Front, side, top and isometric views of the ${plan.spec.name}`">
    <BlueprintOrtho :plan="plan" view="top" :k="layout.k" :x="layout.top.x" :y="layout.top.y" dims />
    <BlueprintOrtho :plan="plan" view="front" :k="layout.k" :x="layout.front.x" :y="layout.front.y" dims />
    <BlueprintOrtho :plan="plan" view="side" :k="layout.k" :x="layout.side.x" :y="layout.side.y" dims />
    <BlueprintIso :plan="plan" v-bind="layout.iso" />
  </svg>
</template>
