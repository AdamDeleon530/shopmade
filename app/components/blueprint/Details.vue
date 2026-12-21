<script setup lang="ts">
import type { Detail } from '#shared/types/plan'

/** Joinery details, up to four per sheet in a 2 × 2 grid, tagged A, B, C… */
defineProps<{ details: Detail[], start: number }>()
</script>

<template>
  <svg viewBox="0 0 1050 700" class="h-full w-full" role="img" aria-label="Joinery details">
    <BlueprintDetail v-for="(d, i) in details" :key="i" :d="d" :tag="String.fromCharCode(65 + start + i)" :x="(i % 2) * 525" :y="Math.floor(i / 2) * 350" :w="525" :h="350" />
  </svg>
</template>
