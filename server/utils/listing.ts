import { parse, type HTMLElement } from 'node-html-parser'
import type { Product, ProductDimensions } from '../../shared/types/product'
import { parseDimensions, toInches } from '../../shared/utils/parseDimensions'
import { storeName } from '../../shared/utils/targetUrl'
import { extractSpecRows, measurementsFrom, pieceLinesOnly } from './specs'
import { MATERIAL_WORD, findDiagrams, materialsFromSections, measurementPhrases, mergeMeasurements, metaDescriptions, sectionsFromText } from './pageSections'

/**
 * Read a product page in order of trust:
 *   1. JSON-LD Product data (what stores publish for Google)
 *   2. Open Graph tags
 *   3. The specs section (tables, definition lists, bullet lists mentioning dimensions)
 *   4. Visible page text
 */
export function parseListing(html: string, url: string): Product {
  const root = parse(html, { comment: false })
  // A copy with only what a shopper can read: no scripts, styles, icons or templates.
  // (Icon code like <svg width="22" height="15"> must never look like a furniture size.)
  const visible = parse(html, { comment: false })
  // Menus, site headers and footers are never product information ("Leather Seating" in a nav menu isn't a material)
  for (const el of visible.querySelectorAll('script, style, noscript, svg, template, iframe, head, nav, header, footer, [role="navigation"], [role="banner"], [role="contentinfo"]')) el.remove()
  const product: Product = { url, store: storeName(url), title: '', photos: [], materials: [], sources: [] }

  const ld = findJsonLdProduct(root)
  if (ld) {
    product.sources.push('json-ld')
    product.title = text(ld.name)
    product.brand = text(typeof ld.brand === 'object' ? ld.brand?.name : ld.brand) || undefined
    product.photos.push(...images(ld.image, url))
    const offer = Array.isArray(ld.offers) ? ld.offers[0] : ld.offers
    const amount = Number(offer?.price ?? offer?.lowPrice ?? offer?.priceSpecification?.price)
    if (Number.isFinite(amount) && amount > 0) {
      product.price = { amount, currency: text(offer?.priceCurrency ?? offer?.priceSpecification?.priceCurrency) || 'USD' }
    }
    const mat = ld.material
    if (mat) product.materials.push(...(Array.isArray(mat) ? mat : [mat]).map(text).filter(Boolean))
    product.dims = dimsFromJsonLd(ld)
  }

  const og = (p: string) => root.querySelector(`meta[property="${p}"]`)?.getAttribute('content')
    ?? root.querySelector(`meta[name="${p}"]`)?.getAttribute('content')
  const ogTitle = og('og:title')
  const ogImage = og('og:image')
  if (ogTitle || ogImage) {
    product.sources.push('open-graph')
    if (!product.title && ogTitle) product.title = ogTitle.trim()
    if (ogImage) product.photos.push(...images(ogImage, url))
    const ogPrice = Number(og('product:price:amount') ?? og('og:price:amount'))
    if (!product.price && Number.isFinite(ogPrice) && ogPrice > 0) {
      product.price = { amount: ogPrice, currency: og('product:price:currency') ?? og('og:price:currency') ?? 'USD' }
    }
  }

  // Specifications: every row, then the measurements of the piece itself (never the box)
  const rows = extractSpecRows(root, ld, visible)
  if (rows.length) {
    const { measurements, overall } = measurementsFrom(rows)
    product.specs = rows
    if (measurements.length) product.measurements = measurements
    if (!product.dims && overall) { product.dims = overall; product.sources.push('specs') }
    if (!product.materials.length) {
      const mat = rows.find(r => /^(?:primary |main |frame |top )?materials?$|^wood (?:type|species)$/i.test(r.label))
      if (mat) product.materials.push(mat.value)
    }
  }

  if (!product.dims) {
    const specs = pieceLinesOnly(specsText(visible))
    const d = parseDimensions(specs)
    if (d) { product.dims = d; product.sources.push('specs') }
  }
  if (!product.dims) {
    const body = visible.querySelector('body')?.structuredText ?? visible.structuredText
    const d = parseDimensions(pieceLinesOnly(nearDimensionWords(body)))
    // Loose page text must give all three numbers before we call it the size
    if (d?.width && d.depth && d.height) { product.dims = d; product.sources.push('page-text') }
  }
  // Headed sections ("Dimensions & materials"), sizes written into sentences, and the hidden search description
  const bodyText = visible.querySelector('body')?.structuredText ?? visible.structuredText
  const sections = sectionsFromText(bodyText)
  const listed = materialsFromSections(sections)
  if (listed.length) product.materials = [...new Set([...product.materials, ...listed])].slice(0, 15)
  const sectionText = sections.map(s => s.lines.join('\n')).join('\n')
  product.measurements = mergeMeasurements(product.measurements, measurementPhrases(`${metaDescriptions(root)}\n${sectionText}`))

  // A size picked in the link (?length=1_8m, ?size=72): the page's "Length" row is that size, while the listed
  // dimensions are often the smallest one. Use the chosen length.
  applyChosenLength(product, url)

  // Dimension drawings: the numbers some stores only put in a picture
  const diagrams = findDiagrams(root, product.photos.map(src => ({ src })), url)
  if (diagrams.length) product.diagrams = diagrams

  if (!product.materials.length) {
    const m = bodyText.match(/\b(?:material|materials|made (?:of|from))\s*[:\-]?\s*([^\n.]{3,60})/i)
    const value = m?.[1]?.trim()
    // Short and actually naming a material ("Solid acacia wood"), not a sentence about the weather
    if (value && value.split(/\s+/).length <= 8 && MATERIAL_WORD.test(value)) product.materials.push(value)
  }

  if (!product.title) product.title = root.querySelector('title')?.text.trim() ?? ''
  product.photos = uniqueImages(product.photos).slice(0, 12)
  // Category pages, articles and plan blogs aren't one product: say so instead of guessing
  const ogType = root.querySelector('meta[property="og:type"]')?.getAttribute('content') ?? ''
  if (!ld && !product.price && !/product/i.test(ogType)) product.notProduct = true
  return product
}

