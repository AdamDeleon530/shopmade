import type { Box, CaseSpec, Check, Joinery, Tier, Upgrade } from '../../types/plan'
import type { TemplateResult } from './table'
import { boardStock, postStock, sheetStock } from './stock'
import { fmtIn, r16 } from './fraction'

const near = (a: number, b: number) => Math.abs(a - b) < 1e-6
const box = (x: number, y: number, z: number, dx: number, dy: number, dz: number): Box => ({ x, y, z, dx, dy, dz })
const REVEAL = 0.125
/** Standard drawer slide lengths, inches */
const SLIDES = [10, 12, 14, 16, 18, 20, 22, 24]

/** A box on legs, a plinth or the floor: sides, top and bottom, back, dividers, shelves, doors and drawers. */
export function buildCase(spec: CaseSpec, tier: Tier, joinery: Joinery): TemplateResult {
  const { width: W, depth: D, height: H } = spec.size
  const parts: TemplateResult['parts'] = []
  const checks: Check[] = []
  const upgrades: Upgrade[] = []

  const ply = spec.box === 'plywood'
  const panel = ply ? sheetStock(tier, '3/4') : boardStock(tier, 'thin', 11.25)
  const t = panel.t
  const backStock = sheetStock(tier, '1/4')
  const backT = spec.back === 'plywood' ? backStock.t : 0
  const hasFronts = spec.bays.some(b => b.drawers > 0 || b.door !== 'none')
  const frontT = 0.75
  const o = spec.top?.overhang ?? 0
  const topT = spec.top ? t : 0
  const bh = spec.base.style === 'none' ? 0 : spec.base.height

  const Wc = W - 2 * o
  const Dc = D - o
  const sideD = r16(Dc - backT - (hasFronts ? frontT : 0))
  const ch = H - bh - topT // exact; only cut-list numbers are rounded
  const y0 = hasFronts ? frontT : 0 // carcass front face
  const make = (w: number) => (ply ? 'cut-from-sheet' as const : w > 11.25 ? 'glue-up' as const : 'as-is' as const)
  const boards = (w: number) => (!ply && w > 11.25 ? Math.ceil(w / 11.25) : undefined)

  // ---- carcass
  parts.push({ name: 'Sides', qty: 2, stock: panel, t, w: sideD, l: r16(ch), make: make(sideD), boards: boards(sideD),
    notes: ply ? 'Iron-on edge banding on the front edge.' : undefined,
    boxes: [box(o, y0, bh, t, sideD, ch), box(W - o - t, y0, bh, t, sideD, ch)], base: true })
  const inner = r16(Wc - 2 * t)
  parts.push({ name: spec.top ? 'Carcass top and bottom' : 'Top and bottom', qty: 2, stock: panel, t, w: sideD, l: inner, make: make(sideD), boards: boards(sideD),
    notes: jn(joinery), boxes: [box(o + t, y0, bh, inner, sideD, t), box(o + t, y0, bh + ch - t, inner, sideD, t)], base: true })

  const m = spec.dividers
  const bayW = (inner - m * t) / (m + 1)
  const bayX = (i: number) => o + t + i * (bayW + t)
  if (m > 0) {
    parts.push({ name: 'Dividers', qty: m, stock: panel, t, w: sideD, l: r16(ch - 2 * t), make: make(sideD), boards: boards(sideD), notes: jn(joinery),
      boxes: Array.from({ length: m }, (_, i) => box(bayX(i) + bayW, y0, bh + t, t, sideD, ch - 2 * t)), base: true })
  }
  if (spec.back === 'plywood') {
    parts.push({ name: 'Back', qty: 1, stock: backStock, t: backT, w: r16(Wc), l: r16(ch), make: 'cut-from-sheet', notes: 'Glue and nail to the back edges; squares up the box.',
      boxes: [box(o, y0 + sideD, bh, Wc, backT, ch)], base: true })
  }

  // ---- bays: drawers on top, then a door or open space with shelves
  const innerH = ch - 2 * t
  const drawerParts = { fronts: [] as Box[], frontsW: 0, frontsH: [] as number[], boxes: [] as Array<{ w: number, h: number, l: number, b: Box }> }
  const doors: Array<{ w: number, h: number, b: Box }> = []
  const shelfBoxes: Box[] = []
  let shelfW = 0
  const slide = SLIDES.filter(s => s <= sideD - 1).at(-1) ?? 10
  // Fronts are full overlay: together they cover the whole face of the box, split evenly, with 1/8" gaps.
  // Frameless: there is no panel between stacked drawers, so fronts share the face height directly.
  const last = spec.bays.length - 1
  spec.bays.forEach((bay, i) => {
    const x = bayX(i)
    const k = bay.drawers
    const drawerH = k === 0 ? 0 : bay.door === 'none' ? innerH : Math.min(innerH, Math.max(6 * k, innerH * 0.3))
    const left = i === 0 ? t : t / 2
    const right = i === last ? t : t / 2
    const faceX = x - left
    const faceW = bayW + left + right
    const faceTop = bh + ch
    const drawerFace = k === 0 ? 0 : drawerH + t + (bay.door === 'none' ? t : 0)
    for (let d = 0; d < k; d++) {
      const fh = drawerFace / k
      const z = faceTop - (d + 1) * fh
      drawerParts.fronts.push(box(faceX + REVEAL / 2, 0, z + REVEAL / 2, faceW - REVEAL, frontT, fh - REVEAL))
      drawerParts.frontsW = r16(faceW - REVEAL)
      drawerParts.frontsH.push(r16(fh - REVEAL))
      // Box sits in the opening behind its front
      const h = drawerH / k
      const openTop = bh + ch - t - d * h
      const bxH = Math.max(3, Math.floor(h - 1.5))
      drawerParts.boxes.push({ w: r16(bayW - 1), h: bxH, l: slide, b: box(x + 0.5, y0 + 0.25, openTop - h + 0.5, bayW - 1, slide, bxH) })
    }
    const openH = innerH - drawerH
    if (bay.door !== 'none' && openH > 4) {
      const doorFace = ch - drawerFace
      const n = bay.door === 'pair' ? 2 : 1
      const dw = (faceW - REVEAL * n) / n
      for (let j = 0; j < n; j++) doors.push({ w: r16(dw), h: r16(doorFace - REVEAL), b: box(faceX + REVEAL / 2 + j * (dw + REVEAL), 0, bh + REVEAL / 2, dw, frontT, doorFace - REVEAL) })
    }
    if (openH > 8 && spec.shelves > 0) {
      shelfW = r16(bayW - 1 / 16)
      for (let s = 1; s <= spec.shelves; s++) shelfBoxes.push(box(x + 1 / 32, y0, bh + t + (openH / (spec.shelves + 1)) * s, bayW - 1 / 16, sideD - 0.25, t))
    }
  })

  if (shelfBoxes.length) {
    parts.push({ name: 'Shelves', qty: shelfBoxes.length, stock: panel, t, w: r16(sideD - 0.25), l: shelfW, make: make(sideD - 0.25), boards: boards(sideD - 0.25),
      notes: 'Adjustable on shelf pins; edge-band the front.', boxes: shelfBoxes, base: true })
    if (shelfW > 32) checks.push({ id: 'shelf-sag', level: 'warn', title: 'Shelves may sag', detail: `${fmtIn(shelfW)} shelves sag under books. Glue a 1x2 strip under the front edge or add a divider.` })
  }

  const frontStock = ply ? panel : boardStock(tier, 'thin', 11.25)
  if (drawerParts.fronts.length) {
    const hs = [...new Set(drawerParts.frontsH)]
    for (const h of hs) {
      const bs = drawerParts.fronts.filter((_, i) => drawerParts.frontsH[i] === h)
      parts.push({ name: hs.length > 1 ? `Drawer fronts (${fmtIn(h)})` : 'Drawer fronts', qty: bs.length, stock: frontStock, t: frontT, w: h, l: drawerParts.frontsW,
        make: ply ? 'cut-from-sheet' : (h > 11.25 ? 'glue-up' : 'rip'), notes: 'Full overlay; 1/8" gaps all around.', boxes: bs, base: true })
    }
    const half = sheetStock(tier, '1/2')
    const db = drawerParts.boxes
    const w0 = db[0]!
    parts.push({ name: 'Drawer box sides', qty: db.length * 2, stock: half, t: half.t, w: w0.h, l: w0.l, make: 'cut-from-sheet', notes: `For ${w0.l}" side-mount slides.`,
      boxes: db.flatMap(d => [box(d.b.x, d.b.y, d.b.z, half.t, d.l, d.h), box(d.b.x + d.w - half.t, d.b.y, d.b.z, half.t, d.l, d.h)]), base: true })
    parts.push({ name: 'Drawer box fronts and backs', qty: db.length * 2, stock: half, t: half.t, w: w0.h, l: r16(w0.w - 2 * half.t), make: 'cut-from-sheet',
      boxes: db.flatMap(d => [box(d.b.x + half.t, d.b.y, d.b.z, d.w - 2 * half.t, half.t, d.h), box(d.b.x + half.t, d.b.y + d.l - half.t, d.b.z, d.w - 2 * half.t, half.t, d.h)]), base: true })
    parts.push({ name: 'Drawer bottoms', qty: db.length, stock: backStock, t: backStock.t, w: r16(w0.l), l: r16(w0.w), make: 'cut-from-sheet', notes: 'Glue and nail under the box.',
      boxes: db.map(d => box(d.b.x, d.b.y, d.b.z - backStock.t, d.w, d.l, backStock.t)), base: true })
  }
  if (doors.length) {
    parts.push({ name: 'Doors', qty: doors.length, stock: frontStock, t: frontT, w: doors[0]!.w, l: doors[0]!.h, make: ply ? 'cut-from-sheet' : 'glue-up',
      boards: ply ? undefined : Math.ceil(doors[0]!.w / 11.25), notes: 'Full overlay on 35 mm concealed hinges.', boxes: doors.map(d => d.b), base: true })
  }

  // ---- top
  if (spec.top) {
    parts.push({ name: 'Top', qty: 1, stock: panel, t: topT, w: D, l: W, make: make(D), boards: boards(D),
      notes: ply ? 'Edge-band the front and sides.' : 'Attach with figure-8 fasteners so it can move.', boxes: [box(0, 0, bh + ch, W, D, topT)], base: true })
  }

  // ---- base
  if (spec.base.style === 'legs') {
    const ls = spec.base.height > 10 ? postStock(tier) : boardStock(tier, 'thick', 1.5)
    const s = ls.t >= 2.9 ? ls.t : 1.5
    const xs = [o + 0.5, W - o - 0.5 - s]
    const ys = [y0 + 0.5, y0 + sideD + backT - 0.5 - s]
    parts.push({ name: spec.base.legStyle === 'tapered' ? 'Legs (tapered)' : 'Legs', qty: 4, stock: ls, t: s, w: s, l: r16(bh), make: 'as-is',
      notes: 'Screw through the bottom into the legs, or use leg mounting plates.', boxes: xs.flatMap(x => ys.map(y => box(x, y, 0, s, s, bh))), base: true })
  } else if (spec.base.style === 'plinth') {
    const st = boardStock(tier, 'thin', bh)
    const back = 2
    const fl = r16(Wc - 2 * back)
    const sl = r16(sideD + backT - back - 2 * 0.75 - 0.5)
    parts.push({ name: 'Plinth front and back', qty: 2, stock: st, t: 0.75, w: bh, l: fl, make: st.w > bh + 0.05 ? 'rip' : 'as-is',
      boxes: [box(o + back, y0 + back, 0, fl, 0.75, bh), box(o + back, y0 + back + 0.75 + sl, 0, fl, 0.75, bh)], base: true })
    parts.push({ name: 'Plinth sides', qty: 2, stock: st, t: 0.75, w: bh, l: sl, make: st.w > bh + 0.05 ? 'rip' : 'as-is',
      boxes: [box(o + back, y0 + back + 0.75, 0, 0.75, sl, bh), box(o + back + fl - 0.75, y0 + back + 0.75, 0, 0.75, sl, bh)], base: true })
  }

  const asserts = [
    { what: `Height: base + box + top = ${fmtIn(H)}`, ok: near(bh + ch + topT, H) },
    { what: `Width: box + overhangs = ${fmtIn(W)}`, ok: near(Wc + 2 * o, W) },
    { what: `Depth: fronts + sides + back + overhang = ${fmtIn(D)}`, ok: Math.abs((hasFronts ? frontT : 0) + sideD + backT + o - D) < 1 / 32 },
    { what: 'Bays add up to the inside width', ok: near((m + 1) * bayW + m * t, inner) }
  ]

  if (H > 30 && D / H < 0.4) checks.push({ id: 'tip', level: 'warn', title: 'Anchor it to the wall', detail: `At ${fmtIn(H)} tall and ${fmtIn(D)} deep it can tip forward, especially with drawers open. Use the anti-tip strap.` })
  if (spec.back === 'none' && H > 24) checks.push({ id: 'racking', level: 'warn', title: 'No back panel', detail: 'Without a back the box can rack side to side. Add a back or corner braces.' })
  if (drawerParts.boxes.length) checks.push({ id: 'slides', level: 'ok', title: `Drawer slides: ${slide}"`, detail: `Boxes are ${fmtIn(drawerParts.boxes[0]!.w)} wide for 1/2" side-mount slides. Buy slides before cutting and check their clearance.` })

  if (spec.back === 'none') upgrades.push({ id: 'back', title: 'Add a back panel', why: 'Stops racking and hides the wall.', adds: '1/4" plywood back' })
  upgrades.push({ id: 'soft-close', title: 'Soft-close hardware', why: 'Quieter doors and drawers.', adds: 'Soft-close slides and hinges' })
  // ---- dimension chains: the fronts set the chains; overall sizes go outside
  const fronts = parts.filter(p => /fronts|doors/i.test(p.name)).flatMap(p => p.boxes)
  const uniq = (a: number[]) => [...new Set(a.map(r16))].sort((x, y) => x - y)
  const xs = uniq([0, W, o, W - o, ...fronts.flatMap(b => [b.x, b.x + b.dx])].filter((v, i, a) => a.every(u => u === v || Math.abs(u - v) > 0.3)))
  const zs = uniq([0, bh, H, ...fronts.flatMap(b => [b.z, b.z + b.dz])].filter((v, i, a) => a.every(u => u === v || Math.abs(u - v) > 0.3)))
  const dims: TemplateResult['dims'] = [
    { view: 'front', axis: 'h', side: 'above', row: 0, marks: xs.length > 2 && xs.length < 14 ? xs : [0, W] },
    { view: 'front', axis: 'h', side: 'below', row: 0, marks: [0, W], labels: ['OVERALL'] },
    { view: 'front', axis: 'v', side: 'left', row: 0, marks: [0, H], labels: ['HEIGHT'] },
    { view: 'front', axis: 'v', side: 'right', row: 0, marks: zs.length > 2 && zs.length < 16 ? zs : [0, H] },
    { view: 'side', axis: 'h', side: 'below', row: 0, marks: [0, D], labels: ['OVERALL'] },
    { view: 'side', axis: 'v', side: 'right', row: 0, marks: uniq([0, bh, bh + ch, H]) },
    { view: 'top', axis: 'h', side: 'below', row: 0, marks: [0, W], labels: [null] },
    { view: 'top', axis: 'v', side: 'right', row: 0, marks: [0, D] }
  ]
  const drawerBox = parts.find(p => p.name === 'Drawer box sides')
  const details: TemplateResult['details'] = [
    { kind: 'case-corner', t, joinery, label: 'CARCASS CORNER, SECTION' },
    ...(drawerBox ? [{ kind: 'drawer' as const, front: 0.75, boxT: 0.5, slide: drawerBox.l, label: 'DRAWER, SECTION THROUGH THE SIDE' }] : []),
    ...(spec.top ? [{ kind: 'top-attach' as const, topT, apronH: 0, apronT: t, how: (ply ? 'screws' : 'figure8') as 'screws' | 'figure8', label: 'TOP ATTACHMENT, SECTION' }] : [])
  ]
  const jName = { pocket: 'pocket screws and glue', screws: 'glue and screws', dowels: 'dowels and glue', mortise: 'dados and glue' }[joinery]
  const notes = [
    'All dimensions in inches. Plywood runs thinner than its name; measure it and adjust dado widths.',
    `Carcass joints: ${jName}. The back squares the box, so cut it square and fit it last.`,
    drawerBox ? `Buy the drawer slides first (${fmtIn(drawerBox.l)}) and check their clearance before cutting drawer parts.` : '',
    'Fronts are full overlay with 1/8" gaps. Size them from the built box, not only from these drawings.'
  ].filter(Boolean)
  const steps = [
    ply ? 'Break the plywood into strips on the cut diagrams, rips first, then crosscut the parts.' : 'Glue up any wide panels, then cut the parts.',
    ply ? 'Edge-band the exposed front edges.' : '',
    'Assemble the box: sides to top and bottom, then dividers. Check the diagonals.',
    'Fit the back to square the box.',
    spec.base.style === 'legs' ? 'Attach the legs to the bottom.' : spec.base.style === 'plinth' ? 'Build the plinth and set the box on it.' : '',
    drawerBox ? 'Build the drawer boxes, mount the slides, then fit the drawers.' : '',
    spec.bays.some(b => b.door !== 'none') ? 'Drill the hinge cups and hang the doors.' : '',
    'Attach the fronts with 1/8" gaps, using spacers.',
    spec.top ? 'Attach the top from inside.' : '',
    'Sand, finish, and add the pulls.'
  ].filter(Boolean)

  return { parts, asserts, checks, upgrades, dims, details, notes, steps }
}

function jn(j: Joinery) {
  switch (j) {
    case 'pocket': return 'Pocket screws every 6" to 8", plus glue.'
    case 'screws': return 'Glue and 1-1/4" screws through the sides, every 6".'
    case 'dowels': return 'Dowels every 6", plus glue.'
    case 'mortise': return 'Dadoes 1/4" deep, glued.'
  }
}
