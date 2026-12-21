<script setup lang="ts">
import type { PhotoAnswers, PhotoCheck } from '#shared/types/photoCheck'

const props = defineProps<{ check: PhotoCheck }>()
const answers = defineModel<PhotoAnswers>('answers', { default: () => ({}) })

const open = computed(() => props.check.questions.filter(q => !answers.value[q.id]).length)
function choose(id: string, option: string) {
  answers.value = { ...answers.value, [id]: answers.value[id] === option ? '' : option }
}
const photoList = (n: number[]) => n.length ? `Photo${n.length > 1 ? 's' : ''} ${n.join(', ')}` : ''
</script>

<template>
  <section aria-labelledby="check-title" class="mt-10">
    <h2 id="check-title" class="stamp text-[28px]">What the photos show</h2>
    <p class="mt-1 text-graphite text-[15px]">
      {{ check.item }}<template v-if="check.style">, {{ check.style }}</template>.
      Read twice, independently, from {{ check.photoCount }} photo{{ check.photoCount > 1 ? 's' : '' }}, and planned with lumber and plywood you can buy at a home center.
    </p>

    <!-- Credit the creator when the photos look like published plans -->
    <p v-if="check.source?.likelyPublishedPlans" class="mt-4 rounded-[10px] border-[1.5px] border-tape bg-tape-soft/60 p-3 text-[15px]">
      These photos look like they come from published plans ({{ check.source.text }}). If the creator sells plans, buying theirs supports them and gets you their exact measurements.
    </p>

    <!-- Questions first: they change the build -->
    <div v-if="check.questions.length" class="mt-6">
      <h3 class="text-[18px] font-semibold">
        {{ open ? `${open} question${open > 1 ? 's' : ''} before we draw it` : 'All questions answered' }}
      </h3>
      <p class="text-[14px] text-graphite">Only things that change your cut list. Answer from the photo, or pick "Not sure" and we'll use the simplest way to build it.</p>
      <ol class="mt-4 grid gap-4">
        <li v-for="q in check.questions" :key="q.id" class="rounded-[16px] border-[1.5px] p-4" :class="answers[q.id] ? 'border-rule bg-sheet' : 'border-blueprint-300 bg-blueprint-50 dark:border-blueprint-700 dark:bg-blueprint-950'">
          <fieldset>
            <legend class="font-semibold text-[16px]">{{ q.question }}</legend>
            <p class="mt-1 text-[14px] text-graphite">
              <span class="font-medium">What it changes:</span> {{ q.why }}
            </p>
            <div class="mt-3 flex flex-wrap gap-2">
              <UButton
                v-for="o in q.options" :key="o"
                :variant="answers[q.id] === o ? 'solid' : 'outline'"
                :color="answers[q.id] === o ? 'primary' : 'neutral'"
                class="min-h-11"
                :aria-pressed="answers[q.id] === o"
                @click="choose(q.id, o)"
              >
                {{ o }}
              </UButton>
            </div>
          </fieldset>
        </li>
      </ol>
    </div>

    <!-- Agreed parts -->
    <h3 class="mt-8 text-[18px] font-semibold">Parts both readings agree on</h3>
    <!-- Phones: one card per part -->
    <ul class="mt-3 grid gap-2 sm:hidden">
      <li v-for="p in check.parts" :key="p.name" class="rounded-[14px] border-[1.5px] border-rule p-4">
        <p class="flex justify-between gap-3 font-medium"><span>{{ p.name }}</span><span class="tabular-nums text-graphite">× {{ p.count }}</span></p>
        <p class="mt-1">{{ p.shape }}</p>
        <p class="mt-1 text-[14px] text-graphite">Build from {{ p.material }}<template v-if="p.joinery && p.joinery !== 'not visible'">, joined with {{ p.joinery }}</template><template v-if="photoList(p.photos)">. {{ photoList(p.photos) }}</template></p>
        <p v-if="p.confidence === 'low'" class="mt-1 text-[14px] text-pencil">Hard to see; double-check this part</p>
      </li>
      <li v-if="!check.parts.length" class="text-graphite">The readings didn't agree on any part yet. Answer the questions above.</li>
    </ul>
    <div class="mt-3 hidden overflow-x-auto rounded-[16px] border-[1.5px] border-rule sm:block">
      <table class="w-full text-left text-[15px]">
        <thead class="bg-sheet text-[13.5px] text-graphite">
          <tr><th class="p-3 font-medium">Part</th><th class="p-3 font-medium">Qty</th><th class="p-3 font-medium">Shape and build</th><th class="p-3 font-medium">Build from</th></tr>
        </thead>
        <tbody>
          <tr v-for="p in check.parts" :key="p.name" class="border-t border-rule align-top">
            <td class="p-3">
              <span class="font-medium">{{ p.name }}</span>
              <span v-if="photoList(p.photos)" class="block text-[13px] text-graphite">{{ photoList(p.photos) }}</span>
            </td>
            <td class="p-3 tabular-nums">{{ p.count }}</td>
            <td class="p-3">
              {{ p.shape }}
              <span v-if="p.joinery && p.joinery !== 'not visible'" class="block text-[13.5px] text-graphite">Joined with {{ p.joinery }}</span>
              <span v-if="p.confidence === 'low'" class="block text-[13.5px] text-pencil">Hard to see; double-check this part</span>
            </td>
            <td class="p-3">{{ p.material }}</td>
          </tr>
          <tr v-if="!check.parts.length"><td colspan="4" class="p-4 text-graphite">The readings didn't agree on any part yet. Answer the questions above.</td></tr>
        </tbody>
      </table>
    </div>

    <!-- Upgrades never change the photo-faithful design -->
    <div v-if="check.upgrades.length" class="mt-8">
      <h3 class="text-[18px] font-semibold">Not in the photo, worth considering</h3>
      <p class="text-[14px] text-graphite">Suggestions only. Your plan matches the photo unless you add these later.</p>
      <ul class="mt-3 grid gap-2">
        <li v-for="u in check.upgrades" :key="u.title" class="rounded-[10px] border border-dashed border-rule p-3">
          <span class="font-medium">{{ u.title }}.</span> <span class="text-graphite">{{ u.why }}</span>
        </li>
      </ul>
    </div>
  </section>
</template>
