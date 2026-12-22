/**
 * Drawings projected from the plan's 3D parts model. Nothing here is drawn by hand:
 * every line comes from a part's boxes, so the drawings can't disagree with the cut list.
 *
 * Coordinates: model x = width (left to right), y = depth (front to back), z = height (up).
 * Drawing coordinates are inches with y pointing down, as in SVG.
 */
import type { Box, Feature, LegShape, Plan } from '../../types/plan'

export type OrthoView = 'front' | 'side' | 'top'

export interface Rect2 {
  x: number, y: number, w: number, h: number, letter: string, name: string
  /** The real outline when the part isn't a plain box (turned or tapered legs), in the same coordinates */
  poly?: Array<[number, number]>
  /** The part is the top, drawn see-through on the plan view */
  isTop?: boolean
  seams?: number[]
}
export interface Bounds { minX: number, minY: number, maxX: number, maxY: number }

interface Placed { b: Box, letter: string, name: string, shape?: Feature, bracket?: Extract<Feature, { kind: 'bracket' }> }

export function placedBoxes(plan: Plan): Placed[] {
  return plan.parts.filter(p => p.base).flatMap(p => {
    const shape = p.features?.find(f => f.kind === 'turned' || f.kind === 'tapered')
    const bracket = p.features?.find(f => f.kind === 'bracket') as Extract<Feature, { kind: 'bracket' }> | undefined
    return p.boxes.map(b => ({ b, letter: p.letter, name: p.name, shape, bracket }))
  })
}

// ---------------------------------------------------------------- top corners and edges

interface TopShape { letters: Set<string>, minX: number, maxX: number, minY: number, maxY: number, corner: number, round: number }

/** The top's outer extent and its corner radius / roundover, if it has either */
export function topShape(plan: Plan): TopShape | undefined {
  const tops = plan.parts.filter(p => p.base && /^Top( pieces| planks)?$|^Breadboard ends$/.test(p.name))
  const feats = tops.flatMap(p => p.features ?? [])
  const corner = (feats.find(f => f.kind === 'corners') as Extract<Feature, { kind: 'corners' }> | undefined)?.radius ?? 0
  const round = (feats.find(f => f.kind === 'roundover') as Extract<Feature, { kind: 'roundover' }> | undefined)?.radius ?? 0
  if (!tops.length || (!corner && !round)) return undefined
  const bs = tops.flatMap(p => p.boxes)
  return {
    letters: new Set(tops.map(p => p.letter)), corner, round,
    minX: Math.min(...bs.map(b => b.x)), maxX: Math.max(...bs.map(b => b.x + b.dx)),
    minY: Math.min(...bs.map(b => b.y)), maxY: Math.max(...bs.map(b => b.y + b.dy))
  }
}

/** A box's outline seen from above (model x, y), with the corners that are the top's outer corners rounded */
export function plateOutline(b: Box, t: TopShape, steps = 8): Array<[number, number]> {
  const X = b.x + b.dx, Y = b.y + b.dy, r = t.corner
  const near = (a: number, c: number) => Math.abs(a - c) < 0.01
  // Corners counter-clockwise from front-left: [x, y, angle where the arc starts]
  const cs: Array<[number, number, number, boolean]> = [
    [b.x, b.y, Math.PI, near(b.x, t.minX) && near(b.y, t.minY)],
    [X, b.y, 1.5 * Math.PI, near(X, t.maxX) && near(b.y, t.minY)],
    [X, Y, 0, near(X, t.maxX) && near(Y, t.maxY)],
    [b.x, Y, 0.5 * Math.PI, near(b.x, t.minX) && near(Y, t.maxY)]
  ]
  const out: Array<[number, number]> = []
  for (const [cx, cy, a0, rounded] of cs) {
    if (!rounded || r <= 0) { out.push([cx, cy]); continue }
    const ox = cx + (cx === b.x ? r : -r), oy = cy + (cy === b.y ? r : -r)
    for (let i = 0; i <= steps; i++) {
      const a = a0 + (i / steps) * (Math.PI / 2)
      out.push([ox + r * Math.cos(a), oy + r * Math.sin(a)])
    }
  }
  return out
}

/** Edge profile seen from the front or side: the slab's end, rounded over top and bottom where it is an outer edge */
function roundedSlab(u0: number, du: number, zb: number, zt: number, r: number, left: boolean, right: boolean, steps = 6): Array<[number, number]> {
  const pts: Array<[number, number]> = []
  const corner = (cu: number, cz: number, a0: number, a1: number, on: boolean, su: number, sz: number) => {
    if (!on) { pts.push([su, -sz]); return }
    for (let i = 0; i <= steps; i++) { const a = a0 + (i / steps) * (a1 - a0); pts.push([cu + r * Math.cos(a), -(cz + r * Math.sin(a))]) }
  }
  corner(u0 + r, zb + r, 1.5 * Math.PI, Math.PI, left, u0, zb)
  corner(u0 + r, zt - r, Math.PI, 0.5 * Math.PI, left, u0, zt)
  corner(u0 + du - r, zt - r, 0.5 * Math.PI, 0, right, u0 + du, zt)
  corner(u0 + du - r, zb + r, 0, -0.5 * Math.PI, right, u0 + du, zb)
  return pts
}

