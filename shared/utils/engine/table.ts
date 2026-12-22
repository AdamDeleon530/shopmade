import type { Box, Check, Detail, DimChain, Feature, Joinery, LegShape, Part, TableSpec, Tier, Upgrade } from '../../types/plan'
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
export interface TemplateResult {
  parts: Draft[]
  asserts: Array<{ what: string, ok: boolean }>
  checks: Check[]
  upgrades: Upgrade[]
  dims: DimChain[]
  details: Detail[]
  notes: string[]
  steps: string[]
}

/** A classic vase-turned leg, used when the photo reading gave no profile */
export const DEFAULT_TURNED: LegShape = {
  topBlock: 0.22, footBlock: 0.16,
  profile: [
    { at: 0, size: 0.8 }, { at: 0.06, size: 0.92 }, { at: 0.1, size: 0.7 }, { at: 0.35, size: 0.62 },
    { at: 0.62, size: 0.9 }, { at: 0.78, size: 0.66 }, { at: 0.86, size: 0.74 }, { at: 0.9, size: 0.6 }, { at: 0.95, size: 0.85 }, { at: 1, size: 0.8 }
  ]
}

/** Clamp a photo-read leg shape to something buildable */
export function cleanShape(style: TableSpec['legs']['style'], shape: LegShape | undefined, apronFrac: number): LegShape | undefined {
  const c = (n: unknown, lo: number, hi: number, d: number) => typeof n === 'number' && Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d
  if (style === 'turned') {
    const topBlock = c(shape?.topBlock, Math.max(0.08, apronFrac), 0.45, Math.max(DEFAULT_TURNED.topBlock, apronFrac))
    const footBlock = c(shape?.footBlock, 0, 0.3, DEFAULT_TURNED.footBlock)
    let profile = (shape?.profile ?? []).filter(p => p && typeof p.at === 'number' && typeof p.size === 'number')
      .map(p => ({ at: c(p.at, 0, 1, 0), size: c(p.size, 0.3, 1, 0.8) })).sort((a, b) => a.at - b.at)
    if (profile.length < 3) profile = DEFAULT_TURNED.profile!
    if (profile[0]!.at > 0) profile.unshift({ at: 0, size: profile[0]!.size })
    if (profile[profile.length - 1]!.at < 1) profile.push({ at: 1, size: profile[profile.length - 1]!.size })
    return { topBlock, footBlock, profile }
  }
  const splay = c(shape?.splay, 0, 12, 0)
  const splayDir = (['length', 'depth', 'both'] as const).includes(shape?.splayDir as any) ? shape!.splayDir! : 'both'
  const section = (['round', 'oval', 'octagon'] as const).includes(shape?.section as any) ? shape!.section : undefined
  const bracket = shape?.bracket && Number(shape.bracket.length) > 0.5 && Number(shape.bracket.height) > 0.5
    ? { length: c(shape.bracket.length, 1, 12, 4), height: c(shape.bracket.height, 1, 10, 3) } : undefined
  // A measured outline: widths from the floor up, smoothed into order; the top is 1 by definition
  let widths = (shape?.widths ?? []).filter(p => p && Number.isFinite(p.at) && Number.isFinite(p.size))
    .map(p => ({ at: c(p.at, 0, 1, 0), size: c(p.size, 0.25, 1.4, 1) })).sort((a, b) => a.at - b.at)
  if (widths.length < 3) widths = []
  else {
    if (widths[0]!.at > 0) widths.unshift({ at: 0, size: widths[0]!.size })
    const topSize = widths[widths.length - 1]!.size
    if (widths[widths.length - 1]!.at < 1) widths.push({ at: 1, size: topSize })
    const k = 1 / Math.max(...widths.map(w => w.size))
    widths = widths.map(w => ({ at: w.at, size: Math.round(w.size * k * 1000) / 1000 }))
  }
  const extra = { ...(section ? { section } : {}), ...(widths.length ? { widths } : {}), ...(bracket ? { bracket } : {}) }
  if (style === 'tapered') {
    const taperStart = c(shape?.taperStart, 0.3, 1 - apronFrac, 1 - apronFrac - 0.03)
    // Splayed and tapered legs narrow over their whole length (the taper starts at the top)
    const start = splay >= 1 || widths.length ? 1 : taperStart
    const foot = widths.length ? Math.min(0.95, Math.max(0.3, widths[0]!.size)) : c(shape?.foot, 0.35, 0.9, splay >= 1 ? 0.5 : 0.65)
    return { topBlock: 1 - start, footBlock: 0, taperStart: start, foot, ...(splay >= 1 ? { splay, splayDir } : {}), ...extra }
  }
  if (style === 'square' && (splay >= 1 || section || bracket)) return { topBlock: 0, footBlock: 0, taperStart: 1, foot: 1, ...(splay >= 1 ? { splay, splayDir } : {}), ...extra }
  return undefined
}

