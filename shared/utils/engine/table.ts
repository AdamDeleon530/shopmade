import type { Box, Check, Joinery, Part, TableSpec, Tier, Upgrade } from '../../types/plan'
import { boardStock, postStock, TIERS, widthFor } from './stock'
import { fmtIn, r16 } from './fraction'

export interface TableOverrides {
  /** Exact sizes for golden tests and hand-tuned plans */
  topT?: number
  topBoardW?: number
  legSize?: number
  apronT?: number
  tenon?: { long: number, end: number }
}

type Draft = Omit<Part, 'letter'>
export interface TemplateResult { parts: Draft[], asserts: Array<{ what: string, ok: boolean }>, checks: Check[], upgrades: Upgrade[] }

const near = (a: number, b: number) => Math.abs(a - b) < 1e-6
const box = (x: number, y: number, z: number, dx: number, dy: number, dz: number): Box => ({ x, y, z, dx, dy, dz })

/** Legged tables and benches: legs, aprons, a glued-up top, optional lower shelf and stretchers. */
export function buildTable(spec: TableSpec, tier: Tier, joinery: Joinery, o: TableOverrides = {}): TemplateResult {
  const { width: W, depth: D, height: H } = spec.size
  const parts: Draft[] = []
  const checks: Check[] = []
  const upgrades: Upgrade[] = []
  const heavy = spec.use === 'dining' || spec.use === 'bench' || spec.use === 'coffee'

  // ---- top
  const thickTop = o.topT ?? (heavy ? TIERS[tier].thick.t : 0.75)
  const topStock = boardStock(tier, thickTop >= 1.4 ? 'thick' : 'thin', o.topBoardW ?? (spec.top.boards === 'wide' ? 7.25 : 5.5))
  const topT = o.topT ?? topStock.t
  const bw = o.topBoardW ?? topStock.w
  const nTop = Math.ceil((D - 1e-6) / bw)
  const legH = H - topT

  // ---- legs
  const square = spec.legs.style !== 'L'
  const s = o.legSize ?? (spec.legs.style === 'L' ? 3.5 : (heavy || spec.use === 'console' || spec.use === 'desk' ? postStock(tier).t : 1.5))
  const oe = spec.top.overhangEnd + spec.legs.inset
  const os = spec.top.overhangSide + spec.legs.inset
  const Lx = W - 2 * oe // outside of legs, long way
  const Ly = D - 2 * os
  const legX = [oe, W - oe - s]
  const legY = [os, D - os - s]

  parts.push({
    name: 'Top', qty: 1, stock: { ...topStock, t: topT, w: bw }, t: topT, w: D, l: W,
    make: nTop > 1 ? 'glue-up' : 'as-is', boards: nTop,
    notes: nTop > 1 ? `Glue ${nTop} boards edge to edge (${fmtIn(nTop * bw)} wide), rip to ${fmtIn(D)}, then cut to ${fmtIn(W)}. Cut boards 2" long and trim after glue-up.` : undefined,
    boxes: [box(0, 0, legH, W, D, topT)], base: true
  })

  if (spec.legs.style === 'L') {
    // Two boards along one edge: face board 1x4 (3.5) and a side board ripped to 3.5 - 0.75
    const a = s, t = 0.75
    const face = boardStock(tier, 'thin', a)
    parts.push({ name: 'Leg face boards', qty: 4, stock: face, t, w: a, l: legH, make: 'as-is',
      notes: 'Glue and screw to a side board to make an L-shaped leg.',
      boxes: legX.flatMap(x => legY.map(y => box(x, y === legY[0] ? y : y + a - t, 0, a, t, legH))), base: true })
    parts.push({ name: 'Leg side boards', qty: 4, stock: face, t, w: r16(a - t), l: legH, make: 'rip',
      notes: `Rip from the same 1x${widthFor(a)?.nominal ?? 4} to ${fmtIn(a - t)}.`,
      boxes: legX.flatMap(x => legY.map(y => box(x === legX[0] ? x : x + a - t, y === legY[0] ? y + t : y, 0, t, a - t, legH))), base: true })
  } else if (spec.legs.style === 'turned') {
    parts.push({ name: 'Turned legs (buy)', qty: 4, stock: { kind: 'buy', name: `turned leg ${fmtIn(s)} x ${fmtIn(Math.ceil(legH + 1), '')}"`, material: TIERS[tier].post.material, t: s, w: s },
      t: s, w: s, l: r16(legH), make: 'buy', notes: `Buy pre-turned legs at least ${fmtIn(legH + 1)} long and trim to ${fmtIn(legH)}, or turn your own on a lathe.`,
      boxes: legX.flatMap(x => legY.map(y => box(x, y, 0, s, s, legH))), base: true })
  } else {
    const stock = s >= 2.9 ? postStock(tier) : boardStock(tier, 'thick', s)
    parts.push({ name: spec.legs.style === 'tapered' ? 'Legs (tapered)' : 'Legs', qty: 4, stock, t: s, w: s, l: r16(legH),
      make: stock.t > s + 0.05 ? 'rip' : 'as-is',
      notes: spec.legs.style === 'tapered' ? 'Taper the two inside faces below the apron to about two thirds of the width at the floor.' : undefined,
      boxes: legX.flatMap(x => legY.map(y => box(x, y, 0, s, s, legH))), base: true })
  }

  // ---- aprons
  const mortise = joinery === 'mortise'
  const ten = o.tenon ?? { long: 1, end: 1 }
  const longShoulder = Lx - 2 * s
  const endShoulder = Ly - 2 * s
  if (spec.apron) {
    const ah = spec.apron.height
    const at = o.apronT ?? 0.75
    const stock = o.apronT ? { ...boardStock(tier, 'thin', ah), t: at } : boardStock(tier, 'thin', ah)
    const sb = spec.apron.setback
    const z = legH - ah
    parts.push({ name: 'Long aprons', qty: 2, stock, t: at, w: ah, l: r16(longShoulder + (mortise ? 2 * ten.long : 0)),
      make: stock.w > ah + 0.05 ? 'rip' : 'as-is', notes: joinNote(joinery, ten.long),
      boxes: [box(oe + s, os + sb, z, longShoulder, at, ah), box(oe + s, D - os - sb - at, z, longShoulder, at, ah)], base: true })
    parts.push({ name: 'End aprons', qty: 2, stock, t: at, w: ah, l: r16(endShoulder + (mortise ? 2 * ten.end : 0)),
      make: stock.w > ah + 0.05 ? 'rip' : 'as-is', notes: joinNote(joinery, ten.end),
      boxes: [box(oe + sb, os + s, z, at, endShoulder, ah), box(W - oe - sb - at, os + s, z, at, endShoulder, ah)], base: true })
  }

  // ---- lower shelf: rails front and back, boards across the depth between the legs
  if (spec.lowerShelf) {
    const shelfT = 0.75
    const rail = boardStock(tier, 'thin', 3.5)
    const top = spec.lowerShelf.height
    const zr = top - shelfT - 3.5
    parts.push({ name: 'Shelf rails', qty: 2, stock: rail, t: 0.75, w: 3.5, l: r16(longShoulder + (mortise ? 2 * ten.long : 0)), make: 'as-is',
      notes: joinNote(joinery, ten.long), boxes: [box(oe + s, os, zr, longShoulder, 0.75, 3.5), box(oe + s, D - os - 0.75, zr, longShoulder, 0.75, 3.5)], base: true })
    const sbw = 5.5
    const gap = spec.lowerShelf.gap
    const n = Math.max(1, Math.floor((longShoulder + gap) / (sbw + gap)))
    const real = n > 1 ? (longShoulder - n * sbw) / (n - 1) : 0
    parts.push({ name: 'Shelf boards', qty: n, stock: boardStock(tier, 'thin', sbw), t: shelfT, w: sbw, l: r16(Ly), make: 'as-is',
      notes: `Space ${n} boards ${fmtIn(real)} apart between the legs; screw down into the rails.`,
      boxes: Array.from({ length: n }, (_, i) => box(oe + s + i * (sbw + real), os, top - shelfT, sbw, Ly, shelfT)), base: true })
    if (Ly > 30) checks.push({ id: 'shelf-span', level: 'warn', title: 'Long shelf boards', detail: `Shelf boards span ${fmtIn(Ly)} between rails. Fine for blankets and baskets; for heavy loads add a center rail.` })
  }

  // ---- stretchers
  if (spec.stretchers !== 'none') {
    const st = boardStock(tier, 'thick', 3.5)
    const z = spec.lowerShelf ? 3 : 4
    parts.push({ name: 'End stretchers', qty: 2, stock: st, t: st.t, w: 3.5, l: r16(endShoulder + (mortise ? 2 * ten.end : 0)), make: 'as-is',
      notes: joinNote(joinery, ten.end), boxes: [box(oe + (s - st.t) / 2, os + s, z, st.t, endShoulder, 3.5), box(W - oe - s + (s - st.t) / 2, os + s, z, st.t, endShoulder, 3.5)], base: true })
    if (spec.stretchers === 'H') {
      const inner = s / 2 + st.t / 2
      const len = Lx - 2 * inner
      parts.push({ name: 'Center stretcher', qty: 1, stock: st, t: st.t, w: 3.5, l: r16(len + (mortise ? 2 * ten.long : 0)), make: 'as-is',
        notes: 'Runs between the end stretchers at the middle of the table.', boxes: [box(oe + inner, D / 2 - st.t / 2, z, len, st.t, 3.5)], base: true })
    }
  }

  // ---- asserts: the model must add back up to the size
  const asserts = [
    { what: `Length: overhangs + legs + apron = ${fmtIn(W)}`, ok: near(2 * oe + 2 * s + longShoulder, W) },
    { what: `Width: overhangs + legs + end apron = ${fmtIn(D)}`, ok: near(2 * os + 2 * s + endShoulder, D) },
    { what: `Height: legs + top = ${fmtIn(H)}`, ok: near(legH + topT, H) },
    { what: 'Top glue-up is at least as wide as the table', ok: nTop * bw >= D - 1e-6 }
  ]

  // ---- structural checks
  if (topT < 1.4 && longShoulder > 48 && !spec.lowerShelf) checks.push({ id: 'top-sag', level: 'warn', title: 'Thin top over a long span', detail: `A ${fmtIn(topT)} top spans ${fmtIn(longShoulder)} between legs. Add a center support or use thicker boards.` })
  if (D > 8 && nTop > 1) checks.push({ id: 'movement', level: 'ok', title: 'Let the top move', detail: `A ${fmtIn(D)} solid top grows and shrinks across the grain with the seasons. Attach it with figure-8 fasteners or tabletop clips, never glue.` })
  if (legH / s > 22) checks.push({ id: 'slender-legs', level: 'warn', title: 'Slender legs', detail: `Legs are ${fmtIn(s)} thick and ${fmtIn(legH)} tall. Add stretchers or use thicker legs if it feels wobbly.` })
  if (Math.max(spec.top.overhangEnd, spec.top.overhangSide) > 12) checks.push({ id: 'overhang', level: 'warn', title: 'Big overhang', detail: 'An overhang over 12" can tip the table when someone leans on it. Add cleats under the top or move the legs out.' })
  if (spec.use === 'dining' && (H < 28 || H > 31)) checks.push({ id: 'height', level: 'warn', title: 'Unusual dining height', detail: `Most dining tables are 29" to 30" tall; this one is ${fmtIn(H)}.` })

  // ---- upgrades (never part of the base design)
  if (spec.stretchers === 'none' && W > 60) upgrades.push({ id: 'stretchers', title: 'Add stretchers', why: 'Stiffens a long table and stops racking.', adds: '2 end stretchers and a center stretcher' })
  if (longShoulder > 60) upgrades.push({ id: 'center-cleat', title: 'Add top cleats', why: 'Keeps a long top flat.', adds: '2 to 3 cleats between the long aprons' })
  upgrades.push({ id: 'breadboard', title: 'Breadboard ends', why: 'Keeps the ends of a solid top flat and gives a finished look.', adds: '2 end caps' })

  return { parts, asserts, checks, upgrades }
}

function joinNote(j: Joinery, tenon: number) {
  switch (j) {
    case 'pocket': return 'Two pocket screws each end, plus glue.'
    case 'screws': return 'Glue and screw through the leg with 2-1/2" screws, two each end.'
    case 'dowels': return 'Two 3/8" dowels each end, plus glue.'
    case 'mortise': return `${fmtIn(tenon)} tenon each end (length includes tenons).`
  }
}