/**
 * A curved bracket seen from the front: full height against the leg, the top along the apron's underside,
 * and a cove curving from the foot of the bracket up to the apron. legOnLeft: the leg is at the left end.
 */
export function bracketProfile(u0: number, du: number, z0: number, dz: number, legOnLeft: boolean, _f: { length: number, height: number }): Array<[number, number]> {
  const n = 12, pts: Array<[number, number]> = []
  // Leg side at local 0, far end at du: points from the bracket's foot at the leg, curving up to the apron
  for (let i = 0; i <= n; i++) {
    const t = (i / n) * Math.PI / 2
    const lx = du - du * Math.cos(t), lz = z0 + dz * Math.sin(t)
    pts.push([legOnLeft ? u0 + lx : u0 + du - lx, lz])
  }
  const top = z0 + dz
  return legOnLeft ? [...pts, [u0, top]] : [...pts, [u0 + du, top]]
}

// ---------------------------------------------------------------- leg shapes

/** Half-width of a turned leg at height z (0 at the floor), as a fraction of the square size */
export function turnedHalf(shape: LegShape, z: number, L: number): number {
  const zf = shape.footBlock * L, zt = (1 - shape.topBlock) * L
  if (z <= zf || z >= zt) return 0.5
  const a = (z - zf) / (zt - zf)
  const pr = shape.profile!
  for (let i = 1; i < pr.length; i++) {
    if (a <= pr[i]!.at) {
      const p0 = pr[i - 1]!, p1 = pr[i]!
      const f = p1.at > p0.at ? (a - p0.at) / (p1.at - p0.at) : 0
      const e = (1 - Math.cos(Math.PI * f)) / 2 // ease between stations so the profile curves like a turning
      return (p0.size + (p1.size - p0.size) * e) / 2
    }
  }
  return pr[pr.length - 1]!.size / 2
}

/**
 * Silhouette of a shaped leg seen from the front or side: horizontal position u (from the leg's
 * left edge in that view) against height z. `insideRight` says which edge tapers.
 */
/** Width of a tapered leg at height fraction a (0 floor, 1 top), as a fraction of its top size */
export function taperWidth(shape: Extract<Feature, { kind: 'tapered' }>, a: number): number {
  const w = shape.widths
  if (w?.length) {
    for (let i = 1; i < w.length; i++) if (a <= w[i]!.at) { const p = w[i - 1]!, q = w[i]!; return p.size + (q.size - p.size) * (q.at > p.at ? (a - p.at) / (q.at - p.at) : 0) }
    return w[w.length - 1]!.size
  }
  return a >= shape.start ? 1 : shape.foot + (1 - shape.foot) * (a / shape.start)
}

/** An oval leg is this much narrower seen from the side than from the front */
export const OVAL = 0.72

export function legSilhouette(shape: Feature, s: number, L: number, insideRight: boolean, view: 'front' | 'side' = 'front'): Array<[number, number]> {
  if (shape.kind === 'tapered' && (shape.widths?.length || shape.section)) {
    // Measured or shaped legs: symmetric about a center line that leans out toward the foot in the views it leans in
    const leans = !!shape.splay && (shape.splayDir ?? 'both') !== (view === 'front' ? 'depth' : 'length')
    const off = leans ? L * Math.tan(shape.splay! * Math.PI / 180) * (insideRight ? -1 : 1) : 0
    const k = shape.section === 'oval' && view === 'side' ? OVAL : 1
    const n = 24, right: Array<[number, number]> = [], left: Array<[number, number]> = []
    for (let i = 0; i <= n; i++) {
      const a = i / n, half = (s * k * taperWidth(shape, a)) / 2, c = s / 2 + off * (1 - a)
      right.push([c + half, a * L]); left.push([c - half, a * L])
    }
    return [...right, ...left.reverse()]
  }
  const leansHere = shape.kind === 'tapered' && !!shape.splay && (shape.splayDir ?? 'both') !== (view === 'front' ? 'depth' : 'length')
  if (shape.kind === 'tapered' && shape.splay && !leansHere) {
    // Leans the other way: from this side it is straight, tapered evenly
    const fw = s * shape.foot
    return [[(s - fw) / 2, 0], [(s + fw) / 2, 0], [s, L], [0, L]]
  }
  if (shape.kind === 'tapered' && shape.splay) {
    // Leans out toward its corner; tapered evenly on both visible faces
    const off = L * Math.tan(shape.splay * Math.PI / 180), fw = s * shape.foot
    const c = s / 2 + (insideRight ? -off : off)
    return [[c - fw / 2, 0], [c + fw / 2, 0], [s, L], [0, L]]
  }
  if (shape.kind === 'tapered') {
    const zs = shape.start * L, foot = s * shape.foot
    return insideRight
      ? [[0, 0], [foot, 0], [s, zs], [s, L], [0, L]]
      : [[s - foot, 0], [s, 0], [s, L], [0, L], [0, zs]]
  }
  if (shape.kind !== 'turned') return [[0, 0], [s, 0], [s, L], [0, L]]
  const sh = shape.shape
  const zf = sh.footBlock * L, zt = (1 - sh.topBlock) * L
  const zsSteps: number[] = [zf]
  for (const p of sh.profile!) zsSteps.push(zf + p.at * (zt - zf))
  for (let i = 1; i < 48; i++) zsSteps.push(zf + (i / 48) * (zt - zf))
  zsSteps.push(zt)
  const zs = [...new Set(zsSteps.map(z => Math.round(z * 1000) / 1000))].sort((a, b) => a - b)
  const right: Array<[number, number]> = zs.map(z => [s / 2 + turnedHalf(sh, Math.min(Math.max(z, zf + 1e-6), zt - 1e-6), L) * s, z])
  const left: Array<[number, number]> = right.slice().reverse().map(([u, z]) => [s - u, z])
  return [[0, 0], [s, 0], [s, zf], ...right, [s, zt], [s, L], [0, L], [0, zt], ...left, [0, zf]]
}

