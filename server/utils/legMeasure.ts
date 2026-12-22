/**
 * Measures a leg from a store photo with code instead of by eye.
 *
 * Claude marks where the table and one clearly visible leg are (rough boxes). Code then cuts the leg
 * out from the background, row by row from the floor up, and fits its width and center line. The
 * table's known height sets the scale. What comes back is a measurement: the leg's width at the top
 * and at the foot, how its width changes on the way down, and how far its center line leans.
 */
import type Anthropic from '@anthropic-ai/sdk'
import { askTool } from './askTool'
import type { LoadedImage } from './safeFetch'
import type { DesignResult, LegShape } from '../../shared/types/plan'

export interface Frac { top: number, bottom: number, left: number, right: number }
export interface LegMark {
  photo: number
  /** front: the long side straight on; side: the end straight on */
  view: 'front' | 'side'
  /** top: the top surface's front edge; bottom: the floor where the feet stand */
  table: Frac
  /** One leg, from just under the top (or apron) to the floor */
  leg: Frac
}

export interface LegMeasure {
  photo: number
  view: 'front' | 'side'
  /** Inches: width just under the top and at the floor */
  topIn: number
  footIn: number
  /** Degrees from plumb of the leg's center line, as seen in this view */
  leanDeg: number
  /** Width from the floor (at 0) to the top (at 1) as fractions of the top width */
  widths: Array<{ at: number, size: number }>
  /** 0..1: how much to trust it */
  confidence: number
}

interface Row { h: number, l: number, r: number }

const median = (a: number[]) => { const s = a.slice().sort((x, y) => x - y); return s.length ? s[Math.floor(s.length / 2)]! : 0 }

/** Least squares y = a + b x, dropping outliers twice */
function robustLine(xs: number[], ys: number[]): { a: number, b: number, keep: boolean[] } {
  let keep = xs.map(() => true)
  let a = 0, b = 0
  for (let pass = 0; pass < 3; pass++) {
    const idx = xs.map((_, i) => i).filter(i => keep[i])
    const n = idx.length
    if (n < 2) break
    const mx = idx.reduce((s, i) => s + xs[i]!, 0) / n, my = idx.reduce((s, i) => s + ys[i]!, 0) / n
    const sxx = idx.reduce((s, i) => s + (xs[i]! - mx) ** 2, 0), sxy = idx.reduce((s, i) => s + (xs[i]! - mx) * (ys[i]! - my), 0)
    b = sxx > 0 ? sxy / sxx : 0; a = my - b * mx
    const res = xs.map((x, i) => Math.abs(ys[i]! - (a + b * x)))
    const mad = median(idx.map(i => res[i]!)) || 1e-6
    keep = res.map(r => r <= 3 * mad + 0.5)
  }
  return { a, b, keep }
}

/** Otsu's threshold over values 0..255 */
function otsu(vals: Uint8Array | number[]): number {
  const hist = new Array(256).fill(0)
  for (const v of vals) hist[Math.min(255, Math.max(0, Math.round(v)))]++
  const total = vals.length
  let sum = 0
  for (let i = 0; i < 256; i++) sum += i * hist[i]
  let sumB = 0, wB = 0, best = 0, th = 40
  for (let t = 0; t < 256; t++) {
    wB += hist[t]; if (!wB) continue
    const wF = total - wB; if (!wF) break
    sumB += t * hist[t]
    const mB = sumB / wB, mF = (sum - sumB) / wF
    const between = wB * wF * (mB - mF) ** 2
    if (between > best) { best = between; th = t }
  }
  return Math.max(18, th)
}

