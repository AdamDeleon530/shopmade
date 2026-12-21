import type Anthropic from '@anthropic-ai/sdk'
import type { DiagramCheck, DiagramMeasurement, DiagramPiece, DiagramQuestion, DiagramReading } from '../../shared/types/diagram'
import type { LoadedImage } from './safeFetch'

const RULES = `You are reading a furniture store's dimension drawing so a woodworker can build the piece.

For each piece drawn (a set can show a table, a chair, a leaf...):
- Transcribe EVERY number exactly as printed, converted to inches if it is in another unit.
- Work out what each number measures from where its dimension line starts and ends and which way it runs: overall length, top width, height, seat height, leaf length, leg spacing at the floor, top thickness, clearance under the apron, and so on.
- If a line could reasonably mean two different things, set certain to false and give both readings in alternatives. Do not pick one.
- Give the overall size of each piece when the drawing shows it. Width is the long side seen from the front, depth front to back, height floor to top. For pieces that change size (extension leaves), give the overall for the smallest setup and say so in note.
- List "sums": places where smaller numbers should add up to a bigger one (for example leaf + top + leaf = extended length). Only list sums the drawing clearly implies. Use the exact labels you gave the measurements.
Never invent a number that is not printed.`

const measurement = {
  type: 'object',
  properties: {
    label: { type: 'string' },
    inches: { type: 'number' },
    what: { type: 'string', enum: ['length', 'width', 'depth', 'height', 'thickness', 'spacing', 'clearance', 'other'] },
    certain: { type: 'boolean' },
    alternatives: { type: 'array', items: { type: 'string' } }
  },
  required: ['label', 'inches', 'what', 'certain']
} as const

const tool: Anthropic.Tool = {
  name: 'record_diagram',
  description: 'Record every measurement printed on the drawing.',
  input_schema: {
    type: 'object',
    properties: {
      pieces: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            name: { type: 'string' },
            measurements: { type: 'array', items: measurement },
            overall: { type: 'object', properties: { width: { type: 'number' }, depth: { type: 'number' }, height: { type: 'number' } } },
            note: { type: 'string' }
          },
          required: ['name', 'measurements']
        }
      },
      sums: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            piece: { type: 'string' },
            whole: { type: 'string', description: 'label of the bigger measurement' },
            parts: { type: 'array', items: { type: 'object', properties: { label: { type: 'string' }, times: { type: 'integer', minimum: 1 } }, required: ['label', 'times'] } }
          },
          required: ['piece', 'whole', 'parts']
        }
      },
      isDimensionDrawing: { type: 'boolean', description: 'false if this image has no printed measurements' }
    },
    required: ['pieces', 'isDimensionDrawing']
  }
}

export async function readDiagram(client: Anthropic, model: string, image: LoadedImage, imageUrl: string, context: string): Promise<DiagramReading> {
  const msg = await client.messages.create({
    model,
    max_tokens: 3000,
    system: RULES,
    tools: [tool],
    tool_choice: { type: 'tool', name: tool.name },
    messages: [{
      role: 'user',
      content: [
        { type: 'image', source: { type: 'base64', media_type: image.mediaType, data: image.data } },
        { type: 'text', text: `${context}\nRead this drawing and record it with the tool.` }
      ]
    }]
  })
  const block = msg.content.find(b => b.type === 'tool_use')
  if (!block || block.type !== 'tool_use') throw new Error('Model did not record the diagram')
  return finishReading(block.input, imageUrl)
}

// ---------------------------------------------------------------- pure, tested

const str = (v: unknown, max = 120) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '')
const inch = (v: unknown) => { const n = Number(v); return Number.isFinite(n) && n > 0 && n <= 600 ? Math.round(n * 100) / 100 : undefined }
const WHAT = new Set(['length', 'width', 'depth', 'height', 'thickness', 'spacing', 'clearance', 'other'])
const fmt = (n: number) => String(Math.round(n * 100) / 100)

/** Clean the model's answer, check its sums ourselves, and turn unsure readings into questions. */
export function finishReading(input: any, image: string): DiagramReading {
  if (input?.isDimensionDrawing === false) return { image, pieces: [], checks: [], questions: [] }

  const pieces: DiagramPiece[] = []
  for (const p of Array.isArray(input?.pieces) ? input.pieces : []) {
    const name = str(p?.name, 60)
    if (!name) continue
    const measurements: DiagramMeasurement[] = []
    for (const m of Array.isArray(p?.measurements) ? p.measurements : []) {
      const label = str(m?.label, 80), inches = inch(m?.inches)
      if (!label || inches == null) continue
      const alternatives = (Array.isArray(m?.alternatives) ? m.alternatives : []).map((a: unknown) => str(a, 80)).filter(Boolean).slice(0, 3)
      const certain = m?.certain !== false || alternatives.length < 2
      measurements.push({ label, inches, what: WHAT.has(m?.what) ? m.what : 'other', certain, ...(certain ? {} : { alternatives }) })
    }
    if (!measurements.length) continue
    const o = p?.overall ?? {}
    const overall = { width: inch(o.width), depth: inch(o.depth), height: inch(o.height) }
    pieces.push({ name, measurements: measurements.slice(0, 30), ...(overall.width || overall.depth || overall.height ? { overall } : {}), ...(str(p?.note) ? { note: str(p.note) } : {}) })
  }

  const checks: DiagramCheck[] = []
  for (const s of Array.isArray(input?.sums) ? input.sums : []) {
    const piece = pieces.find(p => p.name.toLowerCase() === str(s?.piece).toLowerCase()) ?? pieces[0]
    if (!piece) continue
    const find = (label: unknown) => piece.measurements.find(m => m.label.toLowerCase() === str(label).toLowerCase())
    const whole = find(s?.whole)
    const parts = (Array.isArray(s?.parts) ? s.parts : []).map((x: any) => ({ m: find(x?.label), times: Math.max(1, Math.min(8, Math.round(Number(x?.times) || 1))) }))
    if (!whole || !parts.length || (parts.length === 1 && parts[0].times === 1) || parts.some((x: any) => !x.m)) continue
    const added = parts.reduce((t: number, x: any) => t + x.m.inches * x.times, 0)
    const math = `${parts.map((x: any) => (x.times > 1 ? `${x.times} × ${fmt(x.m.inches)}` : fmt(x.m.inches))).join(' + ')} = ${fmt(added)}`
    checks.push({ piece: piece.name, whole: whole.label, printed: whole.inches, added: Math.round(added * 100) / 100, ok: Math.abs(added - whole.inches) <= 0.125, math })
  }

  const questions: DiagramQuestion[] = []
  for (const p of pieces) {
    for (const m of p.measurements) {
      if (m.certain || !m.alternatives) continue
      questions.push({
        id: `d${questions.length + 1}`,
        piece: p.name,
        question: `On the ${p.name.toLowerCase()} drawing, what does the ${fmt(m.inches)}" line measure?`,
        options: m.alternatives,
        why: 'The drawing could mean either. Check the store photo, or measure the real piece if you can.'
      })
    }
  }
  return { image, pieces, checks, questions: questions.slice(0, 8) }
}

/** Shopify's image CDN can resize on the fly; ask for a size the model reads well. */
export function diagramFetchUrl(src: string): string {
  try {
    const u = new URL(src)
    if (u.hostname === 'cdn.shopify.com') u.searchParams.set('width', '1600')
    return u.toString()
  } catch { return src }
}

/** Cache key: the image without its version query, so ?v=1 and ?v=2 share a reading. */
export const diagramKey = (src: string) => src.split('?')[0]!.replace(/^http:/, 'https:')
