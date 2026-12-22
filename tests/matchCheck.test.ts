import { describe, expect, it } from 'vitest'
import { normalizeMatch, renderPng } from '../server/utils/matchCheck'
import { frontSvg, isoSvg } from '../shared/utils/engine/svgString'
import { buildPlan } from '../shared/utils/engine/plan'
import { normalizeDesign } from '../server/utils/specWriter'
import { hacienda } from './engine/specs'

describe('match check', () => {
  it('renders the design to PNG images the reviewer can see', () => {
    const plan = buildPlan(hacienda, 'mid')
    for (const svg of [frontSvg(plan), isoSvg(plan)]) {
      const png = Buffer.from(renderPng(svg), 'base64')
      expect(png.subarray(1, 4).toString()).toBe('PNG')
      expect(png.length).toBeGreaterThan(2000)
    }
  })
  it('limits what the reviewer returns', () => {
    const m = normalizeMatch({ score: 140, matches: ['a', '', 3], fixes: Array(20).fill('x'), cannot: 'nope' })
    expect(m).toEqual({ score: 100, matches: ['a'], fixes: Array(8).fill('x'), cannot: ['nope'] })
  })
})

describe('design writer reads leg shape and size from the photos', () => {
  it('keeps a turned profile, leg size and top thickness within buildable limits', () => {
    const r = normalizeDesign({ kind: 'table', use: 'dining', name: 'T', table: { legStyle: 'turned', legSize: 4.9, topThickness: 2.5, apronHeight: 5.5,
      legTopBlock: 0.05, legFootBlock: 0.15, legProfile: [{ at: 0, size: 0.8 }, { at: 0.3, size: 1.4 }, { at: 0.7, size: 0.5 }, { at: 1, size: 0.8 }] } }, { width: 96, depth: 40, height: 30 })
    if (!('spec' in r) || r.spec.kind !== 'table') throw new Error('expected a table')
    expect(r.spec.legs.size).toBe(5)
    expect(r.spec.top.thick).toBe(1.5)
    const sh = r.spec.legs.shape!
    expect(sh.topBlock).toBeGreaterThanOrEqual((5.5 + 0.5) / (30 - 1.5)) // the square top holds the apron joint
    expect(sh.profile!.every(p => p.size <= 1)).toBe(true)
    const plan = buildPlan(r.spec, 'mid')
    expect(plan.asserts.every(a => a.ok)).toBe(true)
    expect(plan.parts.find(p => /legs/i.test(p.name))!.features!.some(f => f.kind === 'turned')).toBe(true)
  })
  it('gives tapered legs a taper that starts below the apron', () => {
    const r = normalizeDesign({ kind: 'table', use: 'desk', name: 'D', table: { legStyle: 'tapered', taperStart: 0.95, taperFoot: 0.2 } }, { width: 48, depth: 24, height: 30 })
    if (!('spec' in r) || r.spec.kind !== 'table') throw new Error('expected a table')
    expect(r.spec.legs.shape!.taperStart!).toBeLessThan(1 - 3.5 / 28.5)
    expect(r.spec.legs.shape!.foot).toBe(0.35)
  })
})

describe('design names', () => {
  it('never promise leaves or a set', () => {
    const r = normalizeDesign({ kind: 'table', use: 'dining', name: 'oak extension dining table set', table: { apron: false } }, { width: 68, depth: 32, height: 30 })
    if (!('spec' in r) || r.spec.kind !== 'table') throw new Error('expected a table')
    expect(r.spec.name).toBe('Oak dining table')
    expect(r.spec.apron).not.toBeNull() // legs always get an apron to join
  })
})

describe('store numbers win', () => {
  it('uses the drawing\'s leaf width for end boards', async () => {
    const { applyStoreNumbers } = await import('../server/utils/specWriter')
    const r = normalizeDesign({ kind: 'table', use: 'dining', name: 'T', table: { topEnds: 6, topSplit: { pieces: 2, gap: 0.5, dir: 'along' } } }, { width: 68.5, depth: 32.3, height: 29.6 })
    const out = applyStoreNumbers(r, [{ label: '68.5', inches: 68.5, what: 'length' }, { label: '11.8 (left leaf)', inches: 11.8, what: 'length' }, { label: '92', inches: 92, what: 'length' }])
    if (!('spec' in out) || out.spec.kind !== 'table') throw new Error('expected a table')
    expect(out.spec.top.ends).toBe(11.8125)
    expect(buildPlan(out.spec, 'mid').asserts.every(a => a.ok)).toBe(true)
  })
})

