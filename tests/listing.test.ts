import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { looksLikeChallenge, parseListing } from '../server/utils/listing'
import { robotsTxtAllows } from '../server/utils/fetchListing'

const fx = (n: string) => readFileSync(new URL(`./fixtures/${n}`, import.meta.url), 'utf8')

describe('parseListing', () => {
  it('trusts JSON-LD first, inside @graph', () => {
    const p = parseListing(fx('jsonld-product.html'), 'https://www.example.com/p/oak')
    expect(p.title).toBe('Hacienda Oak Dining Table')
    expect(p.brand).toBe('Example Home')
    expect(p.price).toEqual({ amount: 1299, currency: 'USD' })
    expect(p.photos).toEqual(['https://cdn.example.com/a.jpg', 'https://cdn.example.com/b.jpg', 'https://www.example.com/img/og.jpg'])
    expect(p.materials).toEqual(['Solid oak'])
    expect([p.dims?.width?.value, p.dims?.depth?.value, p.dims?.height?.value]).toEqual([84, 40, 30])
    expect(p.sources[0]).toBe('json-ld')
    expect(p.store).toBe('example.com')
  })
  it('falls back to Open Graph and the specs table', () => {
    const p = parseListing(fx('specs-only.html'), 'https://shop.test/cart')
    expect(p.title).toBe('Cedar Patio Cooler Cart')
    expect(p.price?.amount).toBe(349)
    expect([p.dims?.width?.value, p.dims?.depth?.value, p.dims?.height?.value]).toEqual([50, 21, 38.25])
    expect(p.sources).toEqual(['open-graph', 'specs'])
    expect(p.materials[0]).toMatch(/cedar/i)
  })
  it('spots bot walls', () => expect(looksLikeChallenge(fx('challenge.html'))).toBe(true))
})

describe('robots.txt', () => {
  const robots = 'User-agent: *\nDisallow: /checkout\nDisallow: /search*\nAllow: /search/help\n\nUser-agent: ShopmadeBot\nDisallow: /private'
  it('uses our own group when present', () => {
    expect(robotsTxtAllows(robots, '/private/x')).toBe(false)
    expect(robotsTxtAllows(robots, '/checkout')).toBe(true)
  })
  it('falls back to *', () => {
    const r = 'User-agent: *\nDisallow: /checkout\nDisallow: /search*\nAllow: /search/help'
    expect(robotsTxtAllows(r, '/checkout/1')).toBe(false)
    expect(robotsTxtAllows(r, '/search?q=table')).toBe(false)
    expect(robotsTxtAllows(r, '/search/help')).toBe(true)
    expect(robotsTxtAllows(r, '/products/oak')).toBe(true)
  })
})

describe('size chosen in the link', () => {
  it('uses the chosen length when the link picks a size', async () => {
    const { applyChosenLength } = await import('../server/utils/listing')
    const p: any = { dims: { width: { value: 59, source: 'listing' }, depth: { value: 31.5, source: 'listing' }, height: { value: 29.5, source: 'listing' } }, measurements: [{ label: 'Length', inches: 70.875, text: '70.9"' }] }
    applyChosenLength(p, 'https://www.castlery.com/us/products/vincent-dining-table-oak?length=1_8m')
    expect(p.dims.width.value).toBe(70.9)
    expect(p.dims.depth.value).toBe(31.5)
  })
  it('leaves the size alone when the link picks nothing', async () => {
    const { applyChosenLength } = await import('../server/utils/listing')
    const p: any = { dims: { width: { value: 59, source: 'listing' } }, measurements: [{ label: 'Length', inches: 70.875 }] }
    applyChosenLength(p, 'https://www.castlery.com/us/products/vincent-dining-table-oak')
    expect(p.dims.width.value).toBe(59)
  })
})
