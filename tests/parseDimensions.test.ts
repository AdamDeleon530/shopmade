import { describe, expect, it } from 'vitest'
import { parseDimensions, toInches } from '../shared/utils/parseDimensions'

const wdh = (t: string) => {
  const d = parseDimensions(t)
  return d && [d.width?.value, d.depth?.value, d.height?.value]
}

describe('parseDimensions', () => {
  it('reads tagged W x D x H', () => expect(wdh('84"W x 40"D x 30"H')).toEqual([84, 40, 30]))
  it('reads tags in any order', () => expect(wdh('30"H x 84"W x 40"D')).toEqual([84, 40, 30]))
  it('reads unlabeled triples and marks the order as assumed', () => {
    const d = parseDimensions('Overall: 84 x 40 x 30 in')
    expect([d?.width?.value, d?.depth?.value, d?.height?.value]).toEqual([84, 40, 30])
    expect(d?.orderAssumed).toBe(true)
  })
  it('reads labeled fields', () => expect(wdh('Width: 50 in, Depth: 21 in, Height: 38.25 in')).toEqual([50, 21, 38.25]))
  it('converts centimeters', () => expect(wdh('213 x 102 x 76 cm')).toEqual([83.875, 40.1875, 29.9375]))
  it('reads fractions', () => expect(wdh('Overall 42 1/2" W x 20" D x 36" H')).toEqual([42.5, 20, 36]))
  it('ignores text without a size', () => expect(parseDimensions('Ships in 3 to 5 days')).toBeUndefined())
  it('rejects absurd numbers', () => expect(parseDimensions('Model 2025 x 1000 x 3000')).toBeUndefined())
})

describe('toInches', () => {
  it('handles feet and inches', () => expect(toInches("7' 4\"")).toBe(88))
  it('handles millimeters', () => expect(toInches('254', 'mm')).toBe(10))
})
