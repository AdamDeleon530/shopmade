import { describe, expect, it } from 'vitest'
import { normalizeDecisions, NOT_SURE } from '../server/utils/photoReader'
import { normalizeDesign } from '../server/utils/specWriter'
import { buildPlan } from '../shared/utils/engine/plan'
import type { OpenQuestion } from '../shared/types/photoCheck'

const qs: OpenQuestion[] = [
  { id: 'q1', question: 'Legs?', options: ['Solid posts', 'L-shaped', NOT_SURE], why: '', kind: 'readers-disagree' },
  { id: 'q2', question: 'Lower shelf?', options: ['Yes', 'No', NOT_SURE], why: '', kind: 'not-visible' },
  { id: 'q3', question: 'Back?', options: ['Boards', 'Open', NOT_SURE], why: '', kind: 'not-visible' }
]

describe('reviewer decisions', () => {
  const d = normalizeDecisions({ decisions: [
    { id: 'q1', answer: 'l-shaped', reason: 'Seam at the corner in photo 2', fromPhoto: true },
    { id: 'q2', answer: NOT_SURE, reason: 'x', fromPhoto: false }
  ] }, qs)
  it('answers every question, matching options without caring about case', () => {
    expect(d.map(x => [x.id, x.answer, x.by])).toEqual([['q1', 'L-shaped', 'reviewer'], ['q2', 'Yes', 'simplest'], ['q3', 'Boards', 'simplest']])
  })
  it('never answers "Not sure"', () => expect(d.some(x => x.answer === NOT_SURE)).toBe(false))
})

describe('design writer output is checked and limited by code', () => {
  it('keeps a known size and clamps wild options', () => {
    const r = normalizeDesign({ kind: 'table', use: 'coffee', name: 'Coffee table', size: { width: 999, depth: 1, height: 1 },
      table: { overhangEnd: 80, overhangSide: -4, legStyle: 'hairpin', apronHeight: 7, lowerShelf: true, lowerShelfHeight: 2, stretchers: 'H' } }, { width: 48, depth: 24, height: 18 })
    if (!('spec' in r)) throw new Error('expected a spec')
    const s = r.spec as any
    expect(s.size).toEqual({ width: 48, depth: 24, height: 18 })
    expect(r.sizeEstimated).toBe(false)
    expect(s.top.overhangEnd).toBe(12)
    expect(s.top.overhangSide).toBe(0)
    expect(s.legs.style).toBe('square')
    expect(s.apron.height).toBe(3.5)
    expect(s.lowerShelf.height).toBe(5)
    expect(s.stretchers).toBe('none') // shelf rails replace stretchers
    expect(buildPlan(r.spec, 'mid').asserts.every(a => a.ok)).toBe(true)
  })
  it('marks an estimated size when none was known', () => {
    const r = normalizeDesign({ kind: 'case', use: 'nightstand', name: 'Nightstand', size: { width: 22, depth: 16, height: 24 }, case: { dividers: 0, bays: [{ drawers: 2, door: 'none' }] } })
    if (!('spec' in r)) throw new Error('expected a spec')
    expect(r.sizeEstimated).toBe(true)
    expect((r.spec as any).bays).toEqual([{ drawers: 2, door: 'none' }])
    expect(buildPlan(r.spec, 'budget').asserts.every(a => a.ok)).toBe(true)
  })
  it('makes one bay per divider gap even if the model gives fewer', () => {
    const r = normalizeDesign({ kind: 'case', use: 'sideboard', name: 'S', size: { width: 60, depth: 18, height: 32 }, case: { dividers: 2, bays: [{ drawers: 1, door: 'single' }] } })
    if (!('spec' in r)) throw new Error('expected a spec')
    expect((r.spec as any).bays).toHaveLength(3)
    expect(buildPlan(r.spec, 'premium').asserts.every(a => a.ok)).toBe(true)
  })
  it('says plainly when a piece is not supported yet', () => {
    expect(normalizeDesign({ kind: 'unsupported', reason: 'Chairs are not supported yet.' })).toEqual({ unsupported: true, reason: 'Chairs are not supported yet.' })
  })
})