/**
 * One orthographic view, third-angle: the side view is the right side (front edge on the left),
 * the top view has the front edge at the bottom. Rects come far-to-near, so drawing them in order
 * with an opaque fill hides what is behind (boxes never overlap, so this order is exact).
 */
export function orthoRects(plan: Plan, view: OrthoView): Rect2[] {
  const all = placedBoxes(plan)
  const key = (p: Placed) => view === 'front' ? -p.b.y : view === 'side' ? p.b.x + p.b.dx : p.b.z + p.b.dz
  const W = plan.spec.size.width, D = plan.spec.size.depth
  const top = plan.parts.find(p => /^Top( pieces| planks)?$/.test(p.name))
  const bevel = top?.features?.find(f => f.kind === 'bevel') as Extract<Feature, { kind: 'bevel' }> | undefined
  const topLetters = new Set(plan.parts.filter(p => /^Top( pieces| planks)?$|^Breadboard ends$/.test(p.name)).map(p => p.letter))
  const tShape = topShape(plan)
  const seamF = top?.features?.find(f => f.kind === 'seams') as Extract<Feature, { kind: 'seams' }> | undefined
  return all.slice().sort((a, c) => key(a) - key(c)).map(({ b, letter, name, shape, bracket }) => {
    const isTop = topLetters.has(letter)
    if (view === 'top') {
      const rr: Rect2 = { x: b.x, y: -(b.y + b.dy), w: b.dx, h: b.dy, letter, name, isTop,
        seams: letter === top?.letter && seamF ? Array.from({ length: seamF.boards - 1 }, (_, i) => -(b.y + (i + 1) * seamF.boardW)) : undefined }
      if (tShape?.corner && tShape.letters.has(letter)) rr.poly = plateOutline(b, tShape).map(([x, y]) => [x, -y])
      if (shape?.kind === 'tapered' && (shape.section === 'round' || shape.section === 'oval')) {
        const cx = b.x + b.dx / 2, cy = b.y + b.dy / 2, rx = b.dx / 2, ry = (b.dy / 2) * (shape.section === 'oval' ? OVAL : 1)
        rr.poly = Array.from({ length: 24 }, (_, i) => { const t = (i / 24) * 2 * Math.PI; return [cx + rx * Math.cos(t), -(cy + ry * Math.sin(t))] as [number, number] })
      }
      return rr
    }
    const u0 = view === 'front' ? b.x : b.y, du = view === 'front' ? b.dx : b.dy
    const r: Rect2 = { x: u0, y: -(b.z + b.dz), w: du, h: b.dz, letter, name, isTop }
    if (isTop && bevel) {
      // Underside bevel, only on ends that are outside edges of the table (not at a split gap)
      const span = view === 'front' ? W : D
      const lb = u0 < 0.01 ? bevel.width : 0, rb = u0 + du > span - 0.01 ? bevel.width : 0
      const zt = b.z + b.dz, zb = b.z, ze = zt - bevel.edge
      r.poly = [[u0, -zt], [u0 + du, -zt], [u0 + du, -(rb ? ze : zb)], [u0 + du - rb, -zb], [u0 + lb, -zb], [u0, -(lb ? ze : zb)]]
    }
    if (isTop && tShape?.round && tShape.letters.has(letter)) {
      const lo = view === 'front' ? tShape.minX : tShape.minY, hi = view === 'front' ? tShape.maxX : tShape.maxY
      const left = Math.abs(u0 - lo) < 0.01, right = Math.abs(u0 + du - hi) < 0.01
      if (left || right) r.poly = roundedSlab(u0, du, b.z, b.z + b.dz, Math.min(tShape.round, b.dz / 2), left, right)
    }
    if (bracket && view === 'front') r.poly = bracketProfile(u0, du, b.z, b.dz, b.x + b.dx / 2 < W / 2, bracket).map(([u, z]) => [u, -z])
    if (shape) {
      const insideRight = view === 'front' ? b.x + b.dx / 2 < W / 2 : b.y + b.dy / 2 < D / 2
      r.poly = legSilhouette(shape, du, b.dz, insideRight, view).map(([u, z]) => [u0 + u, -(b.z + z)])
    }
    return r
  })
}

