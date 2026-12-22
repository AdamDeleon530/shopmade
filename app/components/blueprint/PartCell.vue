<script setup lang="ts">
import type { Feature, Part } from '#shared/types/plan'
import { fmtIn } from '#shared/utils/engine/fraction'
import { OVAL, bracketProfile, legSilhouette } from '#shared/utils/engine/draw'

/**
 * One part, fully dimensioned. Legs stand upright with their profile and the mortises (dashed);
 * rails and aprons lie flat with tenons, pocket holes or dowels at the ends; long parts are broken
 * in the middle so the ends stay big enough to read.
 */
const props = defineProps<{ part: Part, x: number, y: number, w: number, h: number }>()
const MAKE: Record<Part['make'], string> = { 'as-is': 'Cut to length', rip: 'Rip, then cut', 'glue-up': 'Glue up', 'cut-from-sheet': 'Cut from sheet', buy: 'Buy' }
const f = <K extends Feature['kind']>(k: K) => props.part.features?.find(x => x.kind === k) as Extract<Feature, { kind: K }> | undefined
const fs = <K extends Feature['kind']>(k: K) => (props.part.features ?? []).filter(x => x.kind === k) as Array<Extract<Feature, { kind: K }>>
const head = computed(() => `${props.part.name} × ${props.part.qty}, ${fmtIn(props.part.t)} thick`)
const sub = computed(() => `${MAKE[props.part.make]}: ${props.part.stock.name}${props.part.boards && props.part.boards > 1 ? ` × ${props.part.boards}` : ''}, ${props.part.stock.material}`)
const upright = computed(() => /legs?\b/i.test(props.part.name) && !!props.part.boxes.length && props.part.l > props.part.w * 3 && props.part.l > 12)

const notes = computed(() => {
  const out: string[] = []
  const t = f('tenon'), p = f('pocket'), d = f('dowels'), sm = f('seams'), sl = f('slats')
  if (t) out.push(`Tenons ${fmtIn(t.thick)} x ${fmtIn(t.width)} x ${fmtIn(t.length)} long, centered, both ends.`)
  if (p) out.push(`${p.perEnd} pocket holes each end, on the inside face.`)
  if (d) out.push(`${d.perEnd} dowels ${fmtIn(d.dia)} x ${fmtIn(d.depth * 2)} each end.`)
  if (sm) out.push(`${sm.boards} boards about ${fmtIn(sm.boardW)} wide; dashed lines are glue seams.`)
  if (sl) out.push(`Space ${sl.count} boards ${fmtIn(sl.gap)} apart.`)
  for (const m of fs('mortise')) out.push(`Mortise for ${m.for}: ${fmtIn(m.thick)} x ${fmtIn(m.length)} x ${fmtIn(m.depth)} deep, ${fmtIn(m.fromTop)} from top, ${fmtIn(m.fromOutside)} from outside face.`)
  // Leg notes are about shape (taper, lean, rounding), so they show beside the joinery notes
  if (props.part.notes && ((!t && !p && !d && !fs('mortise').length) || upright.value)) out.push(props.part.notes)
  return out
})
/** Notes wrapped to the cell width, at most `max` lines */
const noteLines = computed(() => {
  const per = Math.floor((upright.value ? props.w * 0.48 : props.w - 24) / 5.7)
  const lines: string[] = []
  for (const n of notes.value) {
    let cur = ''
    for (const w of n.split(/\s+/)) {
      if ((cur + ' ' + w).trim().length > per) { lines.push(cur); cur = w } else cur = (cur + ' ' + w).trim()
    }
    if (cur) lines.push(cur)
  }
  const max = upright.value ? Math.floor((props.h - 100) / 14) : Math.max(2, Math.floor((props.h - 150) / 13))
  return lines.length > max ? [...lines.slice(0, max - 1), lines[max - 1]!.replace(/\s*\S*$/, '') + '…'] : lines
})