/** True when the page is a bot wall, not a product page. Real product pages often mention "captcha" in their scripts, so product data wins. */
export function looksLikeChallenge(html: string): boolean {
  if (/application\/ld\+json[^>]*>[^<]*"Product"/i.test(html) || /property=["']og:type["'][^>]*content=["']product/i.test(html)) return false
  return /captcha|are you a robot|access denied|px-captcha|cf-chl|challenge-platform|verify you are human/i.test(html.slice(0, 20000))
}

// ---------------------------------------------------------------- helpers

/** One entry per image file, even when a store serves it from two addresses or sizes (?width=, /cdn/shop/ vs cdn.shopify.com) */
export function uniqueImages(list: string[]): string[] {
  const seen = new Set<string>()
  return list.filter((src) => {
    let name = src
    try { name = new URL(src).pathname.split('/').pop() ?? src } catch {}
    // Shopify adds a random id to re-uploads: 41702-BD12-DIM_3b270815-d403-4dfe-bdb8-b7bf2be10079.jpg
    name = name.toLowerCase().replace(/_[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}(?=\.\w+$)/, '')
    if (seen.has(name)) return false
    seen.add(name)
    return true
  })
}

function findJsonLdProduct(root: HTMLElement): any | undefined {
  for (const s of root.querySelectorAll('script[type="application/ld+json"]')) {
    let data: any
    try { data = JSON.parse(s.rawText.trim()) } catch { continue }
    const found = walk(data)
    if (found) return found
  }
  return undefined
}

function walk(node: any): any | undefined {
  if (!node || typeof node !== 'object') return undefined
  if (Array.isArray(node)) {
    for (const n of node) { const f = walk(n); if (f) return f }
    return undefined
  }
  const t = node['@type']
  const types = Array.isArray(t) ? t : [t]
  if (types.some((x: unknown) => x === 'Product' || x === 'ProductGroup')) {
    // A ProductGroup lists variants in hasVariant; use the first variant for price and images if missing
    if (types.includes('ProductGroup') && Array.isArray(node.hasVariant) && node.hasVariant.length) {
      const v = node.hasVariant[0]
      return { ...v, ...node, offers: node.offers ?? v.offers, image: node.image ?? v.image }
    }
    return node
  }
  return walk(node['@graph']) ?? walk(node.mainEntity)
}

