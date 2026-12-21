<script setup lang="ts">
import type { Plan } from '#shared/types/plan'

/** Exploded view with callouts, and a parts key beside it */
defineProps<{ plan: Plan }>()
</script>

<template>
  <svg viewBox="0 0 1050 700" class="h-full w-full" role="img" :aria-label="`Exploded view of the ${plan.spec.name} with lettered parts`">
    <BlueprintIso :plan="plan" :x="0" :y="0" :w="770" :h="690" exploded balloons />
    <g transform="translate(790 30)">
      <text x="0" y="0" class="bp-caption">PARTS</text>
      <g v-for="(p, i) in plan.parts" :key="p.letter" :transform="`translate(0 ${22 + i * 26})`">
        <circle cx="10" cy="0" r="10" class="bp-balloon" />
        <text x="10" y="4" text-anchor="middle" class="bp-letter">{{ p.letter }}</text>
        <text x="28" y="4" class="bp-label" style="font-size: 12.5px">{{ p.name }}<tspan class="bp-note"> × {{ p.qty }}</tspan></text>
      </g>
    </g>
  </svg>
</template>
