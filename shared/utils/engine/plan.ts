import type { Box, DesignSpec, Part, Plan, ShoppingItem, Tier } from '../../types/plan'
import { buildTable, type TableOverrides } from './table'
import { buildCase } from './case'
import { packBoards, packSheets } from './pack'
import { boardPrice, sheetPrice, TIERS } from './stock'
import { fmtIn } from './fraction'

/** Volume shared by two boxes (0 when they only touch) */
export function overlap(a: Box, b: Box): number {
  const dx = Math.min(a.x + a.dx, b.x + b.dx) - Math.max(a.x, b.x)
  const dy = Math.min(a.y + a.dy, b.y + b.dy) - Math.max(a.y, b.y)
  const dz = Math.min(a.z + a.dz, b.z + b.dz) - Math.max(a.z, b.z)
  return dx > 1e-6 && dy > 1e-6 && dz > 1e-6 ? dx * dy * dz : 0
}

/** Build a complete plan from a spec. Pure: the same spec and tier always give the same plan. */
export function buildPlan(spec: DesignSpec, tier: Tier, overrides: TableOverrides = {}): Plan {
  const t = spec.kind === 'table' ? buildTable(spec, tier, spec.joinery, overrides) : buildCase(spec, tier, spec.joinery)
  const parts: Part[] = t.parts.map((p, i) => ({ ...p, letter: String.fromCharCode(65 + i) }))

  // The model checks itself: every copy has a box, and no two parts share space
  const asserts = [...t.asserts]
  for (const p of parts) asserts.push({ what: `${p.letter} ${p.name}: ${p.qty} in the model`, ok: p.boxes.length === p.qty || p.make === 'glue-up' })
  const all = parts.flatMap(p => p.boxes.map(b => ({ p, b })))
  const clashes: string[] = []
  for (let i = 0; i < all.length; i++) {
    for (let j = i + 1; j < all.length; j++) {
      if (overlap(all[i]!.b, all[j]!.b) > 1e-4) clashes.push(`${all[i]!.p.letter}/${all[j]!.p.letter}`)
    }
  }
  asserts.push({ what: clashes.length ? `Parts overlap: ${[...new Set(clashes)].join(', ')}` : 'No parts overlap', ok: clashes.length === 0 })

  const boards = packBoards(parts)
  const sheets = packSheets(parts)
  const shopping = shoppingList(spec, tier, parts, boards, sheets)
  const cost = shopping.reduce((a, s) => ({ low: a.low + s.low, high: a.high + s.high }), { low: 0, high: 0 })
  return { spec, tier, parts, boards, sheets, shopping, checks: t.checks, upgrades: t.upgrades, cost: { low: Math.round(cost.low), high: Math.round(cost.high) }, asserts, dims: t.dims, details: t.details, notes: t.notes, steps: t.steps }
}

