<script setup lang="ts">
import type { Plan } from '#shared/types/plan'
import { viewSize, type OrthoView } from '#shared/utils/engine/draw'

/** One view on its own, sized to read on a phone (about 300 paper units across) */
const props = defineProps<{ plan: Plan, view: OrthoView | 'iso' }>()
const box = computed(() => {
  if (props.view === 'iso') return { k: 0, vb: '0 0 400 300' }
  const s = viewSize(props.plan, props.view)
  const k = Math.min(300 / s.w, 260 / s.h)
  return { k, vb: `-66 -58 ${s.w * k + 132} ${s.h * k + 134}` }
})
const label = { front: 'Front view', side: 'Right side view', top: 'Top view', iso: 'Isometric view' }
</script>

<template>
  <figure class="bp bp-card overflow-hidden rounded-[14px]">
    <svg :viewBox="box.vb" class="block h-auto w-full" role="img" :aria-label="`${label[view]} of the ${plan.spec.name}`">
      <BlueprintIso v-if="view === 'iso'" :plan="plan" :x="0" :y="0" :w="400" :h="300" />
      <BlueprintOrtho v-else :plan="plan" :view="view" :k="box.k" dims />
    </svg>
  </figure>
</template>

<style>
.bp-card .bp-dim-text { font-size: 16px; }
.bp-card .bp-letter, .bp-card .bp-caption { font-size: 14px; }
</style>