/** The measuring itself, on raw RGB pixels. Exported for tests. */
export function measureLegPixels(px: Uint8Array | Buffer, W: number, H: number, mark: LegMark, tableHeightIn: number): Omit<LegMeasure, 'photo' | 'view'> | undefined {
  const lx0 = Math.max(0, Math.floor((mark.leg.left - (mark.leg.right - mark.leg.left) * 0.35) * W))
  const lx1 = Math.min(W - 1, Math.ceil((mark.leg.right + (mark.leg.right - mark.leg.left) * 0.35) * W))
  const ly0 = Math.max(0, Math.floor(mark.leg.top * H))
  const ly1 = Math.min(H - 1, Math.ceil((mark.leg.bottom + 0.04) * H))
  if (lx1 - lx0 < 6 || ly1 - ly0 < 20) return undefined
  const at = (x: number, y: number) => { const i = (y * W + x) * 3; return [px[i]!, px[i + 1]!, px[i + 2]!] as const }

  // Background: the median color of the crop's left and right borders and the floor band below the feet
  const ring: Array<readonly [number, number, number]> = []
  for (let y = ly0; y <= ly1; y += 2) { ring.push(at(lx0, y)); ring.push(at(lx1, y)) }
  const bg = [0, 1, 2].map(c => median(ring.map(p => p[c]!)))
  const dist = (x: number, y: number) => { const p = at(x, y); return Math.min(255, Math.hypot(p[0] - bg[0]!, p[1] - bg[1]!, p[2] - bg[2]!)) }
  const vals: number[] = []
  for (let y = ly0; y <= ly1; y += 2) for (let x = lx0; x <= lx1; x += 2) vals.push(dist(x, y))
  const th = otsu(vals)
  const on = (x: number, y: number) => dist(x, y) > th

  // Runs of leg color in a row, merged across 1-px gaps
  const runs = (y: number) => {
    const out: Array<[number, number]> = []
    let s = -1
    for (let x = lx0; x <= lx1 + 1; x++) {
      const v = x <= lx1 && on(x, y)
      if (v && s < 0) s = x
      if (!v && s >= 0) { if (out.length && s - out[out.length - 1]![1] <= 2) out[out.length - 1]![1] = x - 1; else out.push([s, x - 1]); s = -1 }
    }
    return out.filter(([a, b]) => b - a >= 1)
  }

  // The foot: the lowest row that has leg near the expected place
  const expect = ((mark.leg.left + mark.leg.right) / 2) * W
  let floorY = -1
  for (let y = ly1; y > ly0 + (ly1 - ly0) * 0.5; y--) {
    const rs = runs(y).filter(([a, b]) => b - a < (lx1 - lx0) * 0.8)
    if (rs.some(([a, b]) => Math.abs((a + b) / 2 - expect) < (lx1 - lx0) * 0.45)) { floorY = y; break }
  }
  if (floorY < 0) return undefined

  // Follow the leg up from the foot, keeping to the run that continues the one below
  const rows: Row[] = []
  let prevC = -1, prevW = -1
  for (let y = floorY; y >= ly0; y--) {
    const rs = runs(y)
    if (!rs.length) continue
    const c0 = prevC < 0 ? expect : prevC
    const pick = rs.reduce((best, r) => Math.abs((r[0] + r[1]) / 2 - c0) < Math.abs((best[0] + best[1]) / 2 - c0) ? r : best)
    const c = (pick[0] + pick[1]) / 2, w = pick[1] - pick[0] + 1
    if (prevC >= 0 && Math.abs(c - prevC) > Math.max(4, prevW)) continue
    rows.push({ h: floorY - y, l: pick[0], r: pick[1] })
    prevC = c; prevW = w
  }
  const legPx = floorY - ly0
  if (rows.length < legPx * 0.5 || legPx < 30) return undefined

  // Ignore the very foot (glides, shadow) and the top band (brackets, aprons), and rows where the leg
  // runs into another leg or a chair (sudden widening)
  const usable = rows.filter(r => r.h > legPx * 0.03 && r.h < legPx * 0.88)
  const ws = usable.map(r => r.r - r.l + 1)
  const okRows = usable.filter((r, i) => {
    const near = ws.slice(Math.max(0, i - 12), i)
    return near.length < 4 || ws[i]! <= median(near) * 1.3
  })
  if (okRows.length < 12) return undefined
  const hs = okRows.map(r => r.h), wpx = okRows.map(r => r.r - r.l + 1), cs = okRows.map(r => (r.l + r.r) / 2)
  const wl = robustLine(hs, wpx), cl = robustLine(hs, cs)

  // Scale: the table's height in pixels, from the top surface down to where the feet stand
  const topY = mark.table.top * H
  const pxPerIn = (floorY - topY) / tableHeightIn
  if (!(pxPerIn > 1)) return undefined
  const wTop = wl.a + wl.b * legPx, wFoot = wl.a
  if (!(wTop > 1) || !(wFoot > 0.5)) return undefined

  // Width stations from the floor to the top, from the measured rows (median in a window), else the fit
  const widths: Array<{ at: number, size: number }> = []
  for (let k = 0; k <= 8; k++) {
    const a = k / 8, h = a * legPx
    const win = okRows.filter((r, i) => wl.keep[i] && Math.abs(r.h - h) < legPx * 0.06).map(r => r.r - r.l + 1)
    const w = win.length >= 3 ? median(win) : wl.a + wl.b * h
    widths.push({ at: a, size: Math.round((w / wTop) * 1000) / 1000 })
  }

  const kept = wl.keep.filter(Boolean).length / okRows.length
  const coverage = okRows.length / Math.max(1, legPx)
  const sane = wFoot <= wTop * 1.25 && wTop / pxPerIn < 8
  const confidence = Math.round(Math.max(0, Math.min(1, (sane ? 1 : 0.3) * Math.min(1, coverage * 1.4) * kept)) * 100) / 100
  return {
    topIn: Math.round((wTop / pxPerIn) * 16) / 16,
    footIn: Math.round((wFoot / pxPerIn) * 16) / 16,
    leanDeg: Math.round(Math.abs(Math.atan(cl.b) * 180 / Math.PI) * 2) / 2,
    widths, confidence
  }
}

