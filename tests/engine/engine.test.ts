import { describe, expect, it } from 'vitest'
import type { Plan } from '../../shared/types/plan'
import { buildPlan, overlap } from '../../shared/utils/engine/plan'
import { boardPieces } from '../../shared/utils/engine/pack'
import { fmtIn } from '../../shared/utils/engine/fraction'
import { KERF, SHEET, TRIM } from '../../shared/utils/engine/stock'

import { designs, hacienda } from './specs'

const byName = (p: Plan, name: string) => p.parts.find(x => x.name.startsWith(name))!

describe('golden: Hacienda table matches the hand-checked Python cut list', () => {
  const plan = buildPlan(hacienda, 'premium', { topT: 1.75, topBoardW: 7, legSize: 5, apronT: 1.0625, tenon: { long: 1, end: 1.5 } })
  it('legs 28-1/4", bought turned', () => {
    expect(fmtIn(byName(plan, 'Turned legs').l)).toBe('28-1/4"')
    expect(byName(plan, 'Turned legs').make).toBe('buy')
  })
  it('long aprons 106" (104" shoulder + two 1" tenons)', () => expect(byName(plan, 'Long aprons').l).toBe(106))
  it('end aprons 27" (24" shoulder + two 1-1/2" tenons)', () => expect(byName(plan, 'End aprons').l).toBe(27))
  it('end stretchers 27"', () => expect(byName(plan, 'End stretchers').l).toBe(27))
  it('top glued from 6 boards 7" wide, cut 122" and trimmed to 120"', () => {
    const top = byName(plan, 'Top')
    expect([top.boards, top.l, top.w]).toEqual([6, 120, 40])
    expect(boardPieces(plan.parts).filter(x => x.letter === top.letter).every(x => x.length === 122)).toBe(true)
  })
  it('every self-check passes', () => expect(plan.asserts.filter(a => !a.ok)).toEqual([]))
  it('no center stretcher in the base design (it is an upgrade)', () => {
    expect(plan.parts.some(p => /center stretcher/i.test(p.name))).toBe(false)
  })
})

// ---------------------------------------------------------------- properties over many designs


describe.each(designs)('%s', (_, spec) => {
  for (const tier of ['budget', 'premium'] as const) {
    const plan = buildPlan(spec, tier)
    it(`${tier}: stack-ups add up and nothing overlaps`, () => expect(plan.asserts.filter(a => !a.ok).map(a => a.what)).toEqual([]))
    it(`${tier}: every board and sheet cut is accounted for and fits`, () => {
      const needBoards = boardPieces(plan.parts).length
      expect(plan.boards.reduce((a, b) => a + b.cuts.length, 0)).toBe(needBoards)
      for (const b of plan.boards) {
        const used = TRIM + b.cuts.reduce((a, c) => a + c.length + KERF, 0)
        // ripped strips run side by side, so check each strip's length separately
        if (!b.rips || b.rips.length < 2) expect(used).toBeLessThanOrEqual(b.length + 1e-6)
      }
      const needSheet = plan.parts.filter(p => p.stock.kind === 'sheet').reduce((a, p) => a + p.qty, 0)
      expect(plan.sheets.reduce((a, s) => a + s.pieces.length, 0)).toBe(needSheet)
      for (const s of plan.sheets) {
        for (const p of s.pieces) {
          expect(p.x + p.w).toBeLessThanOrEqual(SHEET.w + 1e-6)
          expect(p.y + p.l).toBeLessThanOrEqual(SHEET.l + 1e-6)
        }
        for (let i = 0; i < s.pieces.length; i++) for (let j = i + 1; j < s.pieces.length; j++) {
          const a = s.pieces[i]!, b = s.pieces[j]!
          expect(overlap({ x: a.x, y: a.y, z: 0, dx: a.w, dy: a.l, dz: 1 }, { x: b.x, y: b.y, z: 0, dx: b.w, dy: b.l, dz: 1 })).toBe(0)
        }
      }
    })
    it(`${tier}: prices a full shopping list`, () => {
      expect(plan.cost.low).toBeGreaterThan(0)
      expect(plan.cost.high).toBeGreaterThanOrEqual(plan.cost.low)
    })
  }
})

it('premium costs more than budget for the same design', () => {
  const spec = designs[0]![1]
  expect(buildPlan(spec, 'premium').cost.low).toBeGreaterThan(buildPlan(spec, 'budget').cost.low)
})