export function boundsOf(rects: Array<{ x: number, y: number, w: number, h: number, poly?: Array<[number, number]> }>): Bounds {
  const b = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity }
  for (const r of rects) {
    b.minX = Math.min(b.minX, r.x); b.minY = Math.min(b.minY, r.y)
    b.maxX = Math.max(b.maxX, r.x + r.w); b.maxY = Math.max(b.maxY, r.y + r.h)
    for (const [u, v] of r.poly ?? []) { b.minX = Math.min(b.minX, u); b.maxX = Math.max(b.maxX, u); b.minY = Math.min(b.minY, v); b.maxY = Math.max(b.maxY, v) }
  }
  return b
}

/** Where to letter each part in a view: the biggest piece of it whose middle nothing nearer covers */
export function labelSpots(rects: Rect2[], minSize: number): Array<{ letter: string, x: number, y: number }> {
  const best = new Map<string, { x: number, y: number, area: number }>()
  rects.forEach((r, i) => {
    if (Math.min(r.w, r.h) < minSize) return
    const cx = r.x + r.w / 2, cy = r.y + r.h / 2
    const covered = rects.slice(i + 1).some(o => cx > o.x && cx < o.x + o.w && cy > o.y && cy < o.y + o.h)
    if (covered) return
    const area = r.w * r.h
    if ((best.get(r.letter)?.area ?? 0) < area) best.set(r.letter, { x: cx, y: cy, area })
  })
  return [...best.entries()].map(([letter, s]) => ({ letter, x: s.x, y: s.y }))
}

// ---------------------------------------------------------------- isometric

const C30 = Math.cos(Math.PI / 6)
/** Isometric seen from the front-right, above: the front, right and top faces show */
export const iso = (x: number, y: number, z: number): [number, number] => [(x + y) * C30, (x - y) * 0.5 - z]

export interface IsoFace { pts: Array<[number, number]>, side: 'top' | 'front' | 'right' | 'round' }
export interface IsoBox { letter: string, name: string, faces: IsoFace[], hull: Array<[number, number]>, b: Box }