function dimsFromJsonLd(ld: any): ProductDimensions | undefined {
  const q = (v: any): number | undefined => {
    if (v == null) return undefined
    if (typeof v === 'number') return v
    if (typeof v === 'string') return toInches(v.replace(/[^\d./' -]/g, '').trim(), /cm/i.test(v) ? 'cm' : /mm/i.test(v) ? 'mm' : 'in')
    const unit = String(v.unitCode ?? v.unitText ?? 'in').toLowerCase()
    const map: Record<string, string> = { inh: 'in', cmt: 'cm', mmt: 'mm', ft: 'ft', fot: 'ft' }
    return toInches(String(v.value), map[unit] ?? unit)
  }
  const out: ProductDimensions = {}
  const w = q(ld.width), d = q(ld.depth), h = q(ld.height)
  if (w) out.width = { value: w, source: 'listing' }
  if (d) out.depth = { value: d, source: 'listing' }
  if (h) out.height = { value: h, source: 'listing' }
  if ([w, d, h].filter(Boolean).length >= 2) { out.raw = 'Product data (JSON-LD)'; return out }

  // additionalProperty: [{ name: "Overall Dimensions", value: "84\"W x 40\"D x 30\"H" }]
  const props = Array.isArray(ld.additionalProperty) ? ld.additionalProperty : []
  for (const p of props) {
    const name = String(p?.name ?? '')
    if (/dimension|size|overall/i.test(name)) {
      const parsed = parseDimensions(`${p.value ?? ''} ${p.unitText ?? ''}`)
      if (parsed) return parsed
    }
  }
  return undefined
}

function specsText(root: HTMLElement): string {
  const chunks: string[] = []
  for (const el of root.querySelectorAll('table, dl, ul, section, div')) {
    const t = el.structuredText
    if (t.length < 2000 && /dimension|overall|width|depth|height/i.test(t)) chunks.push(t)
  }
  // Smallest blocks first: they are the most specific
  return chunks.sort((a, b) => a.length - b.length).slice(0, 6).join('\n')
}

function nearDimensionWords(body: string): string {
  return body.split('\n').filter(l => /dimension|overall|\bW\b|\bH\b|width|height|depth/i.test(l)).slice(0, 20).join('\n')
}

function images(v: any, base: string): string[] {
  const list = Array.isArray(v) ? v : v ? [v] : []
  return list
    .map((x: any) => (typeof x === 'string' ? x : x?.url ?? x?.contentUrl))
    .filter((x: any): x is string => typeof x === 'string' && x.length > 0)
    .map((x: string) => { try { return new URL(x, base).toString() } catch { return '' } })
    .filter(Boolean)
}

function text(v: unknown): string {
  return typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() : ''
}

/** When the link picks a size and the page states that size's length, the length is the chosen one */
export function applyChosenLength(product: { dims?: ProductDimensions, measurements?: Array<{ label: string, inches?: number, text?: string }> }, url: string) {
  let picked = false
  try { picked = [...new URL(url).searchParams.keys()].some(k => /^(?:length|size|width|option|variant)$/i.test(k)) } catch {}
  if (!picked || !product.dims?.width) return
  const row = product.measurements?.find(m => /^(?:length|table length|size)$/i.test(m.label.trim()) && typeof m.inches === 'number' && m.inches >= 18 && m.inches <= 160)
  if (!row || Math.abs(row.inches! - product.dims.width.value) < 2) return
  product.dims = { ...product.dims, width: { value: Math.round(row.inches! * 10) / 10, source: 'listing' }, raw: `${product.dims.raw ?? ''} (length ${row.text ?? row.inches} for the size in the link)`.trim() }
}
