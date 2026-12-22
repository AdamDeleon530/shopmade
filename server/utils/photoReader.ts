import type Anthropic from '@anthropic-ai/sdk'
import type { Confidence, Decision, OpenQuestion, PartReading, PhotoReading } from '../../shared/types/photoCheck'
import type { LoadedImage } from './safeFetch'
import { askTool } from './askTool'
import { REVIEW_KNOWLEDGE } from '../knowledge'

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

/** Shared by both steps: who we are building for, and what is worth asking. */
const BUILDER = `The customer will build this themselves from standard stock they can buy at a home center or lumberyard:
dimensional lumber (1x2 to 1x12, 2x2 to 2x12, 4x4), 3/4" and 1/2" plywood, hardwood boards (oak, maple, walnut, poplar),
dowels, and ordinary screws, glue and hardware. Never factory parts: no MDF, veneer, particleboard, molded, bent or
laminated parts. When the store's piece uses one of those, describe the buildable equivalent instead
(a veneered top becomes glued-up boards or plywood with edge banding; an MDF panel becomes 3/4" plywood).

A question is only worth asking when BOTH are true:
1. The answer changes the cut list or how it goes together: how many parts, a part's shape (solid post vs. L-shaped
   from two boards), whether a part exists at all (back panel, lower shelf, stretcher), slat spacing, whether legs sit
   at the corners or are set in, whether the top overhangs.
2. A person can answer it by looking at the photo or the real piece, or by simply choosing what they prefer.
Never ask about veneer vs. solid wood, MDF, the factory's hidden joinery, finishes, brands or anything else the
customer can't see or that we choose for them anyway. We pick the joinery for them.
Write each question in plain words, say in "why" what changes in their build, and make every option something
they can recognise in the photo.`

const READER_RULES = `You are reading product photos so someone can build their own version of the piece.

${BUILDER}

Describe only what the photos show:
- Never add a part you cannot see. Extra stretchers, braces or a back a builder might want go under "upgrades", never "parts".
- For every part, say how it is SHAPED and BUILT so it can be cut from standard stock. Look for end grain, seams, reveals
  and shadow lines, and use the reference's terms.
- Fill this checklist in the part's "shape" text, every item, from the clearest photo (close-ups and the white-background
  shots over room scenes):
  Legs or supports: how many and what kind (posts, sled, trestle, slab, pedestal); width at the top and at the floor
  compared (a narrower foot means tapered); lean (straight, toward the ends, the sides or the corners) and roughly how
  many degrees; at the corners or set in; cross-section (square with sharp corner lines, round, oval, eight-sided);
  turned profile or blocks; how they meet the top (apron, corner block, cleat, a curved bracket or flare into the rail).
  Top: corners seen from above (sharp, or rounded and about how big a radius); thickness compared with the legs; edge (square, chamfer, bevel underneath, round: look at the closest end or side
  view; a flat face with crisp corners is square, and curves behind the top belong to chairs or other pieces); one piece, glued boards,
  planks with a gap (along or across), boards across the ends; leaves.
  Frame: apron (height, set back or flush), stretchers, shelf, drawers, doors.
- Count each kind of part carefully and say which photo numbers show it.
- "material": the store-bought stock to build it from ("1x4 board", "2x2", "3/4 in plywood", "5/4 oak board",
  "1 in dowel"), picked to match how thick and wide the part looks.
- Put anything the photos can't settle in "unknowns" only if it passes both tests above, with 2 to 4 short options.
- Do not estimate overall dimensions. Sizes come from the store listing or the customer.
- Note watermarks, logos or "plans by" credits that suggest the photo comes from someone's published build plans.
- Note objects of known size (a cooler, a dining chair, a door, a person) under "sizingObjects".`

const READER_ORDER = {
  a: 'Work from the top of the piece down to the floor.',
  b: 'Work from the floor up: start with how the piece meets the ground, then the frame, then the top. Do not assume anything about construction until you have looked at every corner.'
}

const RECONCILE_RULES = `Two readers looked at the same product photos without seeing each other's answer. Combine their readings into one parts list for a home builder.

${BUILDER}

Rules:
- A part goes in "parts" when both readers agree on how many there are and how they are shaped. Minor wording differences are agreement.
- When they disagree on count or shape in a way that changes the cut list, do NOT pick one. Ask, with options drawn
  from both readings, and write "see question" in that field of the part.
- If they only disagree on material or joinery, don't ask: pick the simpler buildable stock and joinery yourself.
- If one reader lists a part the other missed, keep it only if its evidence points to something specific in a photo; otherwise ask.
- Keep an "unknown" from either reader only if it passes both tests above. Merge duplicates. Drop the rest.
- At most 4 questions, most important first.
- Merge upgrades. Remove any upgrade that is actually visible in the photos according to either reader.`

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

