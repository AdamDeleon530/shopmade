import { inArray } from 'drizzle-orm'
import type { DiagramReading } from '#shared/types/diagram'
import type { Product, ProductDimensions } from '#shared/types/product'
import { diagramKey } from './diagramReader'

/** Drawings already read for this product (never starts a new read). */
export async function cachedDrawings(product: Product): Promise<DiagramReading[]> {
  const keys = (product.diagrams ?? []).slice(0, 2).map(diagramKey)
  if (!keys.length) return []
  try {
    const rows = await useDb().select({ result: schema.diagramReads.result }).from(schema.diagramReads).where(inArray(schema.diagramReads.imageKey, keys))
    return rows.map(r => r.result).filter(r => r.pieces.length > 0)
  } catch {
    return []
  }
}

/** A size the customer took from the store's drawing counts as the store's number. */
export function sizeFromDrawing(size: unknown, piece: unknown): ProductDimensions | undefined {
  const d = mergeDims(undefined, size as any)
  if (!d) return undefined
  for (const k of ['width', 'depth', 'height'] as const) d[k] = { value: d[k]!.value, source: 'listing' }
  d.raw = `Store drawing${typeof piece === 'string' && piece ? `: ${piece.slice(0, 60)}` : ''}`
  return d
}

/** "Seat height: 19 in" lines for the photo readers, for the chosen piece (or all pieces) */
export function drawingLines(readings: DiagramReading[], piece?: string): string[] {
  const pieces = readings.flatMap(r => r.pieces)
  const chosen = pieces.filter(p => !piece || p.name === piece)
  // Every number the drawing gives, with what it measures, so the design can be built to it; unsure readings are marked
  return (chosen.length ? chosen : pieces).flatMap(p => p.measurements.map((m) => {
    const label = m.label.replace(/^[\d./]+\s*["”]?\s*/, '').trim()
    const what = m.what && m.what !== 'other' && !label.toLowerCase().includes(m.what) ? m.what : ''
    const desc = [what, label].filter(Boolean).join(' ') || 'measurement'
    const alt = !m.certain && m.alternatives?.length ? `; could be: ${m.alternatives.slice(0, 3).join(' / ')}` : ''
    return `${pieces.length > 1 ? `${p.name}, ` : ''}${desc[0]!.toUpperCase()}${desc.slice(1)}: ${m.inches} in (store drawing${m.certain ? '' : ', read less clearly'}${alt})`
  })).slice(0, 40)
}

/** The drawing's measurements as data, for code that applies store numbers to a design */
export function drawingMeasures(readings: DiagramReading[], piece?: string) {
  const pieces = readings.flatMap(r => r.pieces)
  const chosen = pieces.filter(p => !piece || p.name === piece)
  return (chosen.length ? chosen : pieces).flatMap(p => p.measurements.map(m => ({ ...m, piece: p.name })))
}