function facesOf(b: Box, shape?: Feature, center?: { x: number, y: number }): IsoFace[] {
  if (shape?.kind === 'turned') {
    // Square blocks as boxes, the round part as its silhouette (a turned leg looks the same from any side)
    const sh = shape.shape, L = b.dz
    const zf = sh.footBlock * L, zt = (1 - sh.topBlock) * L
    const cx = b.x + b.dx / 2, cy = b.y + b.dy / 2
    const k = Math.SQRT2 * C30
    const sil = legSilhouette(shape, b.dx, L, true).filter(([, zz]) => zz > zf - 1e-6 && zz < zt + 1e-6)
    const pts: Array<[number, number]> = sil.map(([u, zz]) => { const [px, py] = iso(cx, cy, b.z + zz); return [px + (u - b.dx / 2) * k, py] })
    return [
      ...(zf > 0 ? facesOf({ ...b, dz: zf }) : []),
      { side: 'round', pts },
      ...facesOf({ ...b, z: b.z + zt, dz: L - zt })
    ]
  }
  if (shape?.kind === 'tapered' && (shape.section || shape.widths?.length) && center) {
    // Sample the leg along its axis and take the outline around all the cross-sections
    const L = b.dz, off = shape.splay ? L * Math.tan(shape.splay * Math.PI / 180) : 0
    const d = shape.splayDir ?? 'both'
    const ox = !off || d === 'depth' ? 0 : (b.x + b.dx / 2 < center.x ? -1 : 1) * off
    const oy = !off || d === 'length' ? 0 : (b.y + b.dy / 2 < center.y ? -1 : 1) * off
    const sec = shape.section ?? 'square', pts: Array<[number, number]> = []
    for (let i = 0; i <= 16; i++) {
      const a = i / 16, w = taperWidth(shape, a)
      const cx = b.x + b.dx / 2 + ox * (1 - a), cy = b.y + b.dy / 2 + oy * (1 - a), z = b.z + a * L
      const rx = (b.dx * w) / 2, ry = (b.dy * w) / 2 * (sec === 'oval' ? OVAL : 1)
      if (sec === 'square') for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) pts.push(iso(cx + sx! * rx, cy + sy! * ry, z))
      else for (let j = 0; j < (sec === 'octagon' ? 8 : 20); j++) { const t = (j / (sec === 'octagon' ? 8 : 20)) * 2 * Math.PI + (sec === 'octagon' ? Math.PI / 8 : 0); pts.push(iso(cx + rx * Math.cos(t), cy + ry * Math.sin(t), z)) }
    }
    return [{ side: 'round', pts: convexHull(pts) }]
  }
  if (shape?.kind === 'tapered' && shape.splay && center) {
    const L = b.dz, off = L * Math.tan(shape.splay * Math.PI / 180), fw = b.dx * shape.foot
    const d = shape.splayDir ?? 'both'
    const ox = d === 'depth' ? 0 : (b.x + b.dx / 2 < center.x ? -1 : 1) * off
    const oy = d === 'length' ? 0 : (b.y + b.dy / 2 < center.y ? -1 : 1) * off
    const cx = b.x + b.dx / 2 + ox, cy = b.y + b.dy / 2 + oy
    const bx0 = cx - fw / 2, bx1 = cx + fw / 2, by0 = cy - fw / 2, by1 = cy + fw / 2
    const X = b.x + b.dx, Y = b.y + b.dy, z0 = b.z, z1 = b.z + L
    return [
      { side: 'front', pts: [iso(bx0, by0, z0), iso(bx1, by0, z0), iso(X, b.y, z1), iso(b.x, b.y, z1)] },
      { side: 'right', pts: [iso(bx1, by0, z0), iso(bx1, by1, z0), iso(X, Y, z1), iso(X, b.y, z1)] }
    ]
  }
  if (shape?.kind === 'tapered' && center) {
    const L = b.dz, zs = shape.start * L, f = shape.foot
    const inX = b.x + b.dx / 2 < center.x, inY = b.y + b.dy / 2 < center.y
    const bx0 = inX ? b.x : b.x + b.dx * (1 - f), bx1 = inX ? b.x + b.dx * f : b.x + b.dx
    const by0 = inY ? b.y : b.y + b.dy * (1 - f), by1 = inY ? b.y + b.dy * f : b.y + b.dy
    const X = b.x + b.dx, z0 = b.z, z1 = b.z + zs
    return [
      { side: 'front', pts: [iso(bx0, by0, z0), iso(bx1, by0, z0), iso(X, b.y, z1), iso(b.x, b.y, z1)] },
      { side: 'right', pts: [iso(bx1, by0, z0), iso(bx1, by1, z0), iso(X, b.y + b.dy, z1), iso(X, b.y, z1)] },
      ...facesOf({ ...b, z: z1, dz: L - zs })
    ]
  }
  const { x, y, z, dx, dy, dz } = b
  const X = x + dx, Y = y + dy, Z = z + dz
  return [
    { side: 'front', pts: [iso(x, y, z), iso(X, y, z), iso(X, y, Z), iso(x, y, Z)] },
    { side: 'right', pts: [iso(X, y, z), iso(X, Y, z), iso(X, Y, Z), iso(X, y, Z)] },
    { side: 'top', pts: [iso(x, y, Z), iso(X, y, Z), iso(X, Y, Z), iso(x, Y, Z)] }
  ]
}

/** A top piece with rounded corners: its sides as one outline (the hull of its top and bottom), then its top face */
function slabFaces(b: Box, t: TopShape): IsoFace[] {
  const o = plateOutline(b, t)
  const up = o.map(([x, y]) => iso(x, y, b.z + b.dz)), down = o.map(([x, y]) => iso(x, y, b.z))
  return [{ side: 'front', pts: convexHull([...up, ...down]) }, { side: 'top', pts: up }]
}

function bracketFaces(b: Box, center: { x: number, y: number }): IsoFace[] {
  const prof = bracketProfile(b.x, b.dx, b.z, b.dz, b.x + b.dx / 2 < center.x, { length: b.dx, height: b.dz })
  const Y = b.y + b.dy, Z = b.z + b.dz
  return [
    { side: 'front', pts: prof.map(([x, z]) => iso(x, b.y, z)) },
    { side: 'top', pts: [iso(b.x, b.y, Z), iso(b.x + b.dx, b.y, Z), iso(b.x + b.dx, Y, Z), iso(b.x, Y, Z)] }
  ]
}

