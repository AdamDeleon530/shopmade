import type { HTMLElement } from 'node-html-parser'
import type { Measurement, ProductDimensions, SpecRow } from '../../shared/types/product'
import { parseDimensions, toInches } from '../../shared/utils/parseDimensions'

/**
 * Specifications reader. Stores hide the useful numbers (seat height, top thickness,
 * leg size, clearance) in spec tables, accordions and embedded JSON. Collect every
 * label/value pair, then pull out the measurements.
 */

const SECTION = /spec|dimension|measure|detail|size|feature|overview|product[-_ ]?info|attributes?/i
const NOT_THE_PIECE = /package|packag|box|carton|shipping|ship |shipment|parcel|freight/i
const WEIGHT = /weight|lbs?\b|pounds?|\bkg\b|kilogram|capacity|load/i
const MEASURE_WORD = /dimension|width|wide|depth|deep|height|high|tall|length|long|thick|diameter|clearance|seat|arm|leg|top|shelf|drawer|opening|overhang|apron|backrest|interior|inside|cushion|base|frame/i
const OVERALL = /^(?:overall|product|item|assembled|outside|exterior|general)?\s*(?:dimensions?|size|measurements?)(?:\s*\((?:overall|assembled|in\.?|inches|cm)\))?$|overall|assembled (?:dimensions|size)/i
/** Parts of the piece, never its overall size */
const INSIDE = /interior|inside|drawer|cabinet|compartment|opening|clearance|shelf|seat|cushion|arm|back(?:rest)?|leg|top thickness|storage/i

const clean = (s: string) => s.replace(/\s+/g, ' ').replace(/\s*:\s*$/, '').trim()
const norm = (s: string) => clean(s).toLowerCase()

/** True when an element sits under a Packaging / Shipping / Box heading. */
function inPackageSection(el: HTMLElement): boolean {
  let node: HTMLElement | null = el
  for (let i = 0; node && i < 6; i++, node = node.parentNode) {
    const own = node.querySelector('h1, h2, h3, h4, h5, h6, summary, button, strong')?.text.trim() ?? ''
    if (own && own.length < 50 && NOT_THE_PIECE.test(own)) return true
    let prev = node.previousElementSibling
    for (let j = 0; prev && j < 2; j++, prev = prev.previousElementSibling) {
      const t = prev.text.trim()
      if (t.length < 50 && NOT_THE_PIECE.test(t)) return true
      if (t.length < 50 && /^(?:measurements?|dimensions?|product (?:size|dimensions)|specifications?|details?)$/i.test(t)) return false
    }
  }
  return false
}

