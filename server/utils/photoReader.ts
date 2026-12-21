import type Anthropic from '@anthropic-ai/sdk'
import type { Confidence, OpenQuestion, PartReading, PhotoReading } from '../../shared/types/photoCheck'
import type { LoadedImage } from './safeFetch'

/** What we already know before looking: never ask the model to guess sizes. */
export interface ReadingContext {
  title?: string
  store?: string
  /** "84 x 40 x 30 in (W x D x H), from the listing" */
  sizeLine?: string
  /** "standard 48-quart cooler, 23 x 13 x 14 in" */
  sizingObject?: string
  materials?: string[]
  /** Detail measurements from the store's specifications: "Seat Height: 18.5 in" */
  measurements?: string[]
}

// ---------- Prompts ----------

const READER_RULES = `You are checking product photos so a woodworker can build a faithful copy of the piece.

Describe only what the photos show. Rules:
- Never add a part you cannot see. A builder may want extra stretchers or braces; list those under "upgrades", never under "parts".
- For every part, say how it is SHAPED and BUILT, not just what it is. Legs in particular: solid square post, turned, tapered, or L-shaped from two boards joined along an edge? Look for end grain, seams, glue lines, reveals and shadow lines at the corners and tops.
- Count each kind of part carefully and say which photo numbers show it.
- When the photos cannot settle something that changes how it is built (hidden joinery, solid vs. built-up, a back panel you can't see), put it in "unknowns" with 2 to 4 short answer options. Do not guess.
- Do not estimate any dimensions. Sizes come from the store listing or the customer.
- Material: say what it looks like ("cedar boards", "painted MDF", "plywood with edge banding") or "unknown".
- Note watermarks, logos or "plans by" credits that suggest the photo comes from someone's published build plans.
- Note objects of known size (a cooler, a dining chair, a door, a person) under "sizingObjects".
Use plain words a weekend builder understands.`

const READER_ORDER = {
  a: 'Work from the top of the piece down to the floor.',
  b: 'Work from the floor up: start with how the piece meets the ground, then the frame, then the top. Do not assume anything about construction until you have looked at every corner.'
}

const RECONCILE_RULES = `Two readers looked at the same product photos without seeing each other's answer. Combine their readings into one parts list for a builder.

Rules:
- A part goes in "parts" when both readers agree on how many there are and how they are shaped and built. Minor wording differences are agreement.
- When they disagree on count, shape, material or joinery in a way that changes the build, do NOT pick one. Make a question with options drawn from both readings, and leave that detail out of the part (write "see question" in that field).
- If one reader lists a part the other missed, keep it only if its evidence points to something specific in a photo; otherwise ask.
- Keep every "unknown" from either reader as a question, merging duplicates.
- Merge upgrades. Remove any upgrade that is actually visible in the photos according to either reader.
- Never resolve a disagreement by guessing. Questions are cheap; a wrong plan wastes lumber.`

// ---------- Tool schemas (forced structured output) ----------

const partSchema = {
  type: 'object',
  properties: {
    name: { type: 'string' },
    count: { type: 'integer', minimum: 1, maximum: 200 },
    shape: { type: 'string' },
    material: { type: 'string' },
    joinery: { type: 'string' },
    confidence: { type: 'string', enum: ['high', 'medium', 'low'] },
    evidence: { type: 'string' },
    photos: { type: 'array', items: { type: 'integer', minimum: 1 } }
  },
  required: ['name', 'count', 'shape', 'material', 'joinery', 'confidence', 'evidence', 'photos']
} as const

const questionSchema = {
  type: 'object',
  properties: {
    question: { type: 'string' },
    options: { type: 'array', items: { type: 'string' }, minItems: 2, maxItems: 4 },
    why: { type: 'string' },
    part: { type: 'string' }
  },
  required: ['question', 'options', 'why']
} as const