const near = (a: number, b: number) => Math.abs(a - b) < 1e-4
const box = (x: number, y: number, z: number, dx: number, dy: number, dz: number): Box => ({ x, y, z, dx, dy, dz })

/** Legged tables and benches: legs, aprons, a glued-up top, optional lower shelf and stretchers. */
export function buildTable(spec: TableSpec, tier: Tier, joinery: Joinery, o: TableOverrides = {}): TemplateResult {
  const { width: W, depth: D, height: H } = spec.size
  const parts: Draft[] = []
  const checks: Check[] = []
  const upgrades: Upgrade[] = []
  const heavy = spec.use === 'dining' || spec.use === 'bench' || spec.use === 'coffee'

  // ---- top
  const thickTop = o.topT ?? spec.top.thick ?? (heavy ? TIERS[tier].thick.t : 0.75)
  const topStock = boardStock(tier, thickTop >= 1.4 ? 'thick' : 'thin', o.topBoardW ?? (spec.top.boards === 'wide' ? 7.25 : 5.5))
  const topT = o.topT ?? (spec.top.thick && spec.top.thick > topStock.t + 0.1 ? spec.top.thick : topStock.t)
  const bw = o.topBoardW ?? topStock.w
  const legH = H - topT

  // ---- legs
  const square = spec.legs.style !== 'L'
  const s = o.legSize ?? (spec.legs.style === 'L' ? 3.5 : spec.legs.size ?? (heavy || spec.use === 'console' || spec.use === 'desk' ? postStock(tier).t : 1.5))
  const oe = spec.top.overhangEnd + spec.legs.inset
  const os = spec.top.overhangSide + spec.legs.inset
  const Lx = W - 2 * oe // outside of legs, long way
  const Ly = D - 2 * os
  const legX = [oe, W - oe - s]
  const legY = [os, D - os - s]

  // A split top is several pieces with a gap: end to end (gap across the width) or planks (gaps along the length).
  // Breadboard ends close off both ends: the main field sits between them.
  const ends = spec.top.ends && spec.top.ends > 0 ? spec.top.ends : 0
  const fieldX = ends, fieldW = W - 2 * ends
  const split = spec.top.split && spec.top.split.pieces > 1 ? spec.top.split : undefined
  const n = split?.pieces ?? 1, g = split?.gap ?? 0
  const across = split?.dir !== 'along'
  const pieceL = split && across ? (fieldW - (n - 1) * g) / n : fieldW
  const pieceW = split && !across ? (D - (n - 1) * g) / n : D
  const nB = Math.ceil((pieceW - 1e-6) / bw)
  const topBoxes = Array.from({ length: n }, (_, i) => across
    ? box(fieldX + i * (pieceL + g), 0, legH, pieceL, D, topT)
    : box(fieldX, i * (pieceW + g), legH, fieldW, pieceW, topT))
  const bevel = spec.top.edge === 'bevel' ? { width: r16(Math.min(1.5, topT)), edge: r16(topT * 0.45) } : undefined
  const roundR = spec.top.edge === 'round' ? r16(Math.min(0.5, topT * 0.4)) : 0
  // Corner radius in plan: limited so the curve fits on the outer pieces (end boards or the field)
  const cornerMax = Math.min(D / 2, (ends || (across ? pieceL : fieldW)) - 0.25, split && !across ? pieceW - 0.25 : Infinity)
  const cornerR = spec.top.corner && spec.top.corner > 0.2 ? r16(Math.max(0.25, Math.min(spec.top.corner, cornerMax))) : 0
  const edgeFeatures: Feature[] = [
    ...(bevel ? [{ kind: 'bevel' as const, ...bevel }] : []),
    ...(roundR ? [{ kind: 'roundover' as const, radius: roundR }] : []),
    ...(cornerR ? [{ kind: 'corners' as const, radius: cornerR }] : [])
  ]
  const topFeatures: Feature[] = [
    ...(nB > 1 ? [{ kind: 'seams' as const, boards: nB, boardW: pieceW / nB }] : []),
    ...edgeFeatures
  ]
  const topNotes = [
    split ? `${n} separate pieces with a ${fmtIn(g)} gap between them${across ? ' across the width' : ' running the length'}. Use ${fmtIn(g)} spacers when you attach them.` : '',
    nB > 1 ? `Glue ${nB} boards edge to edge (${fmtIn(nB * bw)} wide), rip to ${fmtIn(pieceW)}, then cut to ${fmtIn(pieceL)}. Cut boards 2" long and trim after glue-up.` : '',
    bevel ? `Bevel the underside of every outside edge: ${fmtIn(bevel.width)} in from the edge, leaving ${fmtIn(bevel.edge)} of edge showing.` : '',
    cornerR ? `Round the ${ends ? '' : 'four '}outside corners: ${fmtIn(cornerR)} radius${ends ? ' (on the end boards)' : ''}.` : '',
    roundR ? `Round over the outside edges, top and bottom, with a ${fmtIn(roundR)} roundover bit.` : ''
  ].filter(Boolean).join(' ')
  const topName = split ? (across ? 'Top pieces' : 'Top planks') : 'Top'
  parts.push({
    name: topName, qty: n, stock: { ...topStock, t: topT, w: bw }, t: topT, w: r16(pieceW), l: r16(pieceL),
    make: nB > 1 ? 'glue-up' : 'as-is', boards: nB, features: topFeatures,
    notes: topNotes || undefined,
    boxes: topBoxes, base: true
  })
  if (ends) {
    const endStock = boardStock(tier, topT >= 1.4 ? 'thick' : 'thin', ends)
    parts.push({
      name: 'Breadboard ends', qty: 2, stock: { ...endStock, t: topT }, t: topT, w: r16(ends), l: r16(D),
      make: endStock.w > ends + 0.05 ? 'rip' : 'as-is', features: edgeFeatures,
      notes: `Run across each end of the top, grain across the table. Join with 3/8" dowels every 6", glued only in the middle 6" so the top can move; ${split && !across ? 'they close off the ends of the gap.' : 'leave the outer dowels unglued.'}`,
      boxes: [box(0, 0, legH, ends, D, topT), box(W - ends, 0, legH, ends, D, topT)], base: true
    })
  }
  const nTop = nB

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
  }
  const apronFrac = spec.apron ? (spec.apron.height + 0.5) / legH : 0.12
  const shape = cleanShape(spec.legs.style, spec.legs.shape, apronFrac)
  // Splayed feet must stay under the top: limit the lean to the overhang
  const dir = shape?.splayDir ?? 'both'
  const room = dir === 'length' ? oe : dir === 'depth' ? os : Math.min(oe, os)
  const maxSplay = Math.atan(Math.max(0, room - 0.5) / legH) * 180 / Math.PI
  const splay = shape?.splay ? Math.round(Math.min(shape.splay, maxSplay) * 2) / 2 : 0
  const legFeatures: Feature[] = shape?.profile ? [{ kind: 'turned', shape }] : shape?.taperStart ? [{ kind: 'tapered', start: shape.taperStart, foot: shape.foot!, ...(splay ? { splay, splayDir: dir } : {}), ...(shape.section ? { section: shape.section } : {}), ...(shape.widths ? { widths: shape.widths } : {}) }] : []
  const section = shape?.section
  const sectionNote = !section ? '' : section === 'octagon'
    ? ' Shape the legs eight-sided: after tapering, take the four corners off at 45° (table saw or a router chamfer bit) so all eight faces match.'
    : ` Shape the legs ${section === 'oval' ? 'oval (wider seen from the front than the side)' : 'round'}: taper them square first, then take the corners off at 45° to make them eight-sided, then round them with a spokeshave or rasp and sand. A lathe does it in one step if you have one.`
  const curved = shape?.widths && shape.widths.some((w, i, a) => i > 0 && i < a.length - 1 && Math.abs(w.size - (a[0]!.size + (a[a.length - 1]!.size - a[0]!.size) * w.at)) > 0.04)
  const tanA = Math.tan(splay * Math.PI / 180)
  const axes = dir === 'both' ? 2 : 1
  const legLen = splay ? r16(legH * Math.sqrt(1 + axes * tanA * tanA)) : r16(legH)
  const splayNote = !splay ? '' : dir === 'both'
    ? ` Legs lean out ${splay}° both ways toward their corner: cut the top and foot at ${splay}° in both directions (a compound cut) so they sit flat.`
    : ` Legs lean out ${splay}° toward the ${dir === 'length' ? 'ends' : 'sides'} of the table: cut the top and foot at ${splay}° so they sit flat.`
  if (spec.legs.style === 'turned') {
    parts.push({ name: 'Turned legs (buy)', features: legFeatures, qty: 4, stock: { kind: 'buy', name: `turned leg ${fmtIn(s)} x ${fmtIn(Math.ceil(legH + 1), '')}"`, material: TIERS[tier].post.material, t: s, w: s },
      t: s, w: s, l: r16(legH), make: 'buy', notes: `Buy pre-turned legs at least ${fmtIn(legH + 1)} long and trim to ${fmtIn(legH)}, or turn your own on a lathe.`,
      boxes: legX.flatMap(x => legY.map(y => box(x, y, 0, s, s, legH))), base: true })
  } else if (spec.legs.style === 'panel') {
    // One solid slab at each end, glued up from boards, grain running up
    const pb = boardStock(tier, s >= 1.4 ? 'thick' : 'thin', 7.25)
    const nP = Math.ceil((Ly - 1e-6) / pb.w)
    parts.push({ name: 'End panels', qty: 2, stock: { ...pb, t: s }, t: s, w: r16(Ly), l: r16(legH), make: nP > 1 ? 'glue-up' : 'as-is', boards: nP,
      features: nP > 1 ? [{ kind: 'seams', boards: nP, boardW: Ly / nP }] : [],
      notes: `Glue ${nP} boards edge to edge with the grain running up, then cut to ${fmtIn(Ly)} x ${fmtIn(legH)}. The panels do the job of end aprons.`,
      boxes: legX.map(x => box(x, os, 0, s, Ly, legH)), base: true })
  } else if (spec.legs.style === 'sled') {
    // A rectangular frame at each end: two posts standing on a floor runner, capped by a rail under the top
    const post = s >= 2.4 ? postStock(tier) : boardStock(tier, 'thick', s)
    const fh = r16(Math.min(s, 3.5)), rh = spec.apron ? spec.apron.height : r16(Math.min(s, 3.5))
    const ph = legH - fh - rh
    parts.push({ name: 'Sled posts', qty: 4, stock: post, t: s, w: s, l: r16(ph), make: post.t > s + 0.05 ? 'rip' : 'as-is',
      notes: 'Stand between the floor runner and the top rail; glue and screw or dowel.',
      boxes: legX.flatMap(x => legY.map(y => box(x, y, fh, s, s, ph))), base: true })
    parts.push({ name: 'Sled feet', qty: 2, stock: post, t: s, w: fh, l: r16(Ly), make: post.w > fh + 0.05 ? 'rip' : 'as-is',
      notes: 'Runs across the depth on the floor; the posts sit on it.',
      boxes: legX.map(x => box(x, os, 0, s, Ly, fh)), base: true })
    parts.push({ name: 'Sled top rails', qty: 2, stock: post, t: s, w: rh, l: r16(Ly), make: post.w > rh + 0.05 ? 'rip' : 'as-is',
      notes: 'Runs across the depth under the top and caps the posts. It does the job of an end apron.',
      boxes: legX.map(x => box(x, os, legH - rh, s, Ly, rh)), base: true })
  } else if (spec.legs.style !== 'L') {
    const post = postStock(tier)
    const stock = s > post.t + 0.05 ? { ...post, name: `${fmtIn(s, '')}" square leg blank (glued up)`, t: s, w: s } : s >= 2.4 ? post : boardStock(tier, 'thick', s)
    const legWords = [section, splay ? 'splayed' : '', spec.legs.style === 'tapered' ? 'tapered' : ''].filter(Boolean)
    const legName = legWords.length ? `Legs (${legWords.join(', ')})` : 'Legs'
    const taperNote = shape?.taperStart && shape.foot! < 1
      ? (curved ? `Taper all four faces from ${fmtIn(s)} at the top to ${fmtIn(s * shape.foot!)} at the foot, following the curve on the leg drawing (make a thin plywood pattern of it).`
        : splay || shape.widths ? `Taper all four faces evenly from the top down to ${fmtIn(s * shape.foot!)}${shape.section ? '' : ' square'} at the foot.` : `Taper the two inside faces from ${fmtIn(legH * shape.taperStart)} above the floor down to ${fmtIn(s * shape.foot!)} at the foot.`) + ' Cut joinery before tapering.'
      : ''
    parts.push({ name: legName, qty: 4, stock, t: s, w: s, l: legLen, features: legFeatures,
      make: stock.t > s + 0.05 ? 'rip' : 'as-is',
      notes: (taperNote + splayNote + sectionNote).trim() || undefined,
      boxes: legX.flatMap(x => legY.map(y => box(x, y, 0, s, s, legH))), base: true })
  }

  // ---- aprons
  let apronInfo: { ah: number, at: number, sb: number, z: number } | undefined
  let shelfInfo: { zr: number, top: number } | undefined
  let stretcherInfo: { z: number, t: number } | undefined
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
    apronInfo = { ah, at, sb, z }
    parts.push({ name: 'Long aprons', qty: 2, stock, t: at, w: ah, l: r16(longShoulder + (mortise ? 2 * ten.long : 0)), features: jointFeatures(joinery, ten.long, at, ah),
      make: stock.w > ah + 0.05 ? 'rip' : 'as-is', notes: joinNote(joinery, ten.long),
      boxes: [box(oe + s, os + sb, z, longShoulder, at, ah), box(oe + s, D - os - sb - at, z, longShoulder, at, ah)], base: true })
    if (spec.legs.style !== 'sled' && spec.legs.style !== 'panel') parts.push({ name: 'End aprons', qty: 2, stock, t: at, w: ah, l: r16(endShoulder + (mortise ? 2 * ten.end : 0)), features: jointFeatures(joinery, ten.end, at, ah),
      make: stock.w > ah + 0.05 ? 'rip' : 'as-is', notes: joinNote(joinery, ten.end),
      boxes: [box(oe + sb, os + s, z, at, endShoulder, ah), box(W - oe - sb - at, os + s, z, at, endShoulder, ah)], base: true })
    // Curved brackets: from each leg's inside face along the long aprons, under them, full height at the leg
    if (shape?.bracket && !['sled', 'panel', 'L'].includes(spec.legs.style)) {
      const bl = r16(Math.min(shape.bracket.length, longShoulder / 3)), bh = r16(Math.min(shape.bracket.height, z * 0.35))
      const bStock = boardStock(tier, 'thin', bh)
      parts.push({ name: 'Leg brackets', qty: 4, stock: { ...stock, ...bStock, t: at }, t: at, w: bh, l: bl, make: bStock.w > bh + 0.05 ? 'rip' : 'as-is',
        features: [{ kind: 'bracket', length: bl, height: bh }],
        notes: `Trace the curve from a plywood pattern, cut with a jigsaw and sand to the line. Glue to the leg and under the apron; one screw up into the apron.`,
        boxes: [os + sb, D - os - sb - at].flatMap(y => [box(oe + s, y, z - bh, bl, at, bh), box(W - oe - s - bl, y, z - bh, bl, at, bh)]), base: true })
    }
  }

  // ---- lower shelf: rails front and back, boards across the depth between the legs
  if (spec.lowerShelf) {
    const shelfT = 0.75
    const rail = boardStock(tier, 'thin', 3.5)
    const top = spec.lowerShelf.height
    const zr = top - shelfT - 3.5
    shelfInfo = { zr, top }
    parts.push({ name: 'Shelf rails', qty: 2, stock: rail, t: 0.75, w: 3.5, l: r16(longShoulder + (mortise ? 2 * ten.long : 0)), make: 'as-is', features: jointFeatures(joinery, ten.long, 0.75, 3.5),
      notes: joinNote(joinery, ten.long), boxes: [box(oe + s, os, zr, longShoulder, 0.75, 3.5), box(oe + s, D - os - 0.75, zr, longShoulder, 0.75, 3.5)], base: true })
    const sbw = 5.5
    const gap = spec.lowerShelf.gap
    const n = Math.max(1, Math.floor((longShoulder + gap) / (sbw + gap)))
    const real = n > 1 ? (longShoulder - n * sbw) / (n - 1) : 0
    parts.push({ name: 'Shelf boards', qty: n, stock: boardStock(tier, 'thin', sbw), t: shelfT, w: sbw, l: r16(Ly), make: 'as-is', features: [{ kind: 'slats', count: n, gap: real }],
      notes: `Space ${n} boards ${fmtIn(real)} apart between the legs; screw down into the rails.`,
      boxes: Array.from({ length: n }, (_, i) => box(oe + s + i * (sbw + real), os, top - shelfT, sbw, Ly, shelfT)), base: true })
    if (Ly > 30) checks.push({ id: 'shelf-span', level: 'warn', title: 'Long shelf boards', detail: `Shelf boards span ${fmtIn(Ly)} between rails. Fine for blankets and baskets; for heavy loads add a center rail.` })
  }

  // ---- stretchers
  const endFrames = spec.legs.style === 'sled' || spec.legs.style === 'panel'
  if (spec.stretchers !== 'none' && !endFrames) {
    const st = boardStock(tier, 'thick', 3.5)
    const z = spec.lowerShelf ? 3 : 4
    stretcherInfo = { z, t: st.t }
    parts.push({ name: 'End stretchers', qty: 2, stock: st, t: st.t, w: 3.5, l: r16(endShoulder + (mortise ? 2 * ten.end : 0)), make: 'as-is', features: jointFeatures(joinery, ten.end, st.t, 3.5),
      notes: joinNote(joinery, ten.end), boxes: [box(oe + (s - st.t) / 2, os + s, z, st.t, endShoulder, 3.5), box(W - oe - s + (s - st.t) / 2, os + s, z, st.t, endShoulder, 3.5)], base: true })
    if (spec.stretchers === 'H') {
      const inner = s / 2 + st.t / 2
      const len = Lx - 2 * inner
      parts.push({ name: 'Center stretcher', qty: 1, stock: st, t: st.t, w: 3.5, l: r16(len + (mortise ? 2 * ten.long : 0)), make: 'as-is',
        notes: 'Runs between the end stretchers at the middle of the table.', boxes: [box(oe + inner, D / 2 - st.t / 2, z, len, st.t, 3.5)], base: true })
    }
  }

  // ---- mortises (or joint marks) on the legs, measured from the top of the leg
  const postLegs = !endFrames && spec.legs.style !== 'L'
  if (postLegs) {
    const leg = parts.find(p => /legs/i.test(p.name))!
    const marks: Feature[] = []
    const tenT = (t: number) => r16(Math.max(0.25, Math.round((t / 3) * 8) / 8))
    if (apronInfo && mortise) {
      const tt = tenT(apronInfo.at), len = apronInfo.ah - 1
      const fromOutside = r16(apronInfo.sb + (apronInfo.at - tt) / 2)
      marks.push({ kind: 'mortise', face: 'long side', fromTop: 0.5, length: len, thick: tt, depth: r16(ten.long + 1 / 16), fromOutside, for: 'long apron' })
      marks.push({ kind: 'mortise', face: 'end', fromTop: 0.5, length: len, thick: tt, depth: r16(ten.end + 1 / 16), fromOutside, for: 'end apron' })
    }
    if (shelfInfo && mortise) marks.push({ kind: 'mortise', face: 'long side', fromTop: r16(legH - shelfInfo.zr - 3.5 + 0.5), length: 2.5, thick: 0.25, depth: r16(ten.long + 1 / 16), fromOutside: 0.25, for: 'shelf rail' })
    if (stretcherInfo && mortise) marks.push({ kind: 'mortise', face: 'end', fromTop: r16(legH - stretcherInfo.z - 3.5 + 0.5), length: 2.5, thick: tenT(stretcherInfo.t), depth: r16(ten.end + 1 / 16), fromOutside: r16((s - tenT(stretcherInfo.t)) / 2), for: 'end stretcher' })
    leg.features = [...(leg.features ?? []), ...marks]
  }

  // ---- dimension chains for the drawings
  const dims: DimChain[] = []
  const vMarks = (h: number[]) => [...new Set(h.map(r16))].sort((a, b) => a - b)
  // Splayed legs: their feet stand wider than their tops; store drawings give the spread at the floor
  const offL = splay && dir !== 'depth' ? legH * tanA : 0, offD = splay && dir !== 'length' ? legH * tanA : 0
  const footIn = splay && shape?.foot && shape.foot < 1 ? (s - s * shape.foot) / 2 : 0
  const endsW = spec.top.ends ?? 0
  dims.push({ view: 'front', axis: 'h', side: 'above', row: 0, marks: [0, oe, W - oe, W], labels: [undefined, null, undefined] })
  if (endsW) dims.push({ view: 'front', axis: 'h', side: 'above', row: 1, marks: [0, endsW, W - endsW, W], labels: [undefined, null, undefined] })
  dims.push({ view: 'front', axis: 'h', side: 'above', row: endsW ? 2 : 1, marks: [0, W], labels: ['OVERALL'] })
  const legWord = endFrames ? 'ENDS' : 'LEGS'
  dims.push({ view: 'front', axis: 'h', side: 'below', row: 0, marks: offL ? [oe - offL + footIn, W - oe + offL - footIn] : [oe, W - oe], labels: [offL ? `${legWord} O/S AT THE FLOOR` : `${legWord} OUTSIDE TO OUTSIDE`] })
  dims.push({ view: 'front', axis: 'h', side: 'inside', row: 0, at: legH * 0.5, marks: [oe + s, W - oe - s], labels: [`BETWEEN ${legWord}`] })
  dims.push({ view: 'front', axis: 'v', side: 'left', row: 0, marks: [0, H], labels: ['HEIGHT'] })
  const fv = [0, legH, H]
  const fl: Record<number, string> = {}
  if (apronInfo) { fv.push(apronInfo.z); fl[r16(apronInfo.z)] = 'APRON' }
  if (shelfInfo) { fv.push(shelfInfo.zr, shelfInfo.top); fl[r16(shelfInfo.zr)] = 'SHELF' }
  if (stretcherInfo && !shelfInfo) fv.push(stretcherInfo.z)
  const fm = vMarks(fv)
  dims.push({ view: 'front', axis: 'v', side: 'right', row: 0, marks: fm, labels: fm.slice(0, -1).map(m => fl[m] ?? (m === r16(legH) ? 'TOP' : undefined)) })
  dims.push({ view: 'side', axis: 'h', side: 'above', row: 0, marks: [0, os, D - os, D], labels: [undefined, null, undefined] })
  dims.push({ view: 'side', axis: 'h', side: 'above', row: 1, marks: [0, D], labels: ['OVERALL'] })
  dims.push({ view: 'side', axis: 'h', side: 'below', row: 0, marks: offD || footIn ? [os - offD + footIn, D - os + offD - footIn] : [os, D - os], labels: [offD || footIn ? `${legWord} O/S AT THE FLOOR` : `${legWord} O/S`] })
  dims.push({ view: 'side', axis: 'h', side: 'inside', row: 0, at: legH * 0.5, marks: [os + s, D - os - s], labels: [null] })
  if (stretcherInfo) dims.push({ view: 'side', axis: 'v', side: 'right', row: 0, marks: vMarks([0, stretcherInfo.z, stretcherInfo.z + 3.5]), labels: [undefined, 'STRETCHER'] })
  dims.push({ view: 'top', axis: 'h', side: 'below', row: 0, marks: [0, W], labels: [null] })
  dims.push({ view: 'top', axis: 'v', side: 'right', row: 0, marks: [0, D] })

  // ---- joint details for the joinery sheet
  const details: Detail[] = []
  const tt = apronInfo ? r16(Math.max(0.25, Math.round((apronInfo.at / 3) * 8) / 8)) : 0.25
  if (apronInfo && postLegs) {
    details.push({ kind: 'leg-corner', legSize: s, apronT: apronInfo.at, setback: apronInfo.sb, joinery, tenon: mortise ? { length: ten.long, thick: tt } : undefined, label: 'LEG CORNER, PLAN SECTION THROUGH THE APRONS' })
    details.push({ kind: 'apron-joint', legSize: s, apronH: apronInfo.ah, apronT: apronInfo.at, joinery, tenon: mortise ? { length: ten.long, thick: tt, width: apronInfo.ah - 1 } : undefined, label: 'APRON TO LEG, SEEN FROM INSIDE' })
    details.push({ kind: 'top-attach', topT, apronH: apronInfo.ah, apronT: apronInfo.at, how: 'figure8', label: 'TOP ATTACHMENT, SECTION' })
  }
  if (spec.lowerShelf) details.push({ kind: 'shelf', railH: 3.5, shelfT: 0.75, label: 'SHELF BOARDS ON RAILS, SECTION' })

  // ---- notes and build steps
  const jName = { pocket: 'pocket screws and glue', screws: 'glue and screws', dowels: 'dowels and glue', mortise: 'mortise and tenon, glued' }[joinery]
  const notes = [
    'All dimensions in inches. Check every board\'s real thickness and width before cutting joinery.',
    `Base joints: ${jName}.`,
    `Top: ${n > 1 ? `${n} pieces with a ${fmtIn(g)} gap; ` : ''}${nTop > 1 ? `${nTop} boards glued edge to edge${n > 1 ? ' in each piece' : ''}. ` : ''}It moves with the seasons, so fasten it with figure-8s and never glue it to the base.`,
    spec.legs.style === 'turned' ? 'Legs are bought pre-turned; buy them long and trim from the top.' : spec.legs.style === 'tapered' ? 'Cut all joinery in the legs before tapering.' : '',
    'Dry-fit the whole base before glue. Measure diagonals; they should match within 1/16".'
  ].filter(Boolean)
  const steps = [
    `Buy the boards on the shopping list and let them sit in the room a few days.`,
    nTop > 1 ? `Glue up the top${n > 1 ? ` pieces (${n}), each` : ''} from ${nTop} boards. Alternate the growth rings. Flatten, then trim to ${fmtIn(pieceL)} x ${fmtIn(pieceW)}.` : `Cut the top${n > 1 ? ` pieces (${n})` : ''} to ${fmtIn(pieceL)} x ${fmtIn(pieceW)}.`,
    ends ? 'Fit the breadboard ends across both ends of the top with dowels; glue only the middle dowels.' : '',
    bevel ? 'Cut the bevel on the underside of the top edges (table saw tilted, or a hand plane), then sand.' : '',
    cornerR ? `Make a corner template from 1/4" plywood: draw the ${fmtIn(cornerR)} radius with a compass (or trace a can or lid of that size). Trace it on each outside corner, cut 1/16" outside the line with a jigsaw, then sand or flush-trim to the line.` : '',
    roundR ? `Round over the outside edges of the top, top and bottom, with a ${fmtIn(roundR)} roundover bit in a router. Cut the corners first so the profile runs around them.` : '',
    spec.legs.style === 'turned' ? `Trim the bought legs to ${fmtIn(legH)}.`
      : spec.legs.style === 'panel' ? `Glue up the two end panels and cut them to ${fmtIn(Ly)} x ${fmtIn(legH)}.`
      : spec.legs.style === 'sled' ? 'Cut the sled posts, feet and top rails. Build each end frame: posts on the foot, top rail across, glued and screwed or doweled. Check it is square.'
      : `Cut the legs to ${fmtIn(legH)}.`,
    splay ? `Cut the ${splay}° ${dir === 'both' ? 'compound ' : ''}angle at the top and foot of each leg.` : '',
    section ? (section === 'octagon' ? 'Chamfer the four corners of each leg to make it eight-sided.' : `Shape each leg ${section}: corners off to eight sides, then spokeshave or rasp round and sand (or turn it on a lathe).`) : '',
    mortise ? 'Lay out and cut the mortises in the legs (see the leg drawing), then the tenons on the aprons and rails. Fit each joint.' : joinery === 'pocket' ? 'Drill pocket holes in each end of every apron and rail, on the inside face.' : joinery === 'dowels' ? 'Drill the dowel holes with a jig, matching each apron end to its leg.' : 'Pre-drill the screw holes through the legs.',
    shape?.taperStart && shape.foot! < 1 ? (splay ? 'Taper all four faces of each leg.' : 'Taper the two inside faces of each leg.') : '',
    endFrames ? '' : `Glue up the two end assemblies (legs, end aprons${stretcherInfo ? ', stretchers' : ''}) first. Let them dry.`,
    shape?.bracket && postLegs && spec.apron ? 'Cut the four curved brackets from the pattern and glue them under the long aprons against the legs.' : '',
    `Join the ${endFrames ? (spec.legs.style === 'sled' ? 'two end frames' : 'two end panels') : 'end assemblies'} with the long aprons${shelfInfo ? ' and shelf rails' : ''}. Check that the base is square.`,
    spec.lowerShelf ? 'Fit the shelf boards on the rails with even gaps and screw them down.' : '',
    'Sand everything to 180 or 220 grit and ease the edges.',
    n > 1 ? `Attach the top pieces upside down on a blanket with figure-8 fasteners, with ${fmtIn(g)} spacers in the gap${n > 2 ? 's' : ''}.` : 'Attach the top upside down on a blanket with figure-8 fasteners.',
    'Apply the finish. Two to three coats, sanding lightly between.'
  ].filter(Boolean)

  // ---- asserts: the model must add back up to the size
  const asserts = [
    { what: `Length: overhangs + legs + apron = ${fmtIn(W)}`, ok: near(2 * oe + 2 * s + longShoulder, W) },
    { what: `Width: overhangs + legs + end apron = ${fmtIn(D)}`, ok: near(2 * os + 2 * s + endShoulder, D) },
    { what: `Height: legs + top = ${fmtIn(H)}`, ok: near(legH + topT, H) },
    { what: 'Top glue-up is at least as wide as each top piece', ok: nTop * bw >= pieceW - 1e-6 },
    { what: `Top pieces, gaps and ends add up to ${across ? fmtIn(W) : fmtIn(D)}`, ok: near(n * (across ? pieceL : pieceW) + (n - 1) * g + (across ? 2 * ends : 0), across ? W : D) }
  ]

  // ---- structural checks
  if (topT < 1.4 && longShoulder > 48 && !spec.lowerShelf) checks.push({ id: 'top-sag', level: 'warn', title: 'Thin top over a long span', detail: `A ${fmtIn(topT)} top spans ${fmtIn(longShoulder)} between legs. Add a center support or use thicker boards.` })
  if (D > 8 && nTop > 1) checks.push({ id: 'movement', level: 'ok', title: 'Let the top move', detail: `A ${fmtIn(D)} solid top grows and shrinks across the grain with the seasons. Attach it with figure-8 fasteners or tabletop clips, never glue.` })
  if (!endFrames && legH / s > 22) checks.push({ id: 'slender-legs', level: 'warn', title: 'Slender legs', detail: `Legs are ${fmtIn(s)} thick and ${fmtIn(legH)} tall. Add stretchers or use thicker legs if it feels wobbly.` })
  if (Math.max(spec.top.overhangEnd, spec.top.overhangSide) > 12) checks.push({ id: 'overhang', level: 'warn', title: 'Big overhang', detail: 'An overhang over 12" can tip the table when someone leans on it. Add cleats under the top or move the legs out.' })
  if (spec.use === 'dining' && (H < 28 || H > 31)) checks.push({ id: 'height', level: 'warn', title: 'Unusual dining height', detail: `Most dining tables are 29" to 30" tall; this one is ${fmtIn(H)}.` })

  // ---- upgrades (never part of the base design)
  if (spec.stretchers === 'none' && W > 60 && !endFrames) upgrades.push({ id: 'stretchers', title: 'Add stretchers', why: 'Stiffens a long table and stops racking.', adds: '2 end stretchers and a center stretcher' })
  if (longShoulder > 60) upgrades.push({ id: 'center-cleat', title: 'Add top cleats', why: 'Keeps a long top flat.', adds: '2 to 3 cleats between the long aprons' })
  if (!ends) upgrades.push({ id: 'breadboard', title: 'Breadboard ends', why: 'Keeps the ends of a solid top flat and gives a finished look.', adds: '2 end caps' })

  return { parts, asserts, checks, upgrades, dims, details, notes, steps }
}

function jointFeatures(j: Joinery, tenon: number, t: number, w: number): Feature[] {
  switch (j) {
    case 'mortise': return [{ kind: 'tenon', length: tenon, thick: r16(Math.max(0.25, Math.round((t / 3) * 8) / 8)), width: r16(w - 1) }]
    case 'pocket': return [{ kind: 'pocket', perEnd: w >= 4.5 ? 3 : 2 }]
    case 'dowels': return [{ kind: 'dowels', perEnd: 2, dia: 0.375, depth: 1 }]
    default: return []
  }
}

function joinNote(j: Joinery, tenon: number) {
  switch (j) {
    case 'pocket': return 'Two pocket screws each end, plus glue.'
    case 'screws': return 'Glue and screw through the leg with 2-1/2" screws, two each end.'
    case 'dowels': return 'Two 3/8" dowels each end, plus glue.'
    case 'mortise': return `${fmtIn(tenon)} tenon each end (length includes tenons).`
  }
}