// ---- flat parts: length across, width up; tenons stick out past the shoulders
const flat = computed(() => {
  const p = props.part
  const t = f('tenon')
  const ten = t?.length ?? 0
  const bodyL = p.l - 2 * ten
  const roomW = props.w - 120, roomH = Math.max(24, props.h - 118 - noteLines.value.length * 13)
  let k = Math.min(roomW / p.l, roomH / p.w)
  // Break long, thin parts so they don't turn into a line
  const broken = p.w * k < 22 && p.l / p.w > 8
  if (broken) k = Math.min(roomH / p.w, (roomW * 0.42) / (ten + Math.min(bodyL / 2, p.w * 3)))
  const rh = Math.max(p.w * k, 12)
  const endL = broken ? Math.min(bodyL / 2, p.w * 3) : bodyL / 2
  const rw = (endL * 2 + 2 * ten) * k + (broken ? 30 : 0)
  const rx = props.x + 80 + (roomW - rw) / 2
  const ry = props.y + 56 + (roomH - rh) / 2
  return { k, rh, rw, rx, ry, ten: ten * k, tw: (t?.width ?? 0) * k, endL: endL * k, broken, gap: broken ? 30 : 0 }
})

// ---- upright legs: profile from the model, mortises dashed on the face
const leg = computed(() => {
  const p = props.part
  const room = { w: props.w * 0.45 - 100, h: props.h - 100 }
  const k = Math.min(room.h / p.l, room.w / p.w)
  const lw = p.w * k, lh = p.l * k
  const lx = props.x + 56 + (room.w - lw) / 2, ly = props.y + 70
  const shape = p.features?.find(x => x.kind === 'turned' || x.kind === 'tapered')
  // The part itself is straight: a splayed leg is drawn as its blank, tapered evenly, ends cut at the splay angle
  const splay = shape?.kind === 'tapered' ? shape.splay ?? 0 : 0
  const cut = splay ? Math.tan(splay * Math.PI / 180) * p.w : 0
  const fw = shape?.kind === 'tapered' ? p.w * shape.foot : p.w
  const outline: Array<[number, number]> | undefined = shape?.kind === 'tapered' && (shape.widths?.length || shape.section)
    ? legSilhouette({ ...shape, splay: 0 }, p.w, p.l, true)
    : splay
    ? [[(p.w - fw) / 2, cut], [(p.w + fw) / 2, 0], [p.w, p.l - cut], [0, p.l]]
    : shape ? legSilhouette(shape, p.w, p.l, true) : undefined
  const poly = outline?.map(([u, z]) => `${lx + u * k},${ly + (p.l - z) * k}`).join(' ')
  const marks = fs('mortise').filter(m => m.face === 'long side').map(m => ({ y: ly + m.fromTop * k, h: m.length * k, x: lx + m.fromOutside * k, w: m.thick * k, m }))
  const chain: number[] = [0]
  for (const m of fs('mortise').filter(m => m.face === 'long side')) chain.push(m.fromTop, m.fromTop + m.length)
  const t = f('turned')
  if (t) chain.push(t.shape.topBlock * p.l, p.l - t.shape.footBlock * p.l)
  const tp = f('tapered')
  if (tp && !tp.splay) chain.push(p.l - tp.start * p.l)
  chain.push(p.l)
  const uniq = [...new Set(chain.map(c => Math.round(c * 16) / 16))].sort((a, b) => a - b).filter((v, i, a) => i === 0 || v - a[i - 1]! > 0.2)
  const section = shape?.kind === 'tapered' ? shape.section ?? 'square' : 'square'
  return { k, lw, lh, lx, ly, poly, marks, chain: uniq.map(c => ly + c * k), real: uniq, splay, section }
})
</script>