function convexHull(pts: Array<[number, number]>): Array<[number, number]> {
  const p = pts.slice().sort((a, c) => a[0] - c[0] || a[1] - c[1])
  const cross = (o: [number, number], a: [number, number], c: [number, number]) => (a[0] - o[0]) * (c[1] - o[1]) - (a[1] - o[1]) * (c[0] - o[0])
  const lower: Array<[number, number]> = [], upper: Array<[number, number]> = []
  for (const q of p) { while (lower.length >= 2 && cross(lower[lower.length - 2]!, lower[lower.length - 1]!, q) <= 0) lower.pop(); lower.push(q) }
  for (const q of p.reverse()) { while (upper.length >= 2 && cross(upper[upper.length - 2]!, upper[upper.length - 1]!, q) <= 0) upper.pop(); upper.push(q) }
  return lower.slice(0, -1).concat(upper.slice(0, -1))
}

/** The box's outline on screen: a hexagon around the three visible faces */
function hullOf(b: Box): Array<[number, number]> {
  const { x, y, z, dx, dy, dz } = b
  const X = x + dx, Y = y + dy, Z = z + dz
  return [iso(x, y, z), iso(X, y, z), iso(X, Y, z), iso(X, Y, Z), iso(x, Y, Z), iso(x, y, Z)]
}

const EPS = 1e-6
/** a is hidden by b where they overlap on screen: b sits on the camera's side along some axis */
function behind(a: Box, b: Box): boolean {
  return a.x + a.dx <= b.x + EPS || a.y >= b.y + b.dy - EPS || a.z + a.dz <= b.z + EPS
}

function hullsMeet(a: Array<[number, number]>, b: Array<[number, number]>): boolean {
  const box = (p: Array<[number, number]>) => [Math.min(...p.map(q => q[0])), Math.min(...p.map(q => q[1])), Math.max(...p.map(q => q[0])), Math.max(...p.map(q => q[1]))]
  const [a0, a1, a2, a3] = box(a), [b0, b1, b2, b3] = box(b)
  return a0! < b2! - EPS && b0! < a2! - EPS && a1! < b3! - EPS && b1! < a3! - EPS
}

/**
 * Every box as three faces, in drawing order (far first). Ordered like a depth buffer would:
 * for each pair that overlaps on screen, the one on the camera's side along a separating axis
 * goes later. A plain sort by distance gets long boards wrong; this does not.
 */
export function isoBoxes(plan: Plan, explode = false): IsoBox[] {
  const center = { x: plan.spec.size.width / 2, y: plan.spec.size.depth / 2 }
  const moved = explode ? explodeOffsets(plan) : undefined
  const tShape = topShape(plan)
  const items = placedBoxes(plan).map((p) => {
    const d = moved?.get(p.letter) ?? [0, 0, 0]
    const b = { ...p.b, x: p.b.x + d[0] * Math.sign(p.b.x + p.b.dx / 2 - center.x || 1), y: p.b.y + d[1] * Math.sign(p.b.y + p.b.dy / 2 - center.y || 1), z: p.b.z + d[2] }
    const c = { x: center.x + (b.x - p.b.x), y: center.y + (b.y - p.b.y) }
    const faces = p.bracket ? bracketFaces(b, center) : tShape?.corner && tShape.letters.has(p.letter) ? slabFaces(b, { ...tShape, minX: tShape.minX + (b.x - p.b.x), maxX: tShape.maxX + (b.x - p.b.x), minY: tShape.minY + (b.y - p.b.y), maxY: tShape.maxY + (b.y - p.b.y) }) : facesOf(b, p.shape, c)
    return { letter: p.letter, name: p.name, b, faces, hull: hullOf(b) }
  })
  const n = items.length
  const after: number[][] = Array.from({ length: n }, () => [])
  const indeg = new Array(n).fill(0)
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      if (!hullsMeet(items[i]!.hull, items[j]!.hull)) continue
      const ij = behind(items[i]!.b, items[j]!.b), ji = behind(items[j]!.b, items[i]!.b)
      if (ij && !ji) { after[i]!.push(j); indeg[j]++ } else if (ji && !ij) { after[j]!.push(i); indeg[i]++ }
    }
  }
  // Kahn's sort; ties broken by distance so the result is stable. A cycle (shouldn't happen
  // for boxes that don't overlap) falls back to distance.
  const depth = (b: Box) => (b.x + b.dx / 2) - (b.y + b.dy / 2) + (b.z + b.dz / 2)
  const ready = items.map((_, i) => i).filter(i => indeg[i] === 0)
  const out: number[] = []
  while (ready.length) {
    ready.sort((a, c) => depth(items[c]!.b) - depth(items[a]!.b))
    const i = ready.pop()!
    out.push(i)
    for (const j of after[i]!) if (--indeg[j] === 0) ready.push(j)
  }
  if (out.length < n) {
    const rest = items.map((_, i) => i).filter(i => !out.includes(i)).sort((a, c) => depth(items[a]!.b) - depth(items[c]!.b))
    out.push(...rest)
  }
  return out.map(i => items[i]!)
}