/** Every label/value pair we can find, most trustworthy sources first, de-duplicated by label. */
export function extractSpecRows(root: HTMLElement, ld?: any, visible: HTMLElement = root): SpecRow[] {
  const rows: SpecRow[] = []
  const seen = new Set<string>()
  const add = (label: unknown, value: unknown) => {
    const l = clean(String(label ?? '')), v = clean(String(value ?? ''))
    if (!l || !v || l.length > 80 || v.length > 200 || l.toLowerCase() === v.toLowerCase()) return
    const key = norm(l)
    if (seen.has(key)) return
    seen.add(key)
    rows.push({ label: l, value: v })
  }

  // 1. Product data the store publishes for search engines
  for (const p of Array.isArray(ld?.additionalProperty) ? ld.additionalProperty : []) {
    add(p?.name, [p?.value, p?.unitText].filter(Boolean).join(' '))
  }

  // 2. Tables: <th>label</th><td>value</td> or two <td>s
  for (const tr of visible.querySelectorAll('table tr')) {
    const cells = tr.querySelectorAll('th, td')
    if (cells.length === 2 && !inPackageSection(tr)) add(cells[0]!.text, cells[1]!.text)
  }

  // 3. Definition lists
  for (const dl of visible.querySelectorAll('dl')) {
    if (inPackageSection(dl)) continue
    const kids = dl.querySelectorAll('dt, dd')
    for (let i = 0; i < kids.length - 1; i++) {
      if (kids[i]!.rawTagName.toLowerCase() === 'dt' && kids[i + 1]!.rawTagName.toLowerCase() === 'dd') add(kids[i]!.text, kids[i + 1]!.text)
    }
  }

  // 3b. Label and value in sibling boxes with no colon: <div><span>General Dimensions</span></div><div>30"H x 71"W x 18"D</div>
  for (const el of visible.querySelectorAll('div, li, section')) {
    const kids = el.childNodes.filter(n => n.nodeType === 1) as HTMLElement[]
    if (kids.length !== 2) continue
    const label = kids[0]!.text.replace(/\s+/g, ' ').trim()
    if (!label || label.length > 40 || /\d/.test(label) || !(MEASURE_WORD.test(label) || /^(?:materials?|wood (?:type|species)|finish)$/i.test(label))) continue
    const value = (kids[1]!.structuredText.split('\n').find(l => l.trim()) ?? '').trim()
    // The value is a plain value, not another "Label: value" line, and never a box or shipping size
    if (value && value.length <= 80 && !value.includes(':') && !NOT_THE_PIECE.test(value) && (/\d/.test(value) || /material/i.test(label)) && !inPackageSection(el)) add(label, value)
  }

  // 4. "Label: value" lines inside specification / dimension / details sections (accordions, bullet lists)
  for (const el of visible.querySelectorAll('section, div, ul, details, article')) {
    const id = `${el.getAttribute('id') ?? ''} ${el.getAttribute('class') ?? ''} ${el.getAttribute('aria-label') ?? ''} ${el.getAttribute('data-testid') ?? ''}`
    const heading = el.querySelector('h1, h2, h3, h4, h5, summary, button')?.text ?? ''
    if (!SECTION.test(id) && !SECTION.test(heading)) continue
    const t = el.structuredText
    if (t.length > 6000 || inPackageSection(el)) continue
    let skipping = false
    for (const line of t.split('\n')) {
      const m = /^\s*([A-Za-z][^:]{1,60}):\s*(.+)$/.exec(line)
      if (!m) {
        // A short heading line inside the section: "Packaging" starts a run we skip, anything else ends it
        const h = line.trim()
        if (h && h.length <= 40 && !/\d/.test(h)) skipping = NOT_THE_PIECE.test(h)
        continue
      }
      if (!skipping) add(m[1], m[2])
    }
  }

  // 5. JSON some stores embed for their own scripts (Next.js data, Shopify product JSON, etc.)
  for (const s of root.querySelectorAll('script[type="application/json"], script#__NEXT_DATA__')) {
    const raw = s.rawText
    if (raw.length > 2_000_000) continue
    try { collectJsonPairs(JSON.parse(raw), add) } catch { /* not JSON */ }
  }

  return rows.slice(0, 120)
}

/** Walk embedded JSON for { name|label|key, value } style pairs that look like specifications. */
function collectJsonPairs(node: unknown, add: (l: unknown, v: unknown) => void, depth = 0, budget = { n: 0 }) {
  if (!node || typeof node !== 'object' || depth > 14 || budget.n > 20000) return
  budget.n++
  if (Array.isArray(node)) { for (const x of node) collectJsonPairs(x, add, depth + 1, budget); return }
  const o = node as Record<string, unknown>
  const label = o.name ?? o.label ?? o.key ?? o.title ?? o.displayName ?? o.attributeName
  const value = o.value ?? o.displayValue ?? o.values ?? o.text ?? o.attributeValue
  if (typeof label === 'string' && (typeof value === 'string' || typeof value === 'number' || Array.isArray(value)) && (MEASURE_WORD.test(label) || /material|finish|wood|assembly/i.test(label))) {
    add(label, Array.isArray(value) ? value.filter(v => typeof v === 'string' || typeof v === 'number').join(', ') : value)
  }
  for (const v of Object.values(o)) collectJsonPairs(v, add, depth + 1, budget)
}

/** Unit written in the label, e.g. "Seat Height (in.)" or "Width (cm)" */
function labelUnit(label: string): string | undefined {
  const m = /\((in|inch|inches|in\.|cm|mm|ft|feet)\.?\)/i.exec(label)
  if (!m) return undefined
  const u = m[1]!.toLowerCase()
  return u.startsWith('c') ? 'cm' : u.startsWith('m') ? 'mm' : u.startsWith('f') ? 'ft' : 'in'
}

