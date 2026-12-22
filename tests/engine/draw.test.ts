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

describe('split top, bevel and splayed legs', () => {
  const andy = {
    kind: 'table' as const, use: 'dining' as const, name: 'Oak dining table', joinery: 'pocket' as const,
    size: { width: 68.5, depth: 32.3125, height: 29.625 },
    top: { boards: 'wide' as const, overhangEnd: 12, overhangSide: 5, thick: 1.5, edge: 'bevel' as const, split: { pieces: 2, gap: 0.5, dir: 'across' as const } },
    legs: { style: 'tapered' as const, inset: 0, size: 3.5, shape: { topBlock: 0.1, footBlock: 0, taperStart: 0.9, foot: 0.6, splay: 7 } },
    apron: { height: 2.5, setback: 0.5 }, lowerShelf: null, stretchers: 'none' as const
  }
  const plan = buildPlan(andy, 'mid')
  it('makes two top pieces with the gap, adding up to the length', () => {
    const top = plan.parts.find(p => p.name === 'Top pieces')!
    expect(top.qty).toBe(2)
    expect(top.l * 2 + 0.5).toBeCloseTo(68.5, 1)
    expect(plan.asserts.filter(a => !a.ok)).toEqual([])
  })
  it('splayed legs are longer than the height and lean past their tops in the front view', () => {
    const leg = plan.parts.find(p => /splayed/.test(p.name))!
    expect(leg.l).toBeGreaterThan(29.625 - 1.5)
    const r = orthoRects(plan, 'front').find(x => x.letter === leg.letter && x.x < 30)!
    expect(Math.min(...r.poly!.map(p => p[0]))).toBeLessThan(r.x)
  })
  it('bevels the top edge in the front view and passes the pixel check', () => {
    const t = orthoRects(plan, 'front').filter(x => x.isTop)
    expect(t.every(x => x.poly && x.poly.length === 6)).toBe(true)
    expect(isoMismatch(isoBoxes(plan), 160)).toBeLessThan(0.01)
  })
  it('steps only mention parts the table has', () => {
    expect(plan.steps.join(' ')).not.toMatch(/stretcher|shelf/i)
    expect(plan.steps.join(' ')).toMatch(/spacers/)
  })
})

describe('lengthwise gap closed by breadboard ends', () => {
  const spec = {
    kind: 'table' as const, use: 'dining' as const, name: 'Dining table', joinery: 'pocket' as const,
    size: { width: 68.5, depth: 32.3125, height: 29.625 },
    top: { boards: 'wide' as const, overhangEnd: 12, overhangSide: 5, thick: 1.5, edge: 'bevel' as const, split: { pieces: 2, gap: 0.5, dir: 'along' as const }, ends: 6 },
    legs: { style: 'tapered' as const, inset: 0, size: 3.5, shape: { topBlock: 0.1, footBlock: 0, taperStart: 0.9, foot: 0.6, splay: 7 } },
    apron: { height: 2.5, setback: 0.5 }, lowerShelf: null, stretchers: 'none' as const
  }
  const plan = buildPlan(spec, 'mid')
  it('two planks between two end boards, nothing overlapping', () => {
    const planks = plan.parts.find(p => p.name === 'Top planks')!, ends = plan.parts.find(p => p.name === 'Breadboard ends')!
    expect(planks.qty).toBe(2)
    expect(planks.l).toBeCloseTo(68.5 - 12, 2)
    expect(Math.abs(planks.w * 2 + 0.5 - 32.3125)).toBeLessThanOrEqual(1 / 16 + 1e-9)
    expect([ends.qty, ends.l, ends.w]).toEqual([2, 32.3125, 6])
    expect(plan.asserts.filter(a => !a.ok)).toEqual([])
  })
  it('the plan view shows the gap between the planks', () => {
    const tops = orthoRects(plan, 'top').filter(r => r.isTop)
    expect(tops).toHaveLength(4)
  })
  it('no breadboard upgrade when it already has them', () => expect(plan.upgrades.some(u => u.id === 'breadboard')).toBe(false))
})

describe('benches with sled or slab ends', () => {
  const base = {
    kind: 'table' as const, use: 'bench' as const, name: 'Bench', joinery: 'screws' as const,
    size: { width: 85, depth: 15, height: 18 },
    top: { boards: 'wide' as const, overhangEnd: 6, overhangSide: 0, thick: 1.5 },
    apron: { height: 2.5, setback: 0.5 }, lowerShelf: null, stretchers: 'ends' as const
  }
  it('sled ends: two frames, four posts, no extra legs, no end aprons or stretchers', () => {
    const plan = buildPlan({ ...base, legs: { style: 'sled', inset: 0, size: 3.5 } }, 'mid')
    const names = plan.parts.map(p => p.name)
    expect(names).toEqual(expect.arrayContaining(['Sled posts', 'Sled feet', 'Sled top rails', 'Long aprons']))
    expect(names.some(n => /^Legs|End aprons|stretcher/i.test(n))).toBe(false)
    expect(plan.asserts.filter(a => !a.ok)).toEqual([])
    expect(plan.steps.join(' ')).toMatch(/end frame/)
  })
  it('slab ends: two glued-up panels', () => {
    const plan = buildPlan({ ...base, legs: { style: 'panel', inset: 0, size: 1.5 } }, 'mid')
    const p = plan.parts.find(x => x.name === 'End panels')!
    expect([p.qty, p.t, p.l]).toEqual([2, 1.5, 16.5])
    expect(plan.parts.some(x => /^Legs/.test(x.name))).toBe(false)
    expect(plan.asserts.filter(a => !a.ok)).toEqual([])
    expect(isoMismatch(isoBoxes(plan), 160)).toBeLessThan(0.003)
  })
})