const upgradeSchema = { type: 'object', properties: { title: { type: 'string' }, why: { type: 'string' } }, required: ['title', 'why'] } as const
const sizingSchema = { type: 'object', properties: { name: { type: 'string' }, note: { type: 'string' } }, required: ['name', 'note'] } as const
const sourceSchema = { type: 'object', properties: { text: { type: 'string' }, likelyPublishedPlans: { type: 'boolean' } }, required: ['text', 'likelyPublishedPlans'] } as const

const readingTool: Anthropic.Tool = {
  name: 'record_reading',
  description: 'Record what the photos show.',
  input_schema: {
    type: 'object',
    properties: {
      item: { type: 'string' },
      style: { type: 'string' },
      parts: { type: 'array', items: partSchema },
      unknowns: { type: 'array', items: questionSchema },
      upgrades: { type: 'array', items: upgradeSchema },
      sizingObjects: { type: 'array', items: sizingSchema },
      source: sourceSchema
    },
    required: ['item', 'style', 'parts', 'unknowns', 'upgrades', 'sizingObjects']
  }
}

const reconcileTool: Anthropic.Tool = {
  name: 'record_combined',
  description: 'Record the combined parts list and the questions for the customer.',
  input_schema: {
    type: 'object',
    properties: {
      item: { type: 'string' },
      style: { type: 'string' },
      parts: { type: 'array', items: partSchema },
      questions: {
        type: 'array',
        items: { ...questionSchema, properties: { ...questionSchema.properties, kind: { type: 'string', enum: ['readers-disagree', 'not-visible'] } }, required: [...questionSchema.required, 'kind'] }
      },
      upgrades: { type: 'array', items: upgradeSchema },
      sizingObjects: { type: 'array', items: sizingSchema },
      source: sourceSchema
    },
    required: ['item', 'style', 'parts', 'questions', 'upgrades', 'sizingObjects']
  }
}

// ---------- Calls ----------

function contextText(ctx: ReadingContext, photoCount: number, order: number[]) {
  const lines = [
    ctx.title && `Product: ${ctx.title}${ctx.store ? ` (${ctx.store})` : ''}`,
    ctx.sizeLine && `Overall size: ${ctx.sizeLine}`,
    ctx.sizingObject && `Known object for scale: ${ctx.sizingObject}`,
    ctx.materials?.length && `Listed materials: ${ctx.materials.join(', ')}`,
    ctx.measurements?.length && `Measurements from the store's specifications (use them to tell parts apart; do not invent others):\n${ctx.measurements.map(m => `- ${m}`).join('\n')}`,
    `There are ${photoCount} photo${photoCount > 1 ? 's' : ''}. Refer to them by these numbers: ${order.map((n, i) => `image ${i + 1} is photo ${n}`).join('; ')}.`
  ]
  return lines.filter(Boolean).join('\n')
}

function toolInput(msg: Anthropic.Message, name: string): unknown {
  const block = msg.content.find(b => b.type === 'tool_use' && b.name === name)
  if (!block || block.type !== 'tool_use') throw new Error(`Model did not call ${name}`)
  return block.input
}

/** One blind reading. Reader "b" sees the photos in reverse order with a different walk-through, to decorrelate mistakes. */
export async function readPhotos(client: Anthropic, model: string, images: LoadedImage[], ctx: ReadingContext, reader: 'a' | 'b'): Promise<PhotoReading> {
  const order = images.map((_, i) => i + 1)
  if (reader === 'b') order.reverse()
  const content: Anthropic.ContentBlockParam[] = order.map(n => ({
    type: 'image', source: { type: 'base64', media_type: images[n - 1]!.mediaType, data: images[n - 1]!.data }
  }))
  content.push({ type: 'text', text: `${contextText(ctx, images.length, order)}\n\n${READER_ORDER[reader]}\nRecord your reading with the tool.` })

  const msg = await client.messages.create({
    model,
    max_tokens: 4000,
    system: READER_RULES,
    tools: [readingTool],
    tool_choice: { type: 'tool', name: readingTool.name },
    messages: [{ role: 'user', content }]
  })
  return normalizeReading(toolInput(msg, readingTool.name))
}