describe('store leg spread', () => {
  it('puts splayed legs where the drawing says they stand (Nathan James extension table)', async () => {
    const { applyStoreNumbers } = await import('../server/utils/specWriter')
    const r = normalizeDesign({ kind: 'table', use: 'dining', name: 'T', table: {
      legStyle: 'tapered', legSize: 3, legSplay: 8, legSplayDir: 'length', taperStart: 0.55, taperFoot: 0.7, overhangEnd: 14, overhangSide: 3,
      topThickness: 1.5, topEnds: 17.875, topSplit: { pieces: 2, gap: 0.5, dir: 'along' } } }, { width: 103.9, depth: 32.3, height: 29.6 })
    const measures = [
      { label: '103.9', inches: 103.9, what: 'length', certain: true }, { label: '17.9 (left leaf)', inches: 17.9, what: 'length', certain: true },
      { label: '51.3', inches: 51.3, what: 'spacing', certain: true }, { label: '26.8', inches: 26.8, what: 'spacing', certain: true }]
    const out = applyStoreNumbers(r, measures)
    if (!('spec' in out) || out.spec.kind !== 'table') throw new Error('expected a table')
    expect(out.spec.top.ends).toBe(17.875)
    const plan = buildPlan(out.spec, 'mid')
    expect(plan.asserts.filter(a => !a.ok)).toEqual([])
    // Feet measured outside to outside at the floor match the drawing within 1/4"
    const { orthoRects } = await import('../shared/utils/engine/draw')
    const front = orthoRects(plan, 'front').filter(x => x.poly && /Legs/.test(x.name))
    const xs = front.flatMap(x => x.poly!.filter(p => Math.abs(p[1]) < 1e-6).map(p => p[0]))
    expect(Math.abs(Math.max(...xs) - Math.min(...xs) - 51.3)).toBeLessThan(0.25)
    const side = orthoRects(plan, 'side').filter(x => x.poly && /Legs/.test(x.name))
    const ys = side.flatMap(x => x.poly!.filter(p => Math.abs(p[1]) < 1e-6).map(p => p[0]))
    expect(Math.abs(Math.max(...ys) - Math.min(...ys) - 26.8)).toBeLessThan(0.25)
  })
})

describe('reviewer lists in any shape', () => {
  it('reads JSON strings, bullets and objects', () => {
    expect(normalizeMatch({ score: 70, matches: '["Leaves at both ends"]', fixes: '- Legs are 3.5 inches\n- Top edge is square', cannot: [{ what: 'Chairs' }] }))
      .toEqual({ score: 70, matches: ['Leaves at both ends'], fixes: ['Legs are 3.5 inches', 'Top edge is square'], cannot: ['Chairs'] })
  })
  it('keeps names clean when a word is stripped', () => {
    const r = normalizeDesign({ kind: 'table', use: 'dining', name: 'Oak extension-style dining table', table: {} }, { width: 68, depth: 32, height: 30 })
    if (!('spec' in r)) throw new Error('expected a design')
    expect(r.spec.name).toBe('Oak style dining table')
  })
})

describe('angled legs that narrow toward the floor', () => {
  it('taper over their whole length', () => {
    const r = normalizeDesign({ kind: 'table', use: 'dining', name: 'T', table: { legStyle: 'tapered', legSize: 3, legSplay: 6, legSplayDir: 'length', taperFoot: 0.5 } }, { width: 72, depth: 34, height: 30 })
    if (!('spec' in r) || r.spec.kind !== 'table') throw new Error('expected a table')
    expect(r.spec.legs.shape).toMatchObject({ taperStart: 1, foot: 0.5, splay: 6, splayDir: 'length' })
  })
})
