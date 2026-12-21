import { parse, type HTMLElement } from 'node-html-parser'
import type { Measurement, Product } from '../../shared/types/product'
import { singleInches } from './specs'
import { uniqueImages } from './listing'

/**
 * Everything on a product page that isn't a spec table: headed sections
 * ("Dimensions & materials", "Description"), plain lists under them,
 * sizes written into sentences ("19" seat height"), the store's own
 * product data (Shopify), and dimension diagram images.
 */

const HEADING = /^(?:description|details?|product details|overview|features?|specifications?|specs|dimensions?(?:\s*(?:&|and)\s*materials?)?|measurements?|size|materials?(?:\s*(?:&|and)\s*(?:care|finish))?|construction|assembly(?:\s*(?:&|and)\s*care)?|care|shipping(?:\s*(?:&|and)\s*returns)?|warranty)$/i
const MATERIAL_HEADING = /material|construction/i
const NOT_A_MATERIAL = /\d|:|care|clean|wipe|assembly|ship|return|warranty|do not|avoid|\bwith\b.{20,}/i
/** A list item must name an actual material, so menus ("Leather Seating", "Collections") never count */
export const MATERIAL_WORD = /\b(?:wood|woods|oak|pine|walnut|maple|cherry|ash|birch|beech|teak|acacia|mango|rubberwood|poplar|cedar|bamboo|spruce|eucalyptus|hardwood|softwood|plywood|veneer|mdf|particleboard|particle board|fiberboard|engineered|lumber|board|metal|steel|iron|aluminum|aluminium|brass|bronze|copper|chrome|glass|marble|stone|granite|quartz|concrete|ceramic|rattan|cane|wicker|jute|seagrass|rope|leather|fabric|linen|cotton|wool|polyester|velvet|boucle|upholstery|foam|plastic|acrylic|resin|laminate|lacquer|paint|stain)\b/i

/** Lines grouped under the section heading they sit beneath. */
export function sectionsFromText(text: string): Array<{ heading: string, lines: string[] }> {
  const out: Array<{ heading: string, lines: string[] }> = []
  let current: { heading: string, lines: string[] } | undefined
  for (const raw of text.split('\n')) {
    const line = raw.replace(/\s+/g, ' ').trim()
    if (!line) continue
    if (line.length <= 40 && HEADING.test(line.replace(/[:]$/, ''))) {
      current = { heading: line.replace(/[:]$/, ''), lines: [] }
      out.push(current)
    } else if (current && current.lines.length < 60) {
      current.lines.push(line)
    }
  }
  return out
}

/** Short list items under a Materials heading: "Engineered Wood", "Rattan", "Foam". */
export function materialsFromSections(sections: Array<{ heading: string, lines: string[] }>): string[] {
  const found: string[] = []
  for (const s of sections) {
    if (!MATERIAL_HEADING.test(s.heading)) continue
    for (const l of s.lines) {
      const item = l.replace(/^[•\-–*·]\s*/, '').trim()
      if (item.length >= 2 && item.length <= 40 && !NOT_A_MATERIAL.test(item) && MATERIAL_WORD.test(item)) found.push(item)
      else if (found.length) break // the list ended
    }
  }
  return [...new Set(found)].slice(0, 15)
}

const PART = '(?:seat|arm|back|table|top|leg|shelf|drawer|overall|interior|inside|cushion|tabletop|apron|base|frame|opening)?'
const DIM = '(?:height|width|depth|length|thickness|clearance|diameter)'
/** Sizes written into sentences: '19" seat height', 'seat height of 19 in', '72-inch length' */
export function measurementPhrases(text: string): Measurement[] {
  const out: Measurement[] = []
  const t = text.replace(/[”″]/g, '"').replace(/''/g, '"')
  const before = new RegExp(`(\\d+(?:\\.\\d+)?(?:\\s+\\d+/\\d+)?)\\s*(?:"|-?\\s?inch(?:es)?|in\\.?)\\s+((?:${PART}\\s+)?${DIM})\\b`, 'gi')
  const after = new RegExp(`\\b((?:${PART}\\s+)?${DIM})(?:\\s*:|\\s+(?:of|is))\\s*(\\d+(?:\\.\\d+)?(?:\\s+\\d+/\\d+)?)\\s*(?:"|inch(?:es)?|in\\b\\.?)`, 'gi')
  for (const m of t.matchAll(before)) push(m[2]!, `${m[1]}"`)
  for (const m of t.matchAll(after)) push(m[1]!, `${m[2]}"`)
  return out

  function push(label: string, value: string) {
    const inches = singleInches(value)
    const l = label.trim().replace(/\s+/g, ' ')
    if (inches == null || out.some(o => o.label.toLowerCase() === l.toLowerCase())) return
    out.push({ label: l[0]!.toUpperCase() + l.slice(1), inches, text: value })
  }
}

/** Store descriptions that search results show ("19" seat height dining chair"). */
export function metaDescriptions(root: HTMLElement): string {
  const pick = (sel: string) => root.querySelector(sel)?.getAttribute('content') ?? ''
  return [pick('meta[name="description"]'), pick('meta[property="og:description"]'), pick('meta[name="twitter:description"]')].filter(Boolean).join('\n')
}

// ---------------------------------------------------------------- diagrams

