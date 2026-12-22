import { describe, expect, it } from 'vitest'
import { applyLegMeasures, measureLegPixels, type LegMeasure } from '../server/utils/legMeasure'
import type { DesignResult } from '../shared/types/plan'

/**
 * A drawn table on a plain background: a top from y=100 to 120 and one leg from y=120 to the floor at y=500,
 * 30 px wide under the top and 18 px at the floor, its center line moving 40 px outward on the way down.
 * The table is 30 in tall, so 400 px = 30 in.
 */
function drawn(opts: { bg?: [number, number, number], noise?: number, other?: boolean } = {}) {
  const W = 600, H = 560
  const px = new Uint8Array(W * H * 3)
  const bg = opts.bg ?? [24, 32, 52]
  let seed = 7
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 }
  for (let i = 0; i < W * H; i++) for (let c = 0; c < 3; c++) px[i * 3 + c] = Math.max(0, Math.min(255, bg[c]! + (rnd() - 0.5) * (opts.noise ?? 6)))
  const paint = (x: number, y: number) => { const i = (y * W + x) * 3; px[i] = 196; px[i + 1] = 152; px[i + 2] = 92 }
  for (let y = 100; y < 120; y++) for (let x = 100; x < 500; x++) paint(x, y)
  for (let y = 120; y <= 500; y++) {
    const a = (500 - y) / 380 // 0 at the floor, 1 at the top
    const c = 200 - 40 * (1 - a), w = 18 + 12 * a
    for (let x = Math.round(c - w / 2); x < Math.round(c + w / 2); x++) paint(x, y)
    // a second leg behind, close by near the top
    if (opts.other) { const c2 = 236 + 10 * (1 - a); for (let x = Math.round(c2 - 7); x < Math.round(c2 + 7); x++) paint(x, y) }
  }
  return { px, W, H }
}

const mark = { photo: 1, view: 'front' as const, table: { top: 100 / 560, bottom: 500 / 560, left: 100 / 600, right: 500 / 600 }, leg: { top: 122 / 560, bottom: 500 / 560, left: 150 / 600, right: 220 / 600 } }

describe('measuring a leg from pixels', () => {
  it('finds the width at the top and foot and the lean', () => {
    const { px, W, H } = drawn()
    const m = measureLegPixels(px, W, H, mark, 30)!
    expect(m).toBeDefined()
    expect(m.topIn).toBeGreaterThan(2.1); expect(m.topIn).toBeLessThan(2.4) // 30 px / (400/30)
    expect(m.footIn).toBeGreaterThan(1.25); expect(m.footIn).toBeLessThan(1.5) // 18 px
    expect(m.leanDeg).toBeGreaterThan(5); expect(m.leanDeg).toBeLessThan(7.5) // atan(40/380) = 6.0
    expect(m.widths[0]!.size).toBeLessThan(0.7); expect(m.widths[8]!.size).toBe(1)
    expect(m.confidence).toBeGreaterThan(0.7)
  })

  it('works on a light, noisy background', () => {
    const { px, W, H } = drawn({ bg: [240, 238, 232], noise: 14 })
    const m = measureLegPixels(px, W, H, mark, 30)!
    expect(m.topIn).toBeGreaterThan(2.0); expect(m.topIn).toBeLessThan(2.5)
  })

  it('keeps to its own leg when another leg is close beside it', () => {
    const { px, W, H } = drawn({ other: true })
    const m = measureLegPixels(px, W, H, { ...mark, leg: { ...mark.leg, right: 228 / 600 } }, 30)!
    expect(m.topIn).toBeLessThan(2.6)
    expect(m.leanDeg).toBeGreaterThan(4)
  })

  it('gives up when there is no leg in the box', () => {
    const { px, W, H } = drawn()
    expect(measureLegPixels(px, W, H, { ...mark, leg: { ...mark.leg, left: 400 / 600, right: 460 / 600 } }, 30)).toBeUndefined()
  })
})

describe('applying measurements to the design', () => {
  const base: DesignResult = { spec: { kind: 'table', use: 'dining', name: 'T', joinery: 'pocket', size: { width: 70, depth: 35, height: 30 },
    top: { boards: 'wide', overhangEnd: 6, overhangSide: 3 }, legs: { style: 'square', inset: 0, size: 3 }, apron: { height: 2.5, setback: 0.5 }, lowerShelf: null, stretchers: 'none' } } as any
  const front: LegMeasure = { photo: 1, view: 'front', topIn: 2.3, footIn: 1.55, leanDeg: 7.5, widths: [{ at: 0, size: 0.67 }, { at: 0.5, size: 0.83 }, { at: 1, size: 1 }], confidence: 0.9 }

  it('code wins on size, taper and lean', () => {
    const r = applyLegMeasures(base, [front]) as any
    expect(r.spec.legs.style).toBe('tapered')
    expect(r.spec.legs.size).toBe(2.25)
    expect(r.spec.legs.shape.foot).toBeCloseTo(0.67, 2)
    expect(r.spec.legs.shape.splay).toBe(7.5)
    expect(r.spec.legs.shape.splayDir).toBe('length')
  })

  it('leans both ways when the end view leans too', () => {
    const r = applyLegMeasures(base, [front, { ...front, view: 'side', leanDeg: 5 }]) as any
    expect(r.spec.legs.shape.splayDir).toBe('both')
  })

  it('leaves turned legs alone', () => {
    const turned = { spec: { ...(base as any).spec, legs: { style: 'turned', inset: 0 } } } as DesignResult
    expect(applyLegMeasures(turned, [front])).toBe(turned)
  })
})
