/**
 * Drawings projected from the plan's 3D parts model. Nothing here is drawn by hand:
 * every line comes from a part's boxes, so the drawings can't disagree with the cut list.
 *
 * Coordinates: model x = width (left to right), y = depth (front to back), z = height (up).
 * Drawing coordinates are inches with y pointing down, as in SVG.
 */
import type { Box, Plan } from '../../types/plan'

export type OrthoView = 'front' | 'side' | 'top'

export interface Rect2 { x: number, y: number, w: number, h: number, letter: string, name: string }
export interface Bounds { minX: number, minY: number, maxX: number, maxY: number }

interface Placed { b: Box, letter: string, name: string }

export function placedBoxes(plan: Plan): Placed[] {
  return plan.parts.filter(p => p.base).flatMap(p => p.boxes.map(b => ({ b, letter: p.letter, name: p.name })))
}

/**
 * One orthographic view, third-angle: the side view is the right side (front edge on the left),
 * the top view has the front edge at the bottom. Rects come far-to-near, so drawing them in order
 * with an opaque fill hides what is behind (boxes never overlap, so this order is exact).
 */
export function orthoRects(plan: Plan, view: OrthoView): Rect2[] {
  const all = placedBoxes(plan)
  const key = (p: Placed) => view === 'front' ? -p.b.y : view === 'side' ? p.b.x + p.b.dx : p.b.z + p.b.dz
  return all.slice().sort((a, c) => key(a) - key(c)).map(({ b, letter, name }) => {
    if (view === 'front') return { x: b.x, y: -(b.z + b.dz), w: b.dx, h: b.dz, letter, name }
    if (view === 'side') return { x: b.y, y: -(b.z + b.dz), w: b.dy, h: b.dz, letter, name }
    return { x: b.x, y: -(b.y + b.dy), w: b.dx, h: b.dy, letter, name }
  })
}

export function boundsOf(rects: Array<{ x: number, y: number, w: number, h: number }>): Bounds {
  const b = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity }
  for (const r of rects) {
    b.minX = Math.min(b.minX, r.x); b.minY = Math.min(b.minY, r.y)
    b.maxX = Math.max(b.maxX, r.x + r.w); b.maxY = Math.max(b.maxY, r.y + r.h)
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

export interface IsoFace { pts: Array<[number, number]>, side: 'top' | 'front' | 'right' }
export interface IsoBox { letter: string, name: string, faces: IsoFace[], hull: Array<[number, number]>, b: Box }

function facesOf(b: Box): IsoFace[] {
  const { x, y, z, dx, dy, dz } = b
  const X = x + dx, Y = y + dy, Z = z + dz
  return [
    { side: 'front', pts: [iso(x, y, z), iso(X, y, z), iso(X, y, Z), iso(x, y, Z)] },
    { side: 'right', pts: [iso(X, y, z), iso(X, Y, z), iso(X, Y, Z), iso(X, y, Z)] },
    { side: 'top', pts: [iso(x, y, Z), iso(X, y, Z), iso(X, Y, Z), iso(x, Y, Z)] }
  ]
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
export function isoBoxes(plan: Plan): IsoBox[] {
  const items = placedBoxes(plan).map(p => ({ letter: p.letter, name: p.name, b: p.b, faces: facesOf(p.b), hull: hullOf(p.b) }))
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

export function isoBounds(boxes: IsoBox[]): Bounds {
  const pts = boxes.flatMap(b => b.hull)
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
export function overallLayout(plan: Plan, area = { w: 1050, h: 700 }, gap = 72): OverallLayout {
  const f = viewSize(plan, 'front'), s = viewSize(plan, 'side'), t = viewSize(plan, 'top')
  const fit = (k: number): Omit<OverallLayout, 'scale'> | null => {
    const fw = f.w * k, fh = f.h * k, sw = s.w * k, th = t.h * k
    const width = gap + fw + gap + sw + gap
    const height = gap + th + gap + fh + gap + 14
    if (width > area.w || height > area.h) return null
    const frontY = gap + th + gap
    const above: Cell = { x: gap + fw + gap, y: 8, w: area.w - (gap + fw + gap) - 8, h: frontY - 56 }
    const right: Cell = { x: width, y: 8, w: area.w - width - 8, h: area.h - 16 }
    const iso = [above, right].sort((a, b) => Math.min(b.w, b.h) - Math.min(a.w, a.h))[0]!
    if (Math.min(iso.w, iso.h) < 170) return null
    return { k, top: { x: gap, y: gap }, front: { x: gap, y: frontY }, side: { x: gap + fw + gap, y: frontY }, iso }
  }
  for (const sc of SCALES) {
    const r = fit(100 / sc.n)
    if (r) return { ...r, scale: sc }
  }
  const sc = SCALES[SCALES.length - 1]!
  const k = 100 / sc.n
  return { k, scale: sc, top: { x: gap, y: gap }, front: { x: gap, y: gap * 2 + t.h * k }, side: { x: gap * 2 + f.w * k, y: gap * 2 + t.h * k }, iso: { x: area.w - 260, y: 8, w: 250, h: 250 } }
}