const DIAGRAM_NAME = /(?:^|[-_ ./])(?:dim|dims|dimension|dimensions|measure|measurements?|size[-_ ]?(?:chart|guide)|specs?)(?:[-_ .]|$)/i

/** Images that look like dimension drawings, from file names, alt text, or their place under a Dimensions heading. */
export function findDiagrams(root: HTMLElement, candidates: Array<{ src: string, alt?: string }>, base: string): string[] {
  const found: string[] = []
  const add = (src: string | undefined) => {
    if (!src) return
    let url: string
    try { url = new URL(src.startsWith('//') ? `https:${src}` : src, base).toString() } catch { return }
    found.push(url)
  }
  const fileName = (src: string) => { try { return decodeURIComponent(new URL(src, base).pathname.split('/').pop() ?? '') } catch { return src } }

  for (const c of candidates) {
    if (DIAGRAM_NAME.test(fileName(c.src)) || /dimension|measurement|size chart/i.test(c.alt ?? '')) add(c.src)
  }
  for (const img of root.querySelectorAll('img')) {
    const src = img.getAttribute('src') || img.getAttribute('data-src') || img.getAttribute('srcset')?.split(/[ ,]/)[0]
    if (!src) continue
    const alt = img.getAttribute('alt') ?? ''
    if (DIAGRAM_NAME.test(fileName(src)) || /dimension|measurement|size chart/i.test(alt)) { add(src); continue }
    // An image sitting inside a "Dimensions" section
    let el: HTMLElement | null = img.parentNode
    for (let i = 0; el && i < 4; i++, el = el.parentNode) {
      const heading = el.querySelector('h2, h3, h4, h5, strong, summary, button')?.text.trim() ?? ''
      if (/^dimensions?\b|measurements?/i.test(heading) && heading.length < 40) { add(src); break }
    }
  }
  return uniqueImages(found).slice(0, 3)
}

// ---------------------------------------------------------------- Shopify

export function isShopify(html: string): boolean {
  return /cdn\.shopify\.com|Shopify\.shop\s*=|shopify-section/i.test(html.slice(0, 400_000))
}

/** https://store.com/products/handle?x -> https://store.com/products/handle.js */
export function shopifyProductUrl(url: string): string | undefined {
  try {
    const u = new URL(url)
    const m = /^(.*\/products\/[^/]+?)(?:\.js|\.json)?\/?$/.exec(u.pathname)
    return m ? `${u.origin}${m[1]}.js` : undefined
  } catch { return undefined }
}

/** Merge the store's own product data (Shopify /products/handle.js) into what we read from the page. */
export function mergeShopify(product: Product, data: any, findDiagramsIn: (candidates: Array<{ src: string, alt?: string }>) => string[]): Product {
  if (!data || typeof data !== 'object') return product
  if (!product.title && typeof data.title === 'string') product.title = data.title
  if (!product.brand && typeof data.vendor === 'string') product.brand = data.vendor
  if (!product.price && Number.isFinite(Number(data.price)) && Number(data.price) > 0) {
    product.price = { amount: Number(data.price) / 100, currency: 'USD' }
  }
  const media: Array<{ src: string, alt?: string }> = []
  for (const m of Array.isArray(data.media) ? data.media : []) if (typeof m?.src === 'string') media.push({ src: m.src, alt: m.alt ?? undefined })
  for (const src of Array.isArray(data.images) ? data.images : []) if (typeof src === 'string') media.push({ src })
  const abs = (s: string) => (s.startsWith('//') ? `https:${s}` : s)
  product.photos = uniqueImages([...product.photos, ...media.map(m => abs(m.src))]).slice(0, 12)
  const diagrams = [...(product.diagrams ?? [])]
  for (const d of findDiagramsIn(media.map(m => ({ ...m, src: abs(m.src) })))) {
    diagrams.push(d)
  }
  if (diagrams.length) product.diagrams = uniqueImages(diagrams).slice(0, 3)

  if (typeof data.description === 'string' && data.description) {
    const desc = parse(data.description)
    const text = desc.structuredText
    const sections = sectionsFromText(text)
    const mats = materialsFromSections(sections)
    // A bare list of materials in the description, with no heading
    const bare = mats.length ? mats : desc.querySelectorAll('li').map(li => li.text.trim()).filter(t => /^(?:mdf|metal|steel|iron|aluminum|plywood|particleboard|veneer|[a-z]+ veneer|solid [a-z]+|[a-z]+wood|rattan|cane|wicker|fabric|upholstery fabric|foam|glass|marble|leather)$/i.test(t))
    // The store's own list is more specific ("Rubberwood", "Oak Veneer") than the page's ("Solid Wood", "Veneer")
    if (bare.length) product.materials = [...new Set(bare)].slice(0, 15)
    const phrases = measurementPhrases(text)
    product.measurements = mergeMeasurements(product.measurements, phrases)
    if (!product.sources.includes('store-data')) product.sources.push('store-data')
  }
  return product
}

export function mergeMeasurements(a: Measurement[] | undefined, b: Measurement[]): Measurement[] | undefined {
  const out = [...(a ?? [])]
  for (const m of b) if (!out.some(o => o.label.toLowerCase() === m.label.toLowerCase())) out.push(m)
  return out.length ? out.slice(0, 40) : undefined
}
