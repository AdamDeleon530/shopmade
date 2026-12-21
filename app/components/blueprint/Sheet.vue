<script setup lang="ts">
/**
 * One blueprint sheet: 11 × 8.5 in landscape (drawn in 1/100 in), border, grid and title block.
 * The slot fills the drawing area: 1050 × 700 units starting at (25, 25).
 */
const props = defineProps<{ project: string, title: string, n: number, total: number, scale: string, date: string, rev?: string }>()
// The project name gets two lines and shrinks before it can run into the next box
const projectBig = computed(() => !fitText(props.project, 400, 22 * 1.12).textLength)
const projectLines = computed(() => (projectBig.value ? [props.project] : wrapText(props.project, 400, 17 * 1.12, 2)))
</script>

<template>
  <article class="bp bp-sheet" :aria-label="`Sheet ${n} of ${total}: ${title}`">
    <svg viewBox="0 0 1100 850" class="absolute inset-0 h-full w-full" aria-hidden="true">
      <defs>
        <pattern :id="`bp-grid-${n}`" width="25" height="25" patternUnits="userSpaceOnUse"><path d="M25 0H0V25" fill="none" stroke="var(--bp-grid)" stroke-width="1" /></pattern>
      </defs>
      <rect width="1100" height="850" :fill="`url(#bp-grid-${n})`" />
      <rect x="25" y="25" width="1050" height="800" class="bp-frame-line" />
      <!-- Title block -->
      <g transform="translate(25 735)">
        <path d="M0 0H1050M430 0V90M640 0V90M760 0V90M880 0V90M960 0V90M430 45H1050" class="bp-thin" />
        <text x="14" y="26" class="bp-note">PROJECT</text>
        <text v-if="projectBig" x="14" y="62" class="bp-label" style="font-size: 22px; font-weight: 800">{{ projectLines[0] }}</text>
        <text v-for="(l, i) in projectBig ? [] : projectLines" :key="i" x="14" :y="(projectLines.length > 1 ? 54 : 62) + i * 21" class="bp-label" style="font-size: 17px; font-weight: 800" v-bind="fitText(l, 404, 17 * 1.12)">{{ l }}</text>
        <text x="444" y="18" class="bp-note">SHEET TITLE</text>
        <text x="444" y="37" class="bp-label" v-bind="fitText(title, 196, 13)">{{ title }}</text>
        <text x="654" y="18" class="bp-note">SCALE</text>
        <text x="654" y="37" class="bp-label" style="font-size: 12px" v-bind="fitText(scale, 100, 12)">{{ scale }}</text>
        <text x="774" y="18" class="bp-note">UNITS</text>
        <text x="774" y="37" class="bp-label">Inches</text>
        <text x="894" y="18" class="bp-note">REV</text>
        <text x="894" y="37" class="bp-label">{{ rev ?? 'A' }}</text>
        <text x="974" y="18" class="bp-note">SHEET</text>
        <text x="974" y="37" class="bp-label">{{ n }} of {{ total }}</text>
        <text x="444" y="63" class="bp-note">DATE</text>
        <text x="444" y="80" class="bp-label" v-bind="fitText(date, 196, 13)">{{ date }}</text>
        <text x="654" y="63" class="bp-note">DRAWN BY</text>
        <text x="654" y="80" class="bp-label">Shopmade</text>
        <text x="774" y="63" class="bp-note">NOTE</text>
        <text x="774" y="80" class="bp-label" style="font-size: 12px" v-bind="fitText('Measure before cutting', 98, 12)">Measure before cutting</text>
      </g>
    </svg>
    <div class="bp-area"><slot /></div>
  </article>
</template>

<style scoped>
.bp-sheet { position: relative; aspect-ratio: 1100 / 850; width: 100%; border-radius: 6px; overflow: hidden; container-type: inline-size; }
.bp-area { position: absolute; left: calc(25 / 1100 * 100%); top: calc(25 / 850 * 100%); width: calc(1050 / 1100 * 100%); height: calc(700 / 850 * 100%); }
@media print {
  .bp-sheet { width: 10.25in; margin: 0 auto; border-radius: 0; break-after: page; break-inside: avoid; }
  .bp-sheet:last-child { break-after: auto; }
}
</style>