/** Text-only comparison of the two readings. */
export async function reconcileReadings(client: Anthropic, model: string, a: PhotoReading, b: PhotoReading, ctx: ReadingContext) {
  const msg = await client.messages.create({
    model,
    max_tokens: 4000,
    system: RECONCILE_RULES,
    tools: [reconcileTool],
    tool_choice: { type: 'tool', name: reconcileTool.name },
    messages: [{
      role: 'user',
      content: `${ctx.title ? `Product: ${ctx.title}\n` : ''}${ctx.sizeLine ? `Overall size: ${ctx.sizeLine}\n` : ''}\nReader A:\n${JSON.stringify(a)}\n\nReader B:\n${JSON.stringify(b)}`
    }]
  })
  return normalizeCombined(toolInput(msg, reconcileTool.name))
}

// ---------- Defensive normalizing (pure, tested) ----------

const str = (v: unknown, max = 400) => (typeof v === 'string' ? v.trim().slice(0, max) : '')
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : [])
const conf = (v: unknown): Confidence => (v === 'high' || v === 'medium' || v === 'low' ? v : 'low')

function normPart(p: any): PartReading | undefined {
  const name = str(p?.name, 80)
  if (!name) return undefined
  const count = Math.min(200, Math.max(1, Math.round(Number(p?.count) || 1)))
  return {
    name, count,
    shape: str(p?.shape) || 'not stated',
    material: str(p?.material, 120) || 'unknown',
    joinery: str(p?.joinery) || 'not visible',
    confidence: conf(p?.confidence),
    evidence: str(p?.evidence),
    photos: [...new Set(arr(p?.photos).map(Number).filter(n => Number.isInteger(n) && n > 0 && n <= 20))].sort((x, y) => x - y)
  }
}

function normQuestion(q: any) {
  const question = str(q?.question, 200)
  const options = [...new Set(arr(q?.options).map(o => str(o, 80)).filter(Boolean))].slice(0, 4)
  if (!question || options.length < 2) return undefined
  return { question, options, why: str(q?.why, 240), part: str(q?.part, 80) || undefined }
}

const normPairs = <K extends string, L extends string>(v: unknown, k: K, l: L, max: number) =>
  arr(v).map((x: any) => ({ [k]: str(x?.[k], 120), [l]: str(x?.[l], 240) }) as Record<K | L, string>).filter(x => x[k]).slice(0, max)

function normSource(s: any) {
  const text = str(s?.text, 160)
  return text ? { text, likelyPublishedPlans: !!s?.likelyPublishedPlans } : undefined
}

export function normalizeReading(input: any): PhotoReading {
  return {
    item: str(input?.item, 120) || 'piece of furniture',
    style: str(input?.style, 120),
    parts: arr(input?.parts).map(normPart).filter((p): p is PartReading => !!p).slice(0, 40),
    unknowns: arr(input?.unknowns).map(normQuestion).filter(q => !!q).slice(0, 12) as PhotoReading['unknowns'],
    upgrades: normPairs(input?.upgrades, 'title', 'why', 8),
    sizingObjects: normPairs(input?.sizingObjects, 'name', 'note', 6),
    source: normSource(input?.source)
  }
}

export function normalizeCombined(input: any) {
  const base = normalizeReading({ ...input, unknowns: [] })
  const questions: OpenQuestion[] = []
  for (const q of arr(input?.questions) as any[]) {
    const n = normQuestion(q)
    if (!n || questions.length >= 12) continue
    questions.push({ ...n, id: `q${questions.length + 1}`, kind: q?.kind === 'readers-disagree' ? 'readers-disagree' : 'not-visible' })
  }
  const { unknowns: _drop, ...rest } = base
  return { ...rest, questions }
}

/** Builds the size line we give the readers, so they never estimate overall dimensions. */
export function sizeLine(d?: { width?: { value: number }, depth?: { value: number }, height?: { value: number } }, from = 'from the listing') {
  if (!d?.width || !d.depth || !d.height) return undefined
  return `${d.width.value} x ${d.depth.value} x ${d.height.value} in (W x D x H), ${from}`
}
