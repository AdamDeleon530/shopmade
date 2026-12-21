<script setup lang="ts">
import type { Plan } from '#shared/types/plan'
import { fmtIn } from '#shared/utils/engine/fraction'

/** Cut list and shopping list on one sheet, sized to the sheet (cqw) so it prints the same */
const props = defineProps<{ plan: Plan }>()
const usd = (n: number) => `$${Math.round(n).toLocaleString('en-US')}`
const groups = computed(() => {
  const g = new Map<string, Plan['shopping']>()
  for (const i of props.plan.shopping) g.set(i.group, [...(g.get(i.group) ?? []), i])
  return [...g.entries()]
})
</script>

<template>
  <div class="lists">
    <section>
      <h3>Cut list</h3>
      <table>
        <thead><tr><th>Part</th><th>Qty</th><th>T × W × L</th><th>From</th></tr></thead>
        <tbody>
          <tr v-for="p in plan.parts" :key="p.letter">
            <td><b>{{ p.letter }}</b> {{ p.name }}</td>
            <td>{{ p.qty }}</td>
            <td class="num">{{ fmtIn(p.t) }} × {{ fmtIn(p.w) }} × {{ fmtIn(p.l) }}</td>
            <td>{{ p.stock.name }}<template v-if="p.boards && p.boards > 1"> × {{ p.boards }}</template></td>
          </tr>
        </tbody>
      </table>
    </section>
    <section>
      <h3>Shopping list</h3>
      <table>
        <tbody>
          <template v-for="[g, items] in groups" :key="g">
            <tr><th colspan="2" class="grp">{{ g }}</th></tr>
            <tr v-for="i in items" :key="i.item"><td>{{ i.qty }} × {{ i.item }}</td><td class="num r">{{ usd(i.low) }}–{{ usd(i.high) }}</td></tr>
          </template>
          <tr class="tot"><td>Total, {{ plan.tier === 'mid' ? 'mid-range' : plan.tier }} materials</td><td class="num r">{{ usd(plan.cost.low) }}–{{ usd(plan.cost.high) }}</td></tr>
        </tbody>
      </table>
      <p class="fine">Prices are estimates for a typical US home center.</p>
    </section>
  </div>
</template>

<style scoped>
.lists { display: grid; grid-template-columns: 1.25fr 1fr; gap: 2.4cqw; height: 100%; padding: 1.4cqw 1.6cqw; font-size: 1.12cqw; line-height: 1.35; color: var(--bp-text); overflow: hidden; }
h3 { font-size: 1.6cqw; font-weight: 800; margin: 0 0 0.8cqw; }
table { width: 100%; border-collapse: collapse; }
th, td { text-align: left; padding: 0.32cqw 0.5cqw 0.32cqw 0; border-bottom: 1px solid color-mix(in srgb, var(--bp-line) 22%, transparent); vertical-align: top; }
thead th, .grp { color: var(--bp-muted); font-weight: 600; font-size: 0.95cqw; text-transform: capitalize; }
.num { font-variant-numeric: tabular-nums; white-space: nowrap; color: var(--bp-dim); }
.r { text-align: right; }
.tot td { font-weight: 800; border-bottom: 0; padding-top: 0.8cqw; }
.fine { margin-top: 0.6cqw; color: var(--bp-muted); font-size: 0.95cqw; }
</style>