/** "18 in", "18\"", "1.5''", "45.7 cm", "7' 4\"", "18 1/2 inches" -> inches; undefined when no unit can be found */
export function singleInches(value: string, fallbackUnit?: string): number | undefined {
  const v = value.replace(/[”″]/g, '"').replace(/[’′]/g, "'").replace(/''/g, '"')
  const feet = /(\d+(?:\.\d+)?)\s*'\s*(\d+(?:\.\d+)?)?\s*"?/.exec(v)
  if (feet && /'/.test(v)) return toInches(`${feet[1]}'${feet[2] ? ` ${feet[2]}"` : ''}`)
  const m = /(\d+(?:\.\d+)?(?:(?:\s*-\s*|\s+)\d+\/\d+)?)\s*(inches|inch|in\b|in\.|"|cm|mm|ft|feet)?/i.exec(v)
  if (!m) return undefined
  const raw = (m[2] ?? '').toLowerCase()
  const unit = raw ? (raw.startsWith('c') ? 'cm' : raw.startsWith('m') ? 'mm' : raw.startsWith('f') ? 'ft' : 'in') : fallbackUnit
  if (!unit) return undefined
  const n = toInches(m[1]!, unit)
  return n && n > 0 && n <= 400 ? n : undefined
}

/** Measurements of the piece itself (no package sizes, no weights), plus the overall size if a row gives it. */
export function measurementsFrom(rows: SpecRow[]): { measurements: Measurement[], overall?: ProductDimensions } {
  const measurements: Measurement[] = []
  let overall: ProductDimensions | undefined
  const sep: Partial<Record<'width' | 'depth' | 'height', number>> = {}
  const unlabeled: Array<{ dims: ProductDimensions, volume: number }> = []
  let firstKeyLabel: string | undefined

  for (const r of rows) {
    const both = `${r.label} ${r.value}`
    if (NOT_THE_PIECE.test(r.label) || NOT_THE_PIECE.test(r.value) || (WEIGHT.test(r.label) && !MEASURE_WORD.test(r.label))) continue
    if (!MEASURE_WORD.test(r.label) && !/\d\s*(?:"|in\b|inch|cm|mm)/i.test(r.value)) continue

    // A full W x D x H in one row
    const triple = parseDimensions(r.value) ?? (labelUnit(r.label) ? parseDimensions(`${r.value} ${labelUnit(r.label)}`) : undefined)
    if (triple && [triple.width, triple.depth, triple.height].filter(Boolean).length >= 2) {
      measurements.push({ label: r.label, text: r.value })
      const full = triple.width && triple.depth && triple.height
      if (!overall && full && OVERALL.test(r.label.trim()) && !INSIDE.test(r.label)) overall = { ...triple, raw: `${r.label}: ${r.value}` }
      else if (full && !INSIDE.test(r.label)) unlabeled.push({ dims: { ...triple, raw: `${r.label}: ${r.value}` }, volume: triple.width!.value * triple.depth!.value * triple.height!.value })
      continue
    }
    const inches = singleInches(r.value, labelUnit(r.label))
    if (inches == null || WEIGHT.test(both) && !/(?:"|in\b|inch|cm|mm)/i.test(r.value)) continue
    measurements.push({ label: r.label, inches, text: r.value })

    // Separate overall rows: "Width: 84 in", "Overall Depth: 40 in"
    const l = norm(r.label).replace(/\(.*\)/, '').trim()
    // "Width", "Overall Depth", and for sets the main piece: "Table width", "Table min. length"
    const plain = /^(?:overall |product |item |assembled |table |desk |bench |cabinet |bookcase |dresser |sideboard |console )?(?:min\.? )?(width|depth|height|length)$/.exec(l)
    if (plain && !/max\.?/.test(l)) {
      const key = plain[1] === 'length' ? 'width' : plain[1] as 'width' | 'depth' | 'height'
      // With both length and width rows, width means front to back
      if (plain[1] === 'width' && sep.width != null && /length/.test(firstKeyLabel ?? '')) sep.depth ??= inches
      else if (sep[key] == null) { sep[key] = inches; if (key === 'width') firstKeyLabel = l }
      else if (plain[1] === 'width' && sep.depth == null) sep.depth = inches
    }
  }

  // No row says "overall": the biggest full size on the page is the piece (parts are always smaller)
  if (!overall && unlabeled.length) overall = unlabeled.sort((a, b) => b.volume - a.volume)[0]!.dims

  // A plan needs all three; two separate rows aren't enough
  if (!overall && sep.width && sep.depth && sep.height) {
    overall = {
      width: { value: sep.width, source: 'listing' },
      depth: { value: sep.depth, source: 'listing' },
      height: { value: sep.height, source: 'listing' },
      raw: 'Separate width, depth and height rows'
    }
  }
  return { measurements: measurements.slice(0, 40), overall }
}

/** Lines of page text that mention sizes, without box or shipping sizes. */
export function pieceLinesOnly(text: string): string {
  return text.split('\n').filter(l => !NOT_THE_PIECE.test(l) && !/interior|inside|drawer|cabinet|compartment|opening/i.test(l)).join('\n')
}
