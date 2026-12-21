<script setup lang="ts">
import type { Plan } from '#shared/types/plan'

/** General notes and build steps */
defineProps<{ plan: Plan }>()
</script>

<template>
  <div class="notes">
    <section>
      <h3>General notes</h3>
      <ol><li v-for="(n, i) in plan.notes" :key="i">{{ n }}</li></ol>
      <h3 class="mt">Checks</h3>
      <ul><li v-for="c in plan.checks" :key="c.id"><b>{{ c.title }}.</b> {{ c.detail }}</li></ul>
    </section>
    <section>
      <h3>Build steps</h3>
      <ol><li v-for="(s, i) in plan.steps" :key="i">{{ s }}</li></ol>
    </section>
  </div>
</template>

<style scoped>
.notes { display: grid; grid-template-columns: 1fr 1fr; gap: 2.6cqw; height: 100%; padding: 1.6cqw 1.8cqw; font-size: 1.15cqw; line-height: 1.45; color: var(--bp-text); overflow: hidden; }
h3 { font-size: 1.6cqw; font-weight: 800; margin: 0 0 0.8cqw; }
.mt { margin-top: 1.6cqw; }
ol, ul { margin: 0; padding-left: 1.6cqw; display: grid; gap: 0.5cqw; }
ul { list-style: disc; }
b { font-weight: 700; }
</style>
