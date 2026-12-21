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

describe('only what a shopper can read', () => {
  const html = `<html><body>
    <button><svg width="22" height="22" viewBox="0 0 22 22"></svg></button>
    <span><svg width="15" height="15"></svg></span>
    <script>var tpl = '<img width="22" height="15">'; var W = 22, H = 15;</script>
    <style>.x { width: 22px; height: 15px }</style>
    <template><div>Width: 22 in Height: 15 in</div></template>
    <h1>Andy Dining Set</h1><p>Seats 8</p>
    <img src="https://shop.test/cdn/shop/files/41702-BD12.jpg?width=1024">
  </body></html>`
  const p = parseListing(html, 'https://shop.test/products/andy')
  it('never takes icon, style or script sizes for the furniture size', () => {
    expect(p.dims).toBeUndefined()
  })
  it('needs all three numbers from loose page text', () => {
    const q = parseListing('<html><body><p>Width 60 in, height 30 in</p></body></html>', 'https://shop.test/p')
    expect(q.dims).toBeUndefined()
  })
})

import { uniqueImages } from '../server/utils/listing'
describe('uniqueImages', () => {
  it('treats the same file from two addresses as one photo', () => {
    expect(uniqueImages([
      'https://nathanjames.com/cdn/shop/files/41702-BD12-DIM.jpg?v=1&width=2000',
      'https://cdn.shopify.com/s/files/1/2179/1185/files/41702-BD12-DIM.jpg',
      'https://cdn.shopify.com/s/files/1/2179/1185/files/41702-BD12_LS.jpg'
    ])).toHaveLength(2)
  })
})