/** Decode a photo to RGB at a working size and measure the marked leg */
export async function measureLeg(image: LoadedImage, mark: LegMark, tableHeightIn: number): Promise<LegMeasure | undefined> {
  try {
    // Loaded only when needed, so a missing image library can't take the design route down with it
    const sharp = (await import('sharp')).default
    const { data, info } = await sharp(Buffer.from(image.data, 'base64')).flatten({ background: '#ffffff' }).resize({ width: 1400, withoutEnlargement: true }).removeAlpha().raw().toBuffer({ resolveWithObject: true })
    const m = measureLegPixels(data, info.width, info.height, mark, tableHeightIn)
    return m && { photo: mark.photo, view: mark.view, ...m }
  } catch (e) {
    console.warn('[legMeasure]', e)
    return undefined
  }
}

const MARK_RULES = `You find where to measure a table's legs in store photos. Code will cut the leg out of the photo and
measure it, so your boxes only need to be roughly right, but they must hold the right things.

Pick up to two photos, best first, where:
- the table is seen straight on, from its long side (view "front") or from its end (view "side"), camera about level;
- at least one leg is fully visible from the top or apron down to the floor, and not overlapping another leg, a chair or
  anything else along its length;
- the background around that leg is plain (a studio photo on a plain background is best).
Skip photos taken at a strong angle, from above, or with the legs hidden. Return no marks if no photo qualifies.

For each photo give, as fractions of the image's width (left, right) and height (top, bottom), 0 at the top-left:
- table: top = the top surface's front edge (the highest point of the table's front), bottom = the floor where the
  front feet stand, left and right = the table's ends.
- leg: a box around ONE clear leg: top just under the tabletop or apron where the leg comes out, bottom just below the
  foot, left and right wide enough to hold the whole leg, including its lean, with a little background on each side.`

const markTool: Anthropic.Tool = {
  name: 'mark_legs',
  description: 'Where to measure the legs',
  input_schema: {
    type: 'object',
    properties: {
      marks: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            photo: { type: 'number', description: 'Photo number, from 1' },
            view: { type: 'string', enum: ['front', 'side'] },
            table: { type: 'object', properties: { top: { type: 'number' }, bottom: { type: 'number' }, left: { type: 'number' }, right: { type: 'number' } }, required: ['top', 'bottom', 'left', 'right'] },
            leg: { type: 'object', properties: { top: { type: 'number' }, bottom: { type: 'number' }, left: { type: 'number' }, right: { type: 'number' } }, required: ['top', 'bottom', 'left', 'right'] }
          },
          required: ['photo', 'view', 'table', 'leg']
        }
      }
    },
    required: ['marks']
  }
}

const okFrac = (f: any): f is Frac => f && ['top', 'bottom', 'left', 'right'].every(k => Number.isFinite(f[k]) && f[k] >= 0 && f[k] <= 1) && f.bottom > f.top && f.right > f.left

