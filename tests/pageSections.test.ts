import { readFileSync } from 'node:fs'
import { parse } from 'node-html-parser'
import { describe, expect, it } from 'vitest'
import { parseListing } from '../server/utils/listing'
import { findDiagrams, isShopify, measurementPhrases, mergeShopify, shopifyProductUrl } from '../server/utils/pageSections'

const fx = (n: string) => readFileSync(new URL(`./fixtures/${n}`, import.meta.url), 'utf8')
const URL_ = 'https://nathanjames.com/products/natural-rattan-dining-table-set-8-chairs?variant=1&utm_source=google'

describe('reading every section of a Nathan James–style page', () => {
  const p = parseListing(fx('nj-page.html'), URL_)
  it('finds the dimension diagram by its file name and alt text', () => {
    expect(p.diagrams).toEqual(['https://cdn.shopify.com/s/files/1/2179/1185/files/41702-BD12-DIM_3b27.jpg?v=2'])
  })
  it('reads the plain materials list under "Dimensions & materials"', () => {
    expect(p.materials).toEqual(['Engineered Wood', 'Metal', 'Solid Wood', 'Veneer', 'Rattan', 'Fabric', 'Foam'])
  })
  it('finds the seat height hidden in the search description', () => {
    expect(p.measurements?.find(m => m.label === 'Seat height')?.inches).toBe(19)
  })
  it('does not invent an overall size', () => {
    expect(p.dims).toBeUndefined()
  })
})

describe('Shopify product data', () => {
  it('knows the store and the data address', () => {
    expect(isShopify(fx('nj-page.html'))).toBe(true)
    expect(shopifyProductUrl(URL_)).toBe('https://nathanjames.com/products/natural-rattan-dining-table-set-8-chairs.js')
  })
  it('merges materials, photos and the diagram without duplicates', () => {
    const p = parseListing(fx('nj-page.html'), URL_)
    mergeShopify(p, JSON.parse(fx('nj-product.json')), c => findDiagrams(parse(''), c, URL_))
    expect(p.materials).toEqual(['MDF', 'Metal', 'Rubberwood', 'Oak Veneer', 'Plywood', 'Cane', 'Upholstery Fabric', 'Foam'])
    expect(p.materials).toContain('Oak Veneer')
    expect(p.diagrams).toHaveLength(1)
    expect(p.photos.some(x => x.includes('STUDIO'))).toBe(true)
    expect(p.sources).toContain('store-data')
    expect(p.brand).toBe('Nathan James')
  })
})

describe('measurementPhrases', () => {
  it.each([
    ['19" seat height dining chair', 'Seat height', 19],
    ['with a seat height of 18.5 inches', 'Seat height', 18.5],
    ['a 1.5 in tabletop thickness', 'Tabletop thickness', 1.5],
    ['Arm height: 25"', 'Arm height', 25]
  ])('%s', (text, label, n) => {
    expect(measurementPhrases(text).find(m => m.label === label)?.inches).toBe(n)
  })
  it('ignores numbers that are not sizes', () => {
    expect(measurementPhrases('Seats 8, ships in 3 days, 100-day returns')).toEqual([])
  })
})
