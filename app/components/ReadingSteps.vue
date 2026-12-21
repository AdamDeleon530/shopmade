<script setup lang="ts">
import type { ReadingStep } from '#shared/types/steps'

defineProps<{ steps: ReadingStep[] }>()
</script>

<template>
  <ol class="grid gap-3.5" aria-label="Progress">
    <li :data-state="s.state" v-for="s in steps" :key="s.label" class="grid grid-cols-[24px_minmax(0,1fr)] gap-3 items-start">
      <span
        class="mt-0.5 grid size-[22px] place-items-center rounded-full text-[12px] font-bold"
        :class="{
          'bg-[#22704A] text-white': s.state === 'done',
          'border-2 border-blueprint-600': s.state === 'now',
          'border-2 border-rule': s.state === 'todo' || s.state === 'later',
          'bg-pencil text-white': s.state === 'problem'
        }"
        :aria-label="s.state === 'done' ? 'Done' : s.state === 'now' ? 'In progress' : s.state === 'problem' ? 'Needs you' : 'Not started'"
      >
        <template v-if="s.state === 'done'">✓</template>
        <template v-else-if="s.state === 'problem'">!</template>
      </span>
      <span>
        <span :class="s.state === 'later' || s.state === 'todo' ? 'text-graphite' : ''">{{ s.label }}</span>
        <span v-if="s.detail" class="block text-[14px] text-graphite">{{ s.detail }}</span>
        <span v-if="s.state === 'now'" class="mt-2 block h-3 w-4/5 rounded-full bg-rule motion-safe:animate-pulse" aria-hidden="true" />
      </span>
    </li>
  </ol>
</template>