/** Claude marks the photos; code measures. Returns the best measurement per view. */
export async function measureLegs(client: Anthropic, model: string, photos: LoadedImage[], tableHeightIn: number): Promise<LegMeasure[]> {
  if (!photos.length || !(tableHeightIn > 6)) return []
  try {
    const content: Anthropic.ContentBlockParam[] = []
    photos.slice(0, 4).forEach((p, i) => { content.push({ type: 'text', text: `Photo ${i + 1}:` }); content.push({ type: 'image', source: { type: 'base64', media_type: p.mediaType, data: p.data } }) })
    content.push({ type: 'text', text: 'Mark where to measure the legs.' })
    const out = await askTool(client, { model, max_tokens: 1200, system: MARK_RULES, tools: [markTool], messages: [{ role: 'user', content }] }, markTool.name) as { marks?: any[] }
    const marks: LegMark[] = (Array.isArray(out?.marks) ? out.marks : [])
      .filter(m => Number.isInteger(m?.photo) && m.photo >= 1 && m.photo <= photos.length && (m.view === 'front' || m.view === 'side') && okFrac(m.table) && okFrac(m.leg))
      .slice(0, 3).map(m => ({ photo: m.photo, view: m.view, table: m.table, leg: m.leg }))
    const results = (await Promise.all(marks.map(m => measureLeg(photos[m.photo - 1]!, m, tableHeightIn)))).filter((x): x is LegMeasure => !!x && x.confidence >= 0.5)
    const best = new Map<string, LegMeasure>()
    for (const r of results) if (!best.has(r.view) || best.get(r.view)!.confidence < r.confidence) best.set(r.view, r)
    return [...best.values()]
  } catch (e) {
    console.warn('[legMeasure] marking failed', e)
    return []
  }
}

const fmt = (n: number) => `${Math.round(n * 8) / 8}"`

/** Plain lines for the design writer */
export function legMeasureLines(ms: LegMeasure[]): string[] {
  return ms.map(m => `Measured by code from photo ${m.photo} (${m.view === 'front' ? 'long side, straight on' : 'end, straight on'}): leg about ${fmt(m.topIn)} wide under the top, ${fmt(m.footIn)} at the floor; its center line leans ${m.leanDeg}° from plumb ${m.view === 'front' ? 'toward the ends' : 'toward the sides'}. These are measured: trust them over a reading by eye.`)
}

/**
 * Code wins on what it measured: leg size, taper and lean. Only confident measurements of tapered or
 * square legs are applied; turned, sled and panel legs are left alone.
 */
export function applyLegMeasures(result: DesignResult, ms: LegMeasure[]): DesignResult {
  if (!('spec' in result) || result.spec.kind !== 'table' || !ms.length) return result
  const spec = structuredClone(result.spec) as Extract<typeof result.spec, { kind: 'table' }>
  if (!['square', 'tapered'].includes(spec.legs.style)) return result
  const best = ms.slice().sort((a, b) => b.confidence - a.confidence)[0]!
  const front = ms.find(m => m.view === 'front'), side = ms.find(m => m.view === 'side')
  const size = Math.round(Math.min(6, Math.max(1.25, best.topIn)) * 8) / 8
  const foot = best.footIn / best.topIn
  const shape: LegShape = { ...(spec.legs.shape ?? { topBlock: 0, footBlock: 0 }) }
  spec.legs.size = size
  if (foot < 0.92) {
    spec.legs.style = 'tapered'
    shape.taperStart = 1; shape.topBlock = 0; shape.footBlock = 0
    shape.foot = Math.round(Math.max(0.3, Math.min(0.95, foot)) * 100) / 100
    shape.widths = best.widths
  }
  const lf = front && front.leanDeg >= 2 ? front.leanDeg : 0, ls = side && side.leanDeg >= 2 ? side.leanDeg : 0
  if (lf || ls) {
    // A leg narrowing evenly on both sides leans by its own center line; the lean is what the photo measured
    shape.splay = Math.round(Math.max(lf, ls) * 2) / 2
    shape.splayDir = lf && ls ? 'both' : lf ? (side ? 'length' : (shape.splayDir === 'depth' || shape.splayDir === 'both' ? 'both' : 'length')) : (front ? 'depth' : (shape.splayDir === 'length' || shape.splayDir === 'both' ? 'both' : 'depth'))
  } else if (front && side) {
    delete shape.splay; delete shape.splayDir
  }
  spec.legs.shape = shape
  return { ...result, spec }
}
