<script setup lang="ts">
import type { DiagramReading } from '#shared/types/diagram'

const props = defineProps<{ readings: DiagramReading[] }>()
const piece = defineModel<string>('piece')
const answers = defineModel<Record<string, string>>('answers', { default: () => ({}) })

const pieces = computed(() => props.readings.flatMap(r => r.pieces))
const shown = computed(() => pieces.value.find(p => p.name === piece.value) ?? pieces.value[0])
// Math checks and questions follow the piece being looked at
const checks = computed(() => props.readings.flatMap(r => r.checks).filter(c => c.piece === shown.value?.name))
const questions = computed(() => props.readings.flatMap(r => r.questions).filter(q => !q.piece || q.piece === shown.value?.name))

// Show numbers exactly as the store printed them, so they're easy to check against the drawing
const fmt = (n: number) => `${Math.round(n * 100) / 100}"`
function choose(id: string, o: string) {
  answers.value = { ...answers.value, [id]: answers.value[id] === o ? '' : o }
}
</script>

<template>
  <section aria-labelledby="drawing-title" class="mt-8 rounded-[16px] border-[1.5px] border-rule bg-sheet p-5">
    <div class="flex items-start justify-between gap-4">
      <div>
        <h2 id="drawing-title" class="stamp text-[22px]">From the store's drawing</h2>
        <p class="text-[14px] text-graphite">These numbers were only in a picture on the page. We read every one.</p>
      </div>
      <a :href="readings[0]?.image" target="_blank" rel="noopener" class="shrink-0">
        <img :src="readings[0]?.image" alt="The store's dimension drawing" referrerpolicy="no-referrer" loading="lazy" class="h-20 w-20 rounded-[10px] border border-rule bg-white object-contain">
      </a>
    </div>

    <!-- Sets: pick the piece to build -->
    <fieldset v-if="pieces.length > 1" class="mt-4">
      <legend class="font-semibold">Which piece are you building?</legend>
      <div class="mt-2 flex flex-wrap gap-2">
        <UButton
          v-for="p in pieces" :key="p.name" class="min-h-11"
          :variant="shown?.name === p.name ? 'solid' : 'outline'" :color="shown?.name === p.name ? 'primary' : 'neutral'"
          :aria-pressed="shown?.name === p.name" @click="piece = p.name"
        >
          {{ p.name }}
        </UButton>
      </div>
    </fieldset>

    <div v-if="shown" class="mt-4">
      <p v-if="shown.note" class="text-[14px] text-graphite">{{ shown.note }}</p>
      <ul class="mt-2 grid gap-1.5">
        <li v-for="m in shown.measurements" :key="m.label + m.inches" class="flex items-baseline justify-between gap-3 border-b border-dashed border-rule py-1">
          <span :class="m.certain ? '' : 'text-pencil'">{{ m.label }}<template v-if="!m.certain"> (unclear)</template></span>
          <span class="measure shrink-0">{{ fmt(m.inches) }}</span>
        </li>
      </ul>
    </div>

    <!-- Our own arithmetic on the drawing -->
    <ul v-if="checks.length" class="mt-4 grid gap-2">
      <li v-for="c in checks" :key="c.whole" class="rounded-[10px] p-3 text-[14.5px]" :class="c.ok ? 'bg-film' : 'border-[1.5px] border-pencil/40 bg-pencil/5'">
        <template v-if="c.ok">{{ c.whole }}: {{ c.math }}, matches the drawing.</template>
        <template v-else>
          <span class="font-semibold">The numbers don't quite add up.</span>
          {{ c.math }}, but the drawing says {{ c.printed }}" for {{ c.whole.toLowerCase() }}. Pieces may overlap where they join; measure the real thing before cutting that part.
        </template>
      </li>
    </ul>

    <ol v-if="questions.length" class="mt-4 grid gap-3">
      <li v-for="q in questions" :key="q.id">
        <fieldset>
          <legend class="font-semibold text-[15.5px]">{{ q.question }}</legend>
          <p class="text-[14px] text-graphite">{{ q.why }}</p>
          <div class="mt-2 flex flex-wrap gap-2">
            <UButton
              v-for="o in q.options" :key="o" class="min-h-11"
              :variant="answers[q.id] === o ? 'solid' : 'outline'" :color="answers[q.id] === o ? 'primary' : 'neutral'"
              :aria-pressed="answers[q.id] === o" @click="choose(q.id, o)"
            >
              {{ o }}
            </UButton>
          </div>
        </fieldset>
      </li>
    </ol>
  </section>
</template>
