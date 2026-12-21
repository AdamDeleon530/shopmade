import { describe, expect, it } from 'vitest'
import { buildPlan } from '../../shared/utils/engine/plan'
import { isoBoxes, isoMismatch, orthoRects, overallLayout, placedBoxes, pickScale, viewSize } from '../../shared/utils/engine/draw'
import { designs, hacienda } from './specs'

describe('isometric pixel check: drawing order matches a depth buffer', () => {
  it('Hacienda table, under 0.3%', () => {
    const plan = buildPlan(hacienda, 'premium')
    expect(isoMismatch(isoBoxes(plan))).toBeLessThan(0.003)
  })
  // Every 6th design keeps the run fast while covering tables and cases of each kind
  for (const [name, spec] of designs.filter((_, i) => i % 6 === 0)) {
    it(`${name}, under 0.3%`, () => {
      const plan = buildPlan(spec, 'mid')
      expect(isoMismatch(isoBoxes(plan), 160)).toBeLessThan(0.003)
    })
  }
})

describe('orthographic views come from the model', () => {
  const plan = buildPlan(hacienda, 'mid')
  it('front view spans the overall width and height', () => {
    const r = orthoRects(plan, 'front')
    expect(Math.max(...r.map(x => x.x + x.w)) - Math.min(...r.map(x => x.x))).toBeCloseTo(120, 3)
    expect(Math.max(...r.map(x => -x.y))).toBeCloseTo(30, 3)
  })
  it('side view spans the depth', () => {
    const r = orthoRects(plan, 'side')
    expect(Math.max(...r.map(x => x.x + x.w)) - Math.min(...r.map(x => x.x))).toBeCloseTo(40, 3)
  })
  it('every model box is drawn in every view', () => {
    for (const v of ['front', 'side', 'top'] as const) expect(orthoRects(plan, v)).toHaveLength(placedBoxes(plan).length)
  })
})

describe('drafting scale', () => {
  it('picks the largest standard scale that fits', () => {
    expect(pickScale(k => 120 * k <= 6).n).toBe(24)
    expect(pickScale(k => 20 * k <= 6).n).toBe(4)
  })
})

describe('overall sheet layout', () => {
  for (const [name, spec] of designs.filter((_, i) => i % 4 === 0)) {
    it(`${name}: views and isometric fit the sheet without overlapping`, () => {
      const plan = buildPlan(spec, 'mid')
      const L = overallLayout(plan)
      const f = viewSize(plan, 'front'), s = viewSize(plan, 'side'), t = viewSize(plan, 'top')
      const rects = [
        { x: L.top.x, y: L.top.y, w: t.w * L.k, h: t.h * L.k },
        { x: L.front.x, y: L.front.y, w: f.w * L.k, h: f.h * L.k },
        { x: L.side.x, y: L.side.y, w: s.w * L.k, h: s.h * L.k }
      ]
      for (const r of [...rects, L.iso]) {
        expect(r.x).toBeGreaterThanOrEqual(0); expect(r.y).toBeGreaterThanOrEqual(0)
        expect(r.x + r.w).toBeLessThanOrEqual(1050); expect(r.y + r.h).toBeLessThanOrEqual(700)
      }
      for (const r of rects) {
        const hit = r.x < L.iso.x + L.iso.w && L.iso.x < r.x + r.w && r.y < L.iso.y + L.iso.h && L.iso.y < r.y + r.h
        expect(hit).toBe(false)
      }
    })
  }
  it('Hacienda table lands at a standard scale no smaller than 3/8" = 1\'-0"', () => expect([24, 32]).toContain(overallLayout(buildPlan(hacienda, 'mid')).scale.n))
})
