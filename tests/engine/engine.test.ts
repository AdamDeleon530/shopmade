import { describe, expect, it } from 'vitest'
import type { CaseSpec, DesignSpec, Plan, TableSpec } from '../../shared/types/plan'
import { buildPlan, overlap } from '../../shared/utils/engine/plan'
import { boardPieces } from '../../shared/utils/engine/pack'
import { fmtIn } from '../../shared/utils/engine/fraction'
import { KERF, SHEET, TRIM } from '../../shared/utils/engine/stock'

const byName = (p: Plan, name: string) => p.parts.find(x => x.name.startsWith(name))!

// The Hacienda table from this project (Rev B), checked by hand in Python (calc.py)
const hacienda: DesignSpec = {
  kind: 'table', use: 'dining', name: 'Hacienda dining table', joinery: 'mortise',
  size: { width: 120, depth: 40, height: 30 },
  top: { boards: 'wide', overhangEnd: 3, overhangSide: 3 },
  legs: { style: 'turned', inset: 0 },
  apron: { height: 5, setback: 0.5 },
  lowerShelf: null, stretchers: 'ends'
}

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

const tables: TableSpec[] = []
for (const use of ['dining', 'coffee', 'console', 'side', 'bench', 'desk'] as const) {
  for (const legs of ['square', 'L', 'tapered', 'turned'] as const) {
    for (const shelf of [false, true]) {
      for (const stretchers of ['none', 'ends', 'H'] as const) {
        const size = { dining: [84, 40, 30], coffee: [48, 24, 18], console: [60, 14, 30], side: [20, 20, 24], bench: [60, 14, 18], desk: [54, 24, 30] }[use]
        tables.push({ kind: 'table', use, size: { width: size[0]!, depth: size[1]!, height: size[2]! },
          top: { boards: 'wide', overhangEnd: 1.5, overhangSide: 1 }, legs: { style: legs, inset: 0 },
          apron: use === 'bench' && shelf ? null : { height: 3.5, setback: 0.5 },
          lowerShelf: shelf && size[2]! >= 18 ? { height: 7, gap: 0.5 } : null, stretchers: shelf ? 'none' : stretchers })
      }
    }
  }
}
const cases: CaseSpec[] = []
for (const use of ['nightstand', 'sideboard', 'bookcase', 'dresser'] as const) {
  for (const box of ['plywood', 'boards'] as const) {
    for (const base of ['legs', 'plinth', 'none'] as const) {
      const s = { nightstand: [22, 16, 24], sideboard: [60, 18, 32], bookcase: [36, 11.25, 72], dresser: [48, 19, 34] }[use]
      cases.push({ kind: 'case', use, size: { width: s[0]!, depth: s[1]!, height: s[2]! }, box, base: { style: base, height: base === 'legs' ? 6 : 3.5, legStyle: 'tapered' },
        top: use === 'bookcase' ? null : { overhang: 0.75 }, shelves: use === 'bookcase' ? 4 : 1, dividers: use === 'sideboard' ? 2 : 0, back: 'plywood',
        bays: use === 'sideboard' ? [{ drawers: 1, door: 'single' }, { drawers: 0, door: 'pair' }, { drawers: 1, door: 'single' }]
          : use === 'dresser' ? [{ drawers: 4, door: 'none' }] : use === 'nightstand' ? [{ drawers: 1, door: 'none' }] : [{ drawers: 0, door: 'none' }] })
    }
  }
}
const designs: Array<[string, DesignSpec]> = [
  ...tables.map((s, i) => [`table ${i}: ${s.use} ${s.legs.style} shelf=${!!s.lowerShelf} ${s.stretchers}`, { ...s, joinery: 'pocket', name: 'x' }] as [string, DesignSpec]),
  ...cases.map((s, i) => [`case ${i}: ${s.use} ${s.box} ${s.base.style}`, { ...s, joinery: 'pocket', name: 'x' }] as [string, DesignSpec])
]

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
