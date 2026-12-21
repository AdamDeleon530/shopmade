import type { ProductDimensions } from '../types/product'

/**
 * Read overall width, depth and height (in inches) from listing text such as:
 *   84"W x 40"D x 30"H
 *   Overall: 84 x 40 x 30 in
 *   Width: 84 in, Depth: 40 in, Height: 30 in
 *   213 x 102 x 76 cm
 *   7' x 3'4" x 30"
 * Returns undefined when nothing trustworthy is found.
 */
export function parseDimensions(text: string): ProductDimensions | undefined {
  if (!text) return undefined
  // Inch marks come as " ″ “ ” or two apostrophes ('') depending on the store
  const t = text.replace(/''/g, '"').replace(/[″”“]/g, '"').replace(/[′’‘]/g, "'").replace(/×/g, 'x').replace(/\s+/g, ' ')

  // 1) Labeled values anywhere: "Width: 84 in", "W 84"", "84" W"
  const labeled = readLabeled(t)
  if (labeled) return labeled

  // 2) Three numbers in a row: "84 x 40 x 30 in", "213 x 102 x 76 cm", with optional W/D/H tags
  const num = String.raw`(\d+(?:\.\d+)?(?:\s*-\s*\d+\/\d+|\s+\d+\/\d+)?|\d+'\s*\d*(?:\.\d+)?"?)`
  const tag = String.raw`\s*"?\s*([WDHL])?\.?`
  const re = new RegExp(`${num}${tag}\\s*x\\s*${num}${tag}\\s*x\\s*${num}${tag}\\s*(in(?:ches)?\\b|"|cm\\b|mm\\b|ft\\b)?`, 'i')
  const m = t.match(re)
  if (!m) return undefined
  const unit = (m[7] || (t.slice(m.index! + m[0].length, m.index! + m[0].length + 6).match(/^\s*(in|cm|mm)/i)?.[1]) || 'in').toLowerCase()
  const vals = [m[1], m[3], m[5]].map(v => toInches(v!, unit))
  if (vals.some(v => v === undefined || v <= 0 || v > 400)) return undefined
  let tags = [m[2], m[4], m[6]].map(x => x?.toUpperCase())
  // "20 L x 17.7 W x 24 H": with both L and W, L is the long side and W is front to back
  if (tags.includes('L') && tags.includes('W') && !tags.includes('D')) tags = tags.map(g => (g === 'W' ? 'D' : g))
  const out: ProductDimensions = { raw: m[0].trim() }
  if (tags.every(Boolean)) {
    tags.forEach((g, i) => assign(out, g!, vals[i]!))
  } else {
    // Unlabeled: furniture listings almost always use W x D x H
    out.width = { value: vals[0]!, source: 'listing' }
    out.depth = { value: vals[1]!, source: 'listing' }
    out.height = { value: vals[2]!, source: 'listing' }
    out.orderAssumed = true
  }
  return out
}

function readLabeled(t: string): ProductDimensions | undefined {
  const out: ProductDimensions = {}
  const found: string[] = []
  const words: Record<string, string> = { width: 'W', length: 'L', depth: 'D', height: 'H', w: 'W', l: 'L', d: 'D', h: 'H' }
  // "Width: 84 in" / "Overall Width 84"" / "W: 84""
  // The letter can touch the number: Castlery writes W55.1" x D29.5" x H15.7"
  const re = /\b(?:overall\s+|total\s+|product\s+)?(width|length|depth|height|[wldh])(?:\b|(?=\d))\s*[:=]?\s*(\d+(?:\.\d+)?(?:\s+\d+\/\d+)?)\s*(in(?:ches)?\b|"|cm\b|mm\b)?/gi
  for (const m of t.matchAll(re)) {
    const key = words[m[1]!.toLowerCase()]!
    const v = toInches(m[2]!, (m[3] || 'in').toLowerCase())
    if (v === undefined || v <= 0 || v > 400) continue
    if (assign(out, key, v)) found.push(m[0])
  }
  const count = [out.width, out.depth, out.height].filter(Boolean).length
  if (count >= 2) {
    out.raw = found.join(', ')
    return out
  }
  return undefined
}

function assign(out: ProductDimensions, tag: string, value: number): boolean {
  const d = { value, source: 'listing' as const }
  if ((tag === 'W' || tag === 'L') && !out.width) { out.width = d; return true }
  if (tag === 'D' && !out.depth) { out.depth = d; return true }
  if (tag === 'H' && !out.height) { out.height = d; return true }
  return false
}

/** "84" "84.5" "84 1/2" "84-1/2" "7'" "7' 4" -> inches */
export function toInches(v: string, unit = 'in'): number | undefined {
  const s = v.trim()
  const ft = s.match(/^(\d+(?:\.\d+)?)'\s*(\d+(?:\.\d+)?)?"?$/)
  if (ft) return round(Number(ft[1]) * 12 + (ft[2] ? Number(ft[2]) : 0))
  const frac = s.match(/^(\d+)(?:\s*-\s*|\s+)(\d+)\/(\d+)$/)
  const n = frac ? Number(frac[1]) + Number(frac[2]) / Number(frac[3]) : Number(s)
  if (!Number.isFinite(n)) return undefined
  if (unit.startsWith('cm')) return round(n / 2.54)
  if (unit.startsWith('mm')) return round(n / 25.4)
  if (unit.startsWith('ft')) return round(n * 12)
  return round(n)
}

const round = (n: number) => Math.round(n * 16) / 16