function shoppingList(spec: DesignSpec, tier: Tier, parts: Part[], boards: Plan['boards'], sheets: Plan['sheets']): ShoppingItem[] {
  const items: ShoppingItem[] = []
  // Lumber: one line per stock and length
  const lines = new Map<string, ShoppingItem>()
  for (const b of boards) {
    const key = `${b.stock.name}|${b.stock.material}|${b.length}`
    const [lo, hi] = boardPrice(tier, b.stock, b.length)
    const item = lines.get(key) ?? { group: 'lumber' as const, item: `${b.stock.name} x ${b.length / 12} ft, ${b.stock.material}`, qty: 0, unit: 'board', low: 0, high: 0 }
    item.qty += 1; item.low += lo; item.high += hi
    lines.set(key, item)
  }
  items.push(...lines.values())
  if (boards.length) items.push({ group: 'lumber', item: 'Spare board for knots and mistakes', qty: 1, unit: 'board', ...spare(tier, boards) })

  const sheetLines = new Map<string, ShoppingItem>()
  for (const s of sheets) {
    const key = s.stock.name + s.stock.material
    const [lo, hi] = sheetPrice(tier, s.stock)
    const item = sheetLines.get(key) ?? { group: 'sheet goods' as const, item: `${s.stock.name}, ${s.stock.material}, 4 x 8 ft`, qty: 0, unit: 'sheet', low: 0, high: 0 }
    item.qty += 1; item.low += lo; item.high += hi
    sheetLines.set(key, item)
  }
  items.push(...sheetLines.values())

  for (const p of parts.filter(p => p.make === 'buy')) {
    const each: [number, number] = tier === 'budget' ? [25, 45] : tier === 'mid' ? [40, 80] : [80, 180]
    items.push({ group: 'legs', item: p.stock.name, qty: p.qty, unit: 'leg', low: each[0] * p.qty, high: each[1] * p.qty, notes: p.notes })
  }

  // Hardware, counted from the model
  const joints = parts.filter(p => /apron|rail|stretcher|top and bottom|divider|plinth/i.test(p.name)).reduce((a, p) => a + p.qty * 2, 0)
  if (spec.joinery === 'pocket') items.push({ group: 'hardware', item: 'Pocket screws, 1-1/4" coarse thread', qty: 1, unit: 'box of 100', low: 7, high: 10, notes: `About ${joints * 3} screws for ${joints} joint ends.` })
  if (spec.joinery === 'screws') items.push({ group: 'hardware', item: 'Wood screws, 2-1/2"', qty: 1, unit: 'box', low: 8, high: 12 })
  if (spec.joinery === 'dowels') items.push({ group: 'hardware', item: '3/8" fluted dowels and a doweling jig guide', qty: 1, unit: 'pack', low: 8, high: 15 })
  items.push({ group: 'hardware', item: 'Wood glue (interior; Titebond III outdoors)', qty: 1, unit: 'bottle', low: 6, high: 12 })
  if (spec.kind === 'table') {
    const n = parts.some(p => /aprons/i.test(p.name)) ? 8 : 0
    if (n) items.push({ group: 'hardware', item: 'Figure-8 tabletop fasteners', qty: n, unit: 'each', low: 6, high: 10 })
  } else {
    const drawers = parts.find(p => p.name === 'Drawer bottoms')?.qty ?? 0
    const doors = parts.find(p => p.name === 'Doors')?.qty ?? 0
    const shelves = parts.find(p => p.name === 'Shelves')?.qty ?? 0
    const plyEdges = parts.filter(p => p.stock.kind === 'sheet' && /sides|top|shelves|dividers|fronts|doors/i.test(p.name)).reduce((a, p) => a + p.qty * (p.l + (/fronts|doors|top/i.test(p.name) ? 2 * p.l + 2 * p.w : 0)), 0)
    if (drawers) items.push({ group: 'hardware', item: 'Side-mount drawer slides', qty: drawers, unit: 'pair', low: 9 * drawers, high: 20 * drawers })
    if (doors) items.push({ group: 'hardware', item: '35 mm concealed hinges, full overlay', qty: doors * 2, unit: 'each', low: 3 * doors * 2, high: 7 * doors * 2 })
    if (drawers + doors) items.push({ group: 'hardware', item: 'Knobs or pulls', qty: drawers + doors, unit: 'each', low: 3 * (drawers + doors), high: 12 * (drawers + doors) })
    if (shelves) items.push({ group: 'hardware', item: 'Shelf pins, 1/4"', qty: shelves * 4, unit: 'each', low: 4, high: 8 })
    if (plyEdges) items.push({ group: 'hardware', item: 'Iron-on edge banding', qty: Math.ceil(plyEdges / 12 / 25) || 1, unit: '25 ft roll', low: 8, high: 14, notes: `About ${Math.ceil(plyEdges / 12)} ft of exposed plywood edge.` })
    if (spec.size.height > 30) items.push({ group: 'hardware', item: 'Anti-tip furniture strap', qty: 1, unit: 'kit', low: 6, high: 12 })
    items.push({ group: 'hardware', item: '1" brad nails for the back', qty: 1, unit: 'box', low: 5, high: 9 })
  }
  const [flo, fhi] = TIERS[tier].finish
  items.push({ group: 'finish', item: 'Sandpaper 80, 120, 180, 220 and a wipe-on finish', qty: 1, unit: 'set', low: flo, high: fhi })
  return items.map(i => ({ ...i, low: Math.round(i.low), high: Math.round(i.high) }))
}

function spare(tier: Tier, boards: Plan['boards']) {
  const common = boards.reduce((a, b) => (a && a.length >= b.length ? a : b), boards[0]!)
  const [lo, hi] = boardPrice(tier, common.stock, common.length)
  return { low: lo, high: hi, notes: `One extra ${common.stock.name} x ${common.length / 12} ft.` }
}

export { fmtIn }
