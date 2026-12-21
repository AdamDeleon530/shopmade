<script setup lang="ts">
import type { Decision, PhotoAnswers, PhotoCheck } from '#shared/types/photoCheck'

const props = defineProps<{ check: PhotoCheck }>()
/** Only the customer's changes; the reviewer's decisions are the default */
const answers = defineModel<PhotoAnswers>('answers', { default: () => ({}) })

const NOT_SURE = /^not sure/i
/** The reviewer's answer; checks saved before the reviewer get the simplest option, as the server does */
const decision = (id: string): Decision | undefined => {
  const d = props.check.decisions?.find(x => x.id === id)
  if (d) return d
  const q = props.check.questions.find(x => x.id === id)
  const first = q?.options.find(o => !NOT_SURE.test(o))
  return first ? { id, answer: first, reason: 'We went with the simplest build.', by: 'simplest' } : undefined
}
const chosen = (id: string) => answers.value[id] || decision(id)?.answer
function choose(id: string, option: string) {
  const next = { ...answers.value }
  if (option === decision(id)?.answer) delete next[id]
  else next[id] = option
  answers.value = next
}
const changed = computed(() => Object.keys(answers.value).length)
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

    <!-- The reviewer answered these so you don't have to; tap a different answer to change the plan -->
    <div v-if="check.questions.length" class="mt-6">
      <h3 class="text-[18px] font-semibold">Decided for you</h3>
      <p class="text-[14px] text-graphite">
        A reviewer checked the photos and settled these. Tap a different answer if you know better; the plan updates.
        <template v-if="changed"> You changed {{ changed }}.</template>
      </p>
      <ol class="mt-4 grid gap-3">
        <li v-for="q in check.questions" :key="q.id" class="rounded-[16px] border-[1.5px] p-4" :class="answers[q.id] ? 'border-blueprint-300 bg-blueprint-50 dark:border-blueprint-700 dark:bg-blueprint-950' : 'border-rule bg-sheet'">
          <fieldset>
            <legend class="font-semibold text-[16px]">{{ q.question }}</legend>
            <p class="mt-1 text-[14px] text-graphite">
              <template v-if="answers[q.id]">You chose this.</template>
              <template v-else-if="decision(q.id)">{{ decision(q.id)!.by === 'reviewer' ? 'From the photos:' : 'Photos don\'t show it:' }} {{ decision(q.id)!.reason }}</template>
              <span class="block">What it changes: {{ q.why }}</span>
            </p>
            <div class="mt-3 flex flex-wrap gap-2">
              <UButton
                v-for="o in q.options.filter(x => !NOT_SURE.test(x))" :key="o"
                :variant="chosen(q.id) === o ? 'solid' : 'outline'"
                :color="chosen(q.id) === o ? 'primary' : 'neutral'"
                class="min-h-11"
                :aria-pressed="chosen(q.id) === o"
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
