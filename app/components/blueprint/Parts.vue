<script setup lang="ts">
import type { PartCellPlace } from '~/utils/partPages'

/** One sheet of part drawings, laid out by partPages() */
defineProps<{ cells: PartCellPlace[] }>()
</script>

<template>
  <svg viewBox="0 0 1050 700" class="h-full w-full" role="img" :aria-label="`Part drawings: ${cells.map(c => c.part.letter).join(', ')}`">
    <BlueprintPartCell v-for="c in cells" :key="c.part.letter" :part="c.part" :x="c.x" :y="c.y" :w="c.w" :h="c.h" />
  </svg>
</template>