/**
 * Exploded view: lift the top, pull aprons, rails and stretchers out from the legs, drop shelf parts,
 * and pull drawer fronts and doors forward. Returns how far each part moves (x and y away from the
 * middle, z up).
 */
export function explodeOffsets(plan: Plan): Map<string, [number, number, number]> {
  const { width: W, depth: D, height: H } = plan.spec.size
  const out = new Map<string, [number, number, number]>()
  const pull = Math.min(W, D) * 0.28
  for (const p of plan.parts) {
    const n = p.name.toLowerCase()
    if (/^Top( pieces| planks)?$/.test(p.name)) out.set(p.letter, [0, 0, H * 0.45])
    else if (p.name === 'Breadboard ends') out.set(p.letter, [W * 0.12, 0, H * 0.45])
    else if (/long apron|shelf rail|long rail/.test(n)) out.set(p.letter, [0, pull, 0])
    else if (/end apron|end stretcher/.test(n)) out.set(p.letter, [pull, 0, 0])
    else if (/shelf board/.test(n)) out.set(p.letter, [0, 0, H * 0.18])
    else if (/center stretcher/.test(n)) out.set(p.letter, [0, 0, -H * 0.06])
    else if (/drawer front|door/.test(n)) out.set(p.letter, [0, D * 0.5, 0])
    else if (/^top$|carcass top/.test(n)) out.set(p.letter, [0, 0, H * 0.25])
  }
  return out
}

export function isoBounds(boxes: IsoBox[]): Bounds {
  const pts = boxes.flatMap(b => [...b.hull, ...b.faces.flatMap(f => f.pts)])
  return { minX: Math.min(...pts.map(p => p[0])), minY: Math.min(...pts.map(p => p[1])), maxX: Math.max(...pts.map(p => p[0])), maxY: Math.max(...pts.map(p => p[1])) }
}

export function inPolygon(px: number, py: number, pts: Array<[number, number]>): boolean {
  let inside = false
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i]!, [xj, yj] = pts[j]!
    if ((yi > py) !== (yj > py) && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) inside = !inside
  }
  return inside
}

/** Which box a ray through screen point (u, v) hits first, the way a depth buffer would decide */
export function rayHit(u: number, v: number, boxes: Box[]): number {
  // Points with the same (u, v) lie on P0 + t(1, -1, 1); larger t is nearer the camera
  const s = u / C30
  const p0 = [(s + 2 * v) / 2, (s - 2 * v) / 2, 0]
  const d = [1, -1, 1]
  let best = -1, bestT = -Infinity
  boxes.forEach((b, i) => {
    let t0 = -Infinity, t1 = Infinity
    const lo = [b.x, b.y, b.z], hi = [b.x + b.dx, b.y + b.dy, b.z + b.dz]
    for (let k = 0; k < 3; k++) {
      const a = (lo[k]! - p0[k]!) / d[k]!, c = (hi[k]! - p0[k]!) / d[k]!
      t0 = Math.max(t0, Math.min(a, c)); t1 = Math.min(t1, Math.max(a, c))
    }
    if (t0 < t1 - EPS && t1 > bestT) { bestT = t1; best = i }
  })
  return best
}

/**
 * Pixel check: sample the isometric on a grid and compare what the drawing order shows with what
 * a depth buffer shows. Returns the share of covered samples that disagree.
 */
export function isoMismatch(boxes: IsoBox[], samples = 240): number {
  const bd = isoBounds(boxes)
  const raw = boxes.map(b => b.b)
  let covered = 0, wrong = 0
  for (let i = 0; i < samples; i++) {
    for (let j = 0; j < samples; j++) {
      // Offset by an odd fraction so samples don't land exactly on edges
      const u = bd.minX + ((i + 0.37) / samples) * (bd.maxX - bd.minX)
      const v = bd.minY + ((j + 0.61) / samples) * (bd.maxY - bd.minY)
      let top = -1
      boxes.forEach((b, k) => { if (inPolygon(u, v, b.hull)) top = k })
      const truth = rayHit(u, v, raw)
      if (top < 0 && truth < 0) continue
      covered++
      if (top < 0 || truth < 0 || boxes[top]!.b !== raw[truth]) wrong++
    }
  }
  return covered ? wrong / covered : 0
}

// ---------------------------------------------------------------- scale

/** Drafting scales, as a ratio and how it reads on a sheet */
export const SCALES: Array<{ n: number, label: string }> = [
  { n: 1, label: 'Full size' }, { n: 2, label: '6" = 1\'-0"' }, { n: 4, label: '3" = 1\'-0"' },
  { n: 8, label: '1-1/2" = 1\'-0"' }, { n: 12, label: '1" = 1\'-0"' }, { n: 16, label: '3/4" = 1\'-0"' },
  { n: 24, label: '1/2" = 1\'-0"' }, { n: 32, label: '3/8" = 1\'-0"' }, { n: 48, label: '1/4" = 1\'-0"' },
  { n: 96, label: '1/8" = 1\'-0"' }
]

