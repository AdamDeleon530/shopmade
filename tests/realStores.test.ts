import { describe, expect, it } from 'vitest'
import { parseListing, looksLikeChallenge, uniqueImages } from '../server/utils/listing'
import { parseDimensions } from '../shared/utils/parseDimensions'
import { diagramKey } from '../server/utils/diagramReader'

// Page shapes seen in the first real-store run (Dec 21). Each case is a mistake the reader made.
const size = (html: string, url = 'https://shop.test/p') => {
  const d = parseListing(html, url).dims
  return [d?.width?.value, d?.depth?.value, d?.height?.value]
}

describe('Burrow: L x W x H with curly quotes, drawer interior listed too', () => {
  const html = `<html><body><h1>Prospect Nightstand</h1>
    <section><h2>dimensions</h2><h3>Product Dimensions</h3>
      <div><div><span>General Dimensions</span></div><div>20“ L x 17.7” W x 24“ H</div></div>
      <div><div><span>Drawer Interior</span></div><div>18" L x 15" W x 5" H</div></div>
    </section>
    <nav><p>Materials</p><ul><li>Leather Seating</li><li>Performance Fabric</li><li>Collections</li></ul></nav></body></html>`
  it('takes General Dimensions, reads W as depth, and ignores the drawer', () => expect(size(html)).toEqual([20, 17.6875, 24])) // 17.7 to the nearest 1/16
  it('does not take menu items as materials', () => expect(parseListing(html, 'https://shop.test/p').materials).toEqual([]))
})

describe('IKEA: product measurements, then a Packaging section with plain Width/Height', () => {
  const html = `<html><body><h1>VIHALS table and 4 chairs</h1>
    <section><h2>Measurements</h2><ul>
      <li>Table min. length: 120 cm (47 1/4 ")</li><li>Table max. length: 180 cm (70 7/8 ")</li>
      <li>Table width: 74 cm (29 1/8 ")</li><li>Table height: 75 cm (29 1/2 ")</li>
      <li>Chair width: 49 cm (19 1/4 ")</li><li>Chair depth: 55 cm (21 5/8 ")</li></ul></section>
    <section><h2>Packaging</h2><ul><li>Width: 57 cm</li><li>Height: 8 cm</li><li>Length: 128 cm</li><li>Weight: 22.5 kg</li></ul></section>
    </body></html>`
  it('uses the table rows (min length) and skips the package', () => expect(size(html)).toEqual([47.25, 29.125, 29.5]))
})

describe('Article: label and value in separate boxes, box size listed', () => {
  const html = `<html><body><h1>Seno 71" Sideboard</h1>
    <div><div><div><span>General Dimensions</span></div><div><div>30"H x 71"W x 18"D</div><div><a>Measure For Delivery</a></div></div></div></div>
    <div><div><span>Side Cabinet Dimensions</span></div><div>17.75"H x 15.5"D x 21"W</div></div>
    <div><div><span>Box Dimensions</span></div><div>76"H x 30"W x 23"L</div></div>
    <div><div><span>Materials</span></div><div>Solid rubberwood, walnut veneer, MDF, steel</div></div></body></html>`
  it('takes General Dimensions, not the cabinet or the box', () => expect(size(html)).toEqual([71, 18, 30]))
  it('reads the materials row', () => expect(parseListing(html, 'https://shop.test/p').materials).toEqual(['Solid rubberwood, walnut veneer, MDF, steel']))
})

describe('Wayfair: inches written as two apostrophes', () => {
  it('reads 19.69\'\' H X 47.24\'\' W X 23.62\'\' D', () => {
    const d = parseDimensions(`Overall Dimensions 19.69'' H X 47.24'' W X 23.62'' D`)
    expect([d?.width?.value, d?.depth?.value, d?.height?.value]).toEqual([47.25, 23.625, 19.6875])
  })
})

describe('Pages that are not one product, or not a page at all', () => {
  it('flags a category page', () => {
    expect(parseListing('<html><head><title>Nightstands & Dressers | Burrow</title><meta property="og:title" content="Nightstands"></head><body><h1>Nightstands</h1></body></html>', 'https://burrow.com/x').notProduct).toBe(true)
  })
  it('a product page that mentions captcha in a script is not a bot wall', () => {
    expect(looksLikeChallenge('<script type="application/ld+json">{"@type":"Product"}</script><script>loadCaptcha()</script>')).toBe(false)
    expect(looksLikeChallenge('<h1>Please verify you are human</h1>')).toBe(true)
  })
})

describe('Shopify re-uploads', () => {
  it('treats 41702-BD12-DIM.jpg and 41702-BD12-DIM_<uuid>.jpg as one image', () => {
    const a = 'https://nathanjames.com/cdn/shop/files/41702-BD12-DIM.jpg?v=1'
    const b = 'https://cdn.shopify.com/s/files/1/2179/1185/files/41702-BD12-DIM_3b270815-d403-4dfe-bdb8-b7bf2be10079.jpg'
    expect(uniqueImages([a, b])).toHaveLength(1)
    expect(diagramKey(b).endsWith('41702-BD12-DIM.jpg')).toBe(true)
  })
})

describe('Castlery: letter before the number', () => {
  it.each([
    ['W55.1" x D29.5" x H15.7"', [55.125, 29.5, 15.6875]],
    ['W39.4" x H39.4" x D15.7"', [39.375, 15.6875, 39.375]]
  ])('%s', (t, want) => {
    const d = parseDimensions(t)
    expect([d?.width?.value, d?.depth?.value, d?.height?.value]).toEqual(want)
  })
  it('uses Dimension, not the drawer capacity', () => {
    const html = `<html><body><h1>Seb Coffee Table with Storage</h1><section><h2>Dimensions</h2>
      <div><div>Dimension:</div><div>W35.4" x D23.6" x H17.7"</div></div>
      <div><div>Drawer capacity:</div><div>2 x W17.7" x D14.4" x H3.5"</div></div>
      <div><div>Leg height:</div><div>9.4"</div></div><div><div>Table top thickness:</div><div>0.9"</div></div></section></body></html>`
    const p = parseListing(html, 'https://www.castlery.com/us/products/seb')
    expect([p.dims?.width?.value, p.dims?.depth?.value, p.dims?.height?.value]).toEqual([35.375, 23.625, 17.6875])
    expect(p.measurements?.find(m => /leg height/i.test(m.label))?.inches).toBe(9.375)
  })
})