/** One blind reading. Reader "b" sees the photos in reverse order with a different walk-through, to decorrelate mistakes. */
export async function readPhotos(client: Anthropic, model: string, images: LoadedImage[], ctx: ReadingContext, reader: 'a' | 'b'): Promise<PhotoReading> {
  const order = images.map((_, i) => i + 1)
  if (reader === 'b') order.reverse()
  const content: Anthropic.ContentBlockParam[] = order.map(n => ({
    type: 'image', source: { type: 'base64', media_type: images[n - 1]!.mediaType, data: images[n - 1]!.data }
  }))
  content.push({ type: 'text', text: `${contextText(ctx, images.length, order)}\n\n${READER_ORDER[reader]}\nRecord your reading with the tool.` })

  const input = await askTool(client, { model, max_tokens: 4000, system: READER_RULES, knowledge: REVIEW_KNOWLEDGE, tools: [readingTool], messages: [{ role: 'user', content }] }, readingTool.name)
  return normalizeReading(input)
}

/** Text-only comparison of the two readings. */
export async function reconcileReadings(client: Anthropic, model: string, a: PhotoReading, b: PhotoReading, ctx: ReadingContext) {
  const input = await askTool(client, {
    model,
    max_tokens: 4000,
    system: RECONCILE_RULES,
    knowledge: REVIEW_KNOWLEDGE,
    tools: [reconcileTool],
    messages: [{
      role: 'user',
      content: `${ctx.title ? `Product: ${ctx.title}\n` : ''}${ctx.sizeLine ? `Overall size: ${ctx.sizeLine}\n` : ''}\nReader A:\n${JSON.stringify(a)}\n\nReader B:\n${JSON.stringify(b)}`
    }]
  }, reconcileTool.name)
  return normalizeCombined(input)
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

/** Questions about things a home builder can't see or doesn't need: factory materials, finishes, hidden factory joinery */
export const UNHELPFUL_QUESTION = /veneer|solid wood or|solid or|mdf|particle ?board|engineered|laminate|fiberboard|finish|stain|lacquer|paint(?:ed)? |brand|manufactur|factory|hardware brand|what (?:species|type of wood)/i
export const NOT_SURE = 'Not sure, pick the simplest'

function normQuestion(q: any) {
  const question = str(q?.question, 200)
  const options = [...new Set(arr(q?.options).map(o => str(o, 80)).filter(Boolean))].filter(o => !/not sure|don'?t know|unsure/i.test(o)).slice(0, 3)
  if (!question || options.length < 2 || UNHELPFUL_QUESTION.test(question)) return undefined
  options.push(NOT_SURE)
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
    if (!n || questions.length >= 4) continue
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

// ---------- Reviewer: answers the questions so the customer doesn't have to ----------

const REVIEWER_RULES = `You are the reviewer. Two readers described these product photos and left some questions open.
Answer every question yourself so the customer gets a finished plan without being asked.

${BUILDER}

For each question:
- Look at the photos again. If any photo shows the answer, pick that option and say which photo and what in it shows it.
- If no photo can settle it, pick the option that is simplest to build with home-center stock and still looks like the photo,
  and say that the photos don't show it.
- Answer with one of the given options, copied exactly. Never answer "Not sure".`

const reviewTool: Anthropic.Tool = {
  name: 'record_decisions',
  description: 'Record an answer for every question.',
  input_schema: {
    type: 'object',
    properties: {
      decisions: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            id: { type: 'string' },
            answer: { type: 'string' },
            reason: { type: 'string', description: 'One short sentence, pointing at a photo when it shows the answer' },
            fromPhoto: { type: 'boolean', description: 'true when a photo shows the answer; false when you chose the simplest build' }
          },
          required: ['id', 'answer', 'reason', 'fromPhoto']
        }
      }
    },
    required: ['decisions']
  }
}

export async function reviewQuestions(client: Anthropic, model: string, images: LoadedImage[], questions: OpenQuestion[], parts: PartReading[], ctx: ReadingContext): Promise<Decision[]> {
  if (!questions.length) return []
  const content: Anthropic.ContentBlockParam[] = images.map(img => ({ type: 'image', source: { type: 'base64', media_type: img.mediaType, data: img.data } }))
  content.push({ type: 'text', text: `${contextText(ctx, images.length, images.map((_, i) => i + 1))}\n\nParts the readers agreed on:\n${JSON.stringify(parts)}\n\nQuestions:\n${JSON.stringify(questions.map(q => ({ id: q.id, question: q.question, options: q.options.filter(o => o !== NOT_SURE), why: q.why })))}` })
  const input = await askTool(client, { model, max_tokens: 2000, system: REVIEWER_RULES, knowledge: REVIEW_KNOWLEDGE, tools: [reviewTool], messages: [{ role: 'user', content }] }, reviewTool.name)
  return normalizeDecisions(input, questions)
}

/** Every question gets exactly one decision with a real option; anything off becomes "simplest" with the first option. */
export function normalizeDecisions(input: any, questions: OpenQuestion[]): Decision[] {
  const given = new Map<string, any>(arr(input?.decisions).map((d: any) => [String(d?.id), d]))
  return questions.map((q) => {
    const real = q.options.filter(o => o !== NOT_SURE)
    const d = given.get(q.id)
    const answer = real.find(o => o.toLowerCase() === str(d?.answer, 80).toLowerCase())
    if (!answer) return { id: q.id, answer: real[0]!, reason: 'The photos don\'t settle this, so we chose the simplest build.', by: 'simplest' as const }
    return { id: q.id, answer, reason: str(d?.reason, 200) || 'Chosen by the reviewer.', by: d?.fromPhoto ? 'reviewer' as const : 'simplest' as const }
  })
}