/** The largest standard scale at which `need(1/n)` inches of paper fit, given the room */
export function pickScale(fits: (paperPerInch: number) => boolean): { n: number, label: string } {
  return SCALES.find(s => fits(1 / s.n)) ?? SCALES[SCALES.length - 1]!
}

// ---------------------------------------------------------------- sheet layout

export interface Cell { x: number, y: number, w: number, h: number }
export interface OverallLayout {
  scale: { n: number, label: string }
  /** Paper units (1/100 in) per model inch */
  k: number
  top: { x: number, y: number }
  front: { x: number, y: number }
  side: { x: number, y: number }
  iso: Cell
  /** Space left under the views, for general notes */
  free?: Cell
}

export function viewSize(plan: Plan, view: OrthoView): { w: number, h: number } {
  const b = boundsOf(orthoRects(plan, view))
  return { w: b.maxX - b.minX, h: b.maxY - b.minY }
}

/**
 * Third-angle layout on the drawing area of a sheet (units: 1/100 in of paper):
 * top view above the front view, right side view beside it, isometric in the biggest space left.
 * Uses the largest standard scale where everything fits with room for dimensions.
 */
/** Room a view needs on each side for its dimension rows and caption, in paper units */
export function viewMargins(plan: Plan, view: OrthoView): { top: number, bottom: number, left: number, right: number } {
  const rows = (side: string) => {
    const r = plan.dims.filter(d => d.view === view && d.side === side)
    return r.length ? Math.max(...r.map(d => d.row)) + 1 : 0
  }
  const m = (n: number) => (n ? 24 + n * 30 : 12)
  // Short vertical spans put their words beside the line; leave room for the longest
  const words = (side: string) => Math.max(0, ...plan.dims.filter(d => d.view === view && d.side === side && d.axis === 'v')
    .flatMap(d => (d.labels ?? []).map(l => (l ? l.length + 8 : 8)))) * 7.4
  return { top: m(rows('above')), bottom: m(rows('below')) + 30, left: m(rows('left')) + 6, right: m(rows('right')) + 6 + words('right') }
}

/**
 * Third-angle layout on the drawing area of a sheet (units: 1/100 in of paper):
 * top view above the front view, right side view beside it, isometric in the biggest space left.
 * Uses the largest standard scale where everything fits with room for every dimension row.
 */
export function overallLayout(plan: Plan, area = { w: 1050, h: 700 }): OverallLayout {
  const f = viewSize(plan, 'front'), s = viewSize(plan, 'side'), t = viewSize(plan, 'top')
  const mf = viewMargins(plan, 'front'), ms = viewMargins(plan, 'side'), mt = viewMargins(plan, 'top')
  const left = Math.max(mf.left, mt.left)
  const ib = isoBounds(isoBoxes(plan))
  const isoK = (c: Cell) => Math.min((c.w - 16) / (ib.maxX - ib.minX), (c.h - 40) / (ib.maxY - ib.minY))
  const fit = (k: number): Omit<OverallLayout, 'scale'> | null => {
    const fw = f.w * k, fh = f.h * k, sw = s.w * k, th = t.h * k
    const sideX = left + fw + Math.max(mf.right, mt.right) + ms.left
    const width = sideX + sw + ms.right
    const frontY = mt.top + th + mt.bottom + mf.top
    const height = frontY + fh + Math.max(mf.bottom, ms.bottom)
    if (width > area.w || height > area.h) return null
    const above: Cell = { x: left + fw + Math.max(mt.right, 30), y: 8, w: area.w - (left + fw + Math.max(mt.right, 30)) - 8, h: frontY - Math.max(mf.top, ms.top) - 16 }
    const right: Cell = { x: width + 8, y: 8, w: area.w - width - 16, h: area.h - 16 }
    const below: Cell = { x: 8, y: height + 8, w: area.w - 16, h: area.h - height - 16 }
    const iso = [above, right, below].filter(c => c.w > 120 && c.h > 120).sort((a, b) => isoK(b) - isoK(a))[0]
    if (!iso || Math.min(iso.w, iso.h) < 140) return null
    const free = iso === below || area.h - height < 90 ? undefined : below
    return { k, top: { x: left, y: mt.top }, front: { x: left, y: frontY }, side: { x: sideX, y: frontY + (fh - s.h * k) }, iso, free }
  }
  for (const sc of SCALES) {
    const r = fit(100 / sc.n)
    if (r) return { ...r, scale: sc }
  }
  const sc = SCALES[SCALES.length - 1]!
  const k = 100 / sc.n
  return { k, scale: sc, top: { x: left, y: mt.top }, front: { x: left, y: 300 }, side: { x: left + f.w * k + 120, y: 300 }, iso: { x: area.w - 260, y: 8, w: 250, h: 250 } }
}