<template>
  <g>
    <rect :x="x + 4" :y="y + 4" :width="w - 8" :height="h - 8" class="bp-thin" opacity="0.35" rx="4" />
    <circle :cx="x + 22" :cy="y + 24" r="12" class="bp-balloon" />
    <text :x="x + 22" :y="y + 28.5" text-anchor="middle" class="bp-letter">{{ part.letter }}</text>
    <text :x="x + 42" :y="y + 22" class="bp-label" v-bind="fitText(head, w - 54, 13)">{{ part.name }}<tspan class="bp-note"> × {{ part.qty }}, {{ fmtIn(part.t) }} thick</tspan></text>
    <text :x="x + 42" :y="y + 38" class="bp-note" v-bind="fitText(sub, w - 54, 11)">{{ sub }}</text>

    <!-- Upright leg -->
    <template v-if="upright">
      <polygon v-if="leg.poly" :points="leg.poly" class="bp-part" />
      <rect v-else :x="leg.lx" :y="leg.ly" :width="leg.lw" :height="leg.lh" class="bp-part" />
      <rect v-for="(m, i) in leg.marks" :key="i" :x="m.x" :y="m.y" :width="Math.max(m.w, 2)" :height="m.h" class="bp-hidden" style="stroke: var(--bp-line)" />
      <BlueprintChain dir="v" :at="leg.lx + leg.lw + 30" :edge="leg.lx + leg.lw" :marks="leg.chain" :real="leg.real" />
      <BlueprintChain v-if="leg.chain.length > 2" dir="v" :at="leg.lx - 26" :edge="leg.lx" :marks="[leg.ly, leg.ly + leg.lh]" :real="[0, part.l]" />
      <BlueprintChain dir="h" :at="leg.ly - 10" :edge="leg.ly" :marks="[leg.lx, leg.lx + leg.lw]" :real="[0, part.w]" :labels="[leg.section === 'round' ? 'DIA' : leg.section === 'oval' ? 'WIDE' : leg.section === 'octagon' ? 'ACROSS FLATS' : 'SQ']" />
      <!-- cross-section at the top of the leg, beside the notes -->
      <g v-if="leg.section !== 'square'" :transform="`translate(${x + w * 0.5 + 24}, ${Math.min(y + h - 40, y + 76 + noteLines.length * 14 + 30)})`">
        <ellipse v-if="leg.section !== 'octagon'" cx="0" cy="0" :rx="Math.max(6, leg.lw / 2)" :ry="Math.max(6, leg.lw / 2) * (leg.section === 'oval' ? OVAL : 1)" class="bp-part" />
        <polygon v-else :points="Array.from({ length: 8 }, (_, i) => { const a = (i / 8) * 2 * Math.PI + Math.PI / 8, r = Math.max(6, leg.lw / 2) / Math.cos(Math.PI / 8); return `${r * Math.cos(a)},${r * Math.sin(a)}` }).join(' ')" class="bp-part" />
        <text :x="Math.max(6, leg.lw / 2) + 10" y="4" class="bp-note">SECTION AT THE TOP ({{ leg.section.toUpperCase() }})</text>
      </g>
      <template v-if="leg.splay">
        <text :x="leg.lx + leg.lw + 8" :y="leg.ly + 14" class="bp-dim-text">{{ leg.splay }}°</text>
        <text :x="leg.lx - 8" :y="leg.ly + leg.lh - 4" text-anchor="end" class="bp-dim-text">{{ leg.splay }}°</text>
      </template>
    </template>

    <!-- Flat part -->
    <template v-else>
      <g>
        <!-- curved bracket: its real outline -->
        <polygon v-if="f('bracket')" :points="bracketProfile(0, part.l, 0, part.w, true, f('bracket')!).map(([u, z]) => `${flat.rx + u * flat.k},${flat.ry + flat.rh - z * flat.k}`).join(' ')" class="bp-part" />
        <template v-if="!f('bracket')">
        <!-- left end -->
        <rect v-if="flat.ten" :x="flat.rx" :y="flat.ry + (flat.rh - flat.tw) / 2" :width="flat.ten" :height="flat.tw" class="bp-part" />
        <rect :x="flat.rx + flat.ten" :y="flat.ry" :width="flat.endL" :height="flat.rh" class="bp-part" />
        <!-- right end -->
        <rect :x="flat.rx + flat.ten + flat.endL + flat.gap" :y="flat.ry" :width="flat.endL" :height="flat.rh" class="bp-part" />
        <rect v-if="flat.ten" :x="flat.rx + flat.ten + 2 * flat.endL + flat.gap" :y="flat.ry + (flat.rh - flat.tw) / 2" :width="flat.ten" :height="flat.tw" class="bp-part" />
        <!-- join the body when not broken; break marks when it is -->
        </template>
        <path v-if="!flat.broken && !f('bracket')" :d="`M${flat.rx + flat.ten + flat.endL} ${flat.ry + 1}v${flat.rh - 2}`" stroke="var(--bp-fill)" stroke-width="3" />
        <template v-else-if="flat.broken">
          <path :d="`M${flat.rx + flat.ten + flat.endL + 4} ${flat.ry - 4}l-5 ${(flat.rh + 8) / 3}l10 ${(flat.rh + 8) / 3}l-5 ${(flat.rh + 8) / 3}`" class="bp-thin" />
          <path :d="`M${flat.rx + flat.ten + flat.endL + flat.gap - 4} ${flat.ry - 4}l-5 ${(flat.rh + 8) / 3}l10 ${(flat.rh + 8) / 3}l-5 ${(flat.rh + 8) / 3}`" class="bp-thin" />
        </template>
        <!-- rounded corners: drawn true on a one-piece top; planks and end boards say which corners in their notes -->
        <rect v-if="f('corners') && part.name === 'Top' && !flat.broken && !flat.ten" :x="flat.rx" :y="flat.ry" :width="flat.rw" :height="flat.rh" :rx="Math.min(f('corners')!.radius * flat.k, flat.rh / 2)" class="bp-part" />
        <!-- glue seams -->
        <template v-if="f('seams')">
          <path v-for="i in f('seams')!.boards - 1" :key="i" :d="`M${flat.rx} ${flat.ry + (flat.rh * i) / f('seams')!.boards}h${flat.rw}`" class="bp-seam" />
        </template>
        <!-- pocket holes and dowels at the ends -->
        <template v-if="f('pocket')">
          <template v-for="i in f('pocket')!.perEnd" :key="`p${i}`">
            <rect :x="flat.rx + 6" :y="flat.ry + (flat.rh * i) / (f('pocket')!.perEnd + 1) - 2" width="12" height="4" rx="2" class="bp-thin" />
            <rect :x="flat.rx + flat.rw - 18" :y="flat.ry + (flat.rh * i) / (f('pocket')!.perEnd + 1) - 2" width="12" height="4" rx="2" class="bp-thin" />
          </template>
        </template>
        <template v-if="f('dowels')">
          <template v-for="i in f('dowels')!.perEnd" :key="`d${i}`">
            <path :d="`M${flat.rx} ${flat.ry + (flat.rh * i) / 3}h-12M${flat.rx + flat.rw} ${flat.ry + (flat.rh * i) / 3}h12`" class="bp-hidden" style="stroke: var(--bp-line); stroke-width: 3" />
          </template>
        </template>
        <!-- grain -->
        <path v-if="part.make !== 'buy' && flat.rh >= 18" :d="`M${flat.rx + flat.rw * 0.2} ${flat.ry + flat.rh / 2}H${flat.rx + flat.rw * 0.38}m-6 -3l6 3l-6 3`" class="bp-grain" />
      </g>
      <!-- dimensions -->
      <BlueprintChain dir="h" :at="flat.ry + flat.rh + 26" :edge="flat.ry + flat.rh" :marks="[flat.rx, flat.rx + flat.rw]" :real="[0, part.l]" :labels="[flat.broken ? 'OVERALL (BROKEN)' : 'OVERALL']" />
      <BlueprintChain v-if="flat.ten" dir="h" :at="flat.ry - 12" :edge="flat.ry" :marks="[flat.rx, flat.rx + flat.ten]" :real="[0, f('tenon')!.length]" />
      <BlueprintChain dir="v" :at="flat.rx - 22" :edge="flat.rx" :marks="[flat.ry, flat.ry + flat.rh]" :real="[0, part.w]" />
    </template>

    <text v-for="(line, i) in noteLines" :key="i" :x="upright ? x + w * 0.5 : x + 14" :y="upright ? y + 76 + i * 14 : y + h - 14 - (noteLines.length - 1 - i) * 13" class="bp-note">{{ line }}</text>
  </g>
</template>