describe('rounded tops', () => {
  const roundTop = (over: Record<string, unknown>) => ({ ...hacienda, top: { ...(hacienda as any).top, ...over } }) as typeof hacienda

  it('rounds the four outside corners in the plan view and keeps the overall size', () => {
    const plan = buildPlan(roundTop({ corner: 6 }), 'mid')
    const top = orthoRects(plan, 'top').find(r => r.isTop)!
    expect(top.poly?.length).toBeGreaterThan(30)
    const xs = top.poly!.map(p => p[0]), ys = top.poly!.map(p => p[1])
    expect(Math.min(...xs)).toBeCloseTo(0, 3); expect(Math.max(...xs)).toBeCloseTo(plan.spec.size.width, 3)
    expect(Math.max(...ys) - Math.min(...ys)).toBeCloseTo(plan.spec.size.depth, 3)
    // The corner point itself is cut away
    expect(top.poly!.some(([x, y]) => Math.abs(x) < 0.01 && Math.abs(y) < 0.01)).toBe(false)
  })

  it('draws the top as a rounded slab in the iso view', () => {
    const plan = buildPlan(roundTop({ corner: 6 }), 'mid')
    const top = isoBoxes(plan).find(b => /^Top/.test(b.name))!
    expect(top.faces.map(f => f.side)).toEqual(['front', 'top'])
    expect(top.faces[1]!.pts.length).toBeGreaterThan(30)
  })

  it('only rounds the outer corners of a split top', () => {
    const plan = buildPlan(roundTop({ corner: 4, split: { pieces: 2, gap: 0.5, dir: 'along' } }), 'mid')
    const tops = orthoRects(plan, 'top').filter(r => r.isTop)
    // each plank has 2 rounded corners (9 points each) and 2 sharp ones
    for (const t of tops) expect(t.poly!.length).toBe(2 * 9 + 2)
  })

  it('rounds the edge over in the front view', () => {
    const plan = buildPlan(roundTop({ edge: 'round' }), 'mid')
    const top = orthoRects(plan, 'front').find(r => r.isTop)!
    expect(top.poly?.length).toBe(28)
    expect(plan.parts.find(p => p.name === 'Top')!.notes).toMatch(/roundover/)
  })

  it('tells the builder how to cut the corners', () => {
    const plan = buildPlan(roundTop({ corner: 6 }), 'mid')
    expect(plan.parts.find(p => p.name === 'Top')!.notes).toMatch(/6" radius/)
    expect(plan.steps.join(' ')).toMatch(/template/)
  })
})

describe('shaped legs', () => {
  const legSpec = (shape: Record<string, unknown>) => ({ ...hacienda, legs: { style: 'tapered', inset: 0, size: 2.25, shape: { topBlock: 0, footBlock: 0, taperStart: 1, foot: 0.65, ...shape } } }) as typeof hacienda

  it('round legs are drawn round in plan and as one outline in the iso view', () => {
    const plan = buildPlan(legSpec({ section: 'round', splay: 6, splayDir: 'both' }), 'mid')
    const leg = orthoRects(plan, 'top').find(r => /^Legs/.test(r.name))!
    expect(leg.poly?.length).toBe(24)
    const iso = isoBoxes(plan).filter(b => /^Legs/.test(b.name))
    expect(iso.every(b => b.faces.length === 1 && b.faces[0]!.side === 'round')).toBe(true)
    const legPart = plan.parts.find(p => /^Legs/.test(p.name))!
    expect(legPart.name).toBe('Legs (round, splayed, tapered)')
    expect(legPart.notes).toMatch(/spokeshave/)
    expect(plan.steps.join(' ')).toMatch(/round/)
  })

  it('a measured outline sets the leg drawing, narrowing to the measured foot', () => {
    const widths = [{ at: 0, size: 0.6 }, { at: 0.5, size: 0.9 }, { at: 1, size: 1 }]
    const plan = buildPlan(legSpec({ widths }), 'mid')
    const f = plan.parts.find(p => /^Legs/.test(p.name))!.features!.find(x => x.kind === 'tapered') as any
    expect(f.widths).toEqual(widths)
    expect(f.foot).toBe(0.6)
    const front = orthoRects(plan, 'front').find(r => /^Legs/.test(r.name))!
    const ys = front.poly!.map(p => p[1]), floor = Math.max(...ys)
    const atFloor = front.poly!.filter(p => Math.abs(p[1] - floor) < 1e-6).map(p => p[0])
    expect(Math.max(...atFloor) - Math.min(...atFloor)).toBeCloseTo(2.25 * 0.6, 2)
  })

  it('brackets join each leg to the long aprons, curved in the front view', () => {
    const plan = buildPlan(legSpec({ bracket: { length: 4, height: 2.5 } }), 'mid')
    const br = plan.parts.find(p => p.name === 'Leg brackets')!
    expect(br.qty).toBe(4)
    expect(br.boxes).toHaveLength(4)
    const front = orthoRects(plan, 'front').filter(r => r.name === 'Leg brackets')
    expect(front.every(r => (r.poly?.length ?? 0) > 10)).toBe(true)
    // Every bracket touches a leg's inside face
    const legs = plan.parts.find(p => /^Legs/.test(p.name))!.boxes
    for (const b of br.boxes) expect(legs.some(l => Math.abs(l.x + l.dx - b.x) < 1e-6 || Math.abs(b.x + b.dx - l.x) < 1e-6)).toBe(true)
  })
})
