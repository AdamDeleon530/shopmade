import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { parseListing } from '../server/utils/listing'
import { measurementsFrom, singleInches } from '../server/utils/specs'

const html = readFileSync(new URL('./fixtures/spec-sections.html', import.meta.url), 'utf8')
const p = parseListing(html, 'https://shop.test/rowan-bench')
const m = (label: string) => p.measurements?.find(x => x.label.toLowerCase() === label.toLowerCase())

describe('specifications reader', () => {
  it('takes the overall size, not the box size listed first', () => {
    expect([p.dims?.width?.value, p.dims?.depth?.value, p.dims?.height?.value]).toEqual([48, 16, 18.5])
    expect(p.dims?.raw).toMatch(/^Overall/)
  })
  it('finds detail measurements in accordions, tables, definition lists and embedded JSON', () => {
    expect(m('Seat Height')?.inches).toBe(18.5)
    expect(m('Top Thickness')?.inches).toBe(1.5)
    expect(m('Leg Height (in.)')?.inches).toBe(17)
    expect(m('Apron Height')?.inches).toBe(3.5)
    expect(m('Leg Thickness')?.inches).toBe(2.25)
    expect(m('Shelf Clearance')?.inches).toBe(9.5)
  })
  it('leaves out weights, capacities and package sizes', () => {
    const labels = (p.measurements ?? []).map(x => x.label.toLowerCase())
    for (const bad of ['item weight', 'weight capacity', 'package weight', 'box dimensions']) expect(labels).not.toContain(bad)
  })
  it('keeps every spec row for the plan, and reads the material', () => {
    expect(p.specs?.find(r => r.label === 'Finish')?.value).toBe('Matte clear coat')
    expect(p.materials).toEqual(['Solid white oak'])
  })
})

describe('measurementsFrom', () => {
  it('builds the overall size from separate width, depth and height rows', () => {
    const r = measurementsFrom([{ label: 'Width', value: '72 in' }, { label: 'Depth', value: '36 in' }, { label: 'Height', value: '30 in' }, { label: 'Shipping Width', value: '80 in' }])
    expect([r.overall?.width?.value, r.overall?.depth?.value, r.overall?.height?.value]).toEqual([72, 36, 30])
  })
  it('needs all three before calling it the overall size', () => {
    expect(measurementsFrom([{ label: 'Width', value: '72 in' }, { label: 'Height', value: '30 in' }]).overall).toBeUndefined()
  })
})

describe('singleInches', () => {
  it.each([
    ['18 in', 18], ['18"', 18], ['1.5\'\'', 1.5], ['45.7 cm', 18], ['7\' 4"', 88], ['18 1/2 inches', 18.5], ['3-1/2"', 3.5]
  ])('%s -> %d', (v, n) => expect(singleInches(v)).toBe(n))
  it('refuses bare numbers unless the label gives a unit', () => {
    expect(singleInches('17')).toBeUndefined()
    expect(singleInches('17', 'in')).toBe(17)
  })
})

import { mergeDims } from '../shared/utils/mergeDims'

describe('mergeDims', () => {
  const listing = { width: { value: 84, source: 'listing' as const }, height: { value: 30, source: 'listing' as const } }
  it('keeps store numbers and fills the gap from the customer', () => {
    const d = mergeDims(listing, { width: 999, depth: 40, height: 1 })
    expect([d?.width, d?.depth, d?.height]).toEqual([{ value: 84, source: 'listing' }, { value: 40, source: 'user' }, { value: 30, source: 'listing' }])
  })
  it('is undefined until all three are known', () => {
    expect(mergeDims(listing, {})).toBeUndefined()
    expect(mergeDims(undefined, { width: 10, depth: 'x', height: 5 })).toBeUndefined()
  })
})
