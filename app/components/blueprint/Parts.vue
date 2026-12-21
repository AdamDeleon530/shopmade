<script setup lang="ts">
import type { Part } from '#shared/types/plan'

/** Part drawings, up to 12 per sheet in a 4 × 3 grid */
const props = defineProps<{ parts: Part[] }>()
const cells = computed(() => props.parts.map((p, i) => ({ p, x: (i % 4) * 262.5, y: Math.floor(i / 4) * 233 })))
</script>

<template>
  <svg viewBox="0 0 1050 700" class="h-full w-full" role="img" :aria-label="`Part drawings: ${parts.map(p => p.letter).join(', ')}`">
    <BlueprintPartCell v-for="c in cells" :key="c.p.letter" :part="c.p" :x="c.x" :y="c.y" :w="262.5" :h="233" />
  </svg>
</template>
