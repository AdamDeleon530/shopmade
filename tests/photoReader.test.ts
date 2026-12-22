import { describe, expect, it } from 'vitest'
import { normalizeCombined, normalizeReading, readPhotos, reconcileReadings, sizeLine } from '../server/utils/photoReader'
import { imageFromDataUrl } from '../server/utils/safeFetch'

const img = (tag: string) => ({ mediaType: 'image/jpeg' as const, data: tag })

/** Minimal stand-in for the Anthropic client: records the request, returns a forced tool call. */
function fakeClient(input: unknown) {
  const calls: any[] = []
  return {
    calls,
    messages: {
      create: async (req: any) => {
        calls.push(req)
        return { content: [{ type: 'tool_use', name: req.tools[0].name, input, id: 't', }] }
      }
    }
  } as any
}

const cartReading = {
  item: 'outdoor cooler cart',
  style: 'rustic',
  parts: [
    { name: 'leg', count: 4, shape: 'L-shaped, two boards joined along the edge', material: 'cedar boards', joinery: 'screws', confidence: 'high', evidence: 'seam visible at each corner in photo 2', photos: [2, 2, 1, 99] },
    { name: '', count: 1 }
  ],
  unknowns: [{ question: 'Is there a back panel?', options: ['Yes, solid', 'No, open'], why: 'The back is never shown' }, { question: 'bad', options: ['only one'] }],
  upgrades: [{ title: 'Add a center stretcher', why: 'Stiffens a long span' }],
  sizingObjects: [{ name: 'cooler', note: 'standard 48 qt' }]
}

describe('normalizeReading', () => {
  it('keeps clean parts, drops nameless ones, and tidies photo numbers', () => {
    const r = normalizeReading(cartReading)
    expect(r.parts).toHaveLength(1)
    expect(r.parts[0]!.photos).toEqual([1, 2])
    expect(r.parts[0]!.shape).toMatch(/L-shaped/)
  })
  it('drops questions with fewer than two answers', () => {
    expect(normalizeReading(cartReading).unknowns.map(q => q.question)).toEqual(['Is there a back panel?'])
  })
  it('survives garbage', () => {
    const r = normalizeReading({ parts: 'nope', confidence: 7 })
    expect(r.parts).toEqual([])
    expect(r.item).toBe('piece of furniture')
  })
})

describe('normalizeCombined', () => {
  it('numbers questions and keeps the disagree/not-visible kind', () => {
    const c = normalizeCombined({
      item: 'cart', style: '', parts: [], upgrades: [], sizingObjects: [],
      questions: [
        { question: 'How are the legs built?', options: ['Solid 4x4 post', 'L-shaped from two boards'], why: 'Reader A saw a post, reader B saw a seam', kind: 'readers-disagree' },
        { question: 'Back panel?', options: ['Yes', 'No'], why: 'Never shown', kind: 'whatever' }
      ]
    })
    expect(c.questions.map(q => [q.id, q.kind])).toEqual([['q1', 'readers-disagree'], ['q2', 'not-visible']])
  })
})

describe('readPhotos', () => {
  it('forces the tool, gives the size, and shows reader B the photos in reverse order', async () => {
    const a = fakeClient(cartReading)
    const b = fakeClient(cartReading)
    const images = [img('one'), img('two'), img('three')]
    const ctx = { sizeLine: '50 x 21 x 38 in (W x D x H), from the listing' }
    await readPhotos(a, 'm', images, ctx, 'a')
    await readPhotos(b, 'm', images, ctx, 'b')
    const order = (c: any) => c.calls[0].messages[0].content.filter((x: any) => x.type === 'image').map((x: any) => x.source.data)
    expect(order(a)).toEqual(['one', 'two', 'three'])
    expect(order(b)).toEqual(['three', 'two', 'one'])
    const text = b.calls[0].messages[0].content.at(-1).text
    expect(text).toContain('image 1 is photo 3')
    expect(text).toContain('50 x 21 x 38 in')
    expect(a.calls[0].tool_choice).toEqual({ type: 'auto' })
    expect(sysText(a.calls[0].system)).toMatch(/Answer only by calling the record_reading tool/)
    expect(sysText(a.calls[0].system)).toMatch(/Never add a part you cannot see/)
    expect(sysText(a.calls[0].system)).toMatch(/Splayed legs lean outward/) // the woodworking reference is in
  })
  it('reconcile sends both readings and returns numbered questions', async () => {
    const c = fakeClient({ item: 'cart', style: '', parts: [], upgrades: [], sizingObjects: [], questions: [{ question: 'Legs?', options: ['Post', 'L-shaped'], why: 'x', kind: 'readers-disagree' }] })
    const r = await reconcileReadings(c, 'm', normalizeReading(cartReading), normalizeReading(cartReading), {})
    expect(c.calls[0].messages[0].content).toContain('Reader B')
    expect(r.questions[0]!.id).toBe('q1')
  })
})

describe('helpers', () => {
  it('sizeLine needs all three numbers', () => {
    expect(sizeLine({ width: { value: 84 }, depth: { value: 40 } })).toBeUndefined()
    expect(sizeLine({ width: { value: 84 }, depth: { value: 40 }, height: { value: 30 } })).toBe('84 x 40 x 30 in (W x D x H), from the listing')
  })
  it('accepts only image data URLs', () => {
    expect(imageFromDataUrl('data:image/jpeg;base64,AAAA')?.mediaType).toBe('image/jpeg')
    expect(imageFromDataUrl('data:text/html;base64,AAAA')).toBeUndefined()
    expect(imageFromDataUrl('https://x.com/a.jpg')).toBeUndefined()
  })
})

describe('store measurements reach the readers', () => {
  it('lists the spec measurements in the reader prompt', async () => {
    const c = fakeClient(cartReading)
    await readPhotos(c, 'm', [img('one')], { sizeLine: '48 x 16 x 18.5 in', measurements: ['Seat Height: 18.5 in', 'Top Thickness: 1.5 in'] }, 'a')
    const text = c.calls[0].messages[0].content.at(-1).text
    expect(text).toContain('- Seat Height: 18.5 in')
    expect(text).toContain('do not invent others')
  })
})

import { NOT_SURE } from '../server/utils/photoReader'

/** The system prompt as text (it is sent as blocks: the cached knowledge base, then the instructions) */
const sysText = (s: unknown) => (Array.isArray(s) ? s.map((b: any) => b.text).join('\n') : String(s))


describe('questions a home builder can actually answer', () => {
  const combined = normalizeCombined({
    item: 'sideboard', style: '', parts: [], upgrades: [], sizingObjects: [],
    questions: [
      { question: 'Is the top solid walnut or walnut veneer over MDF?', options: ['Solid', 'Veneer'], why: 'x', kind: 'not-visible' },
      { question: 'What finish is used?', options: ['Oil', 'Lacquer'], why: 'x', kind: 'not-visible' },
      { question: 'Are the legs solid posts or L-shaped from two boards?', options: ['Solid posts', 'L-shaped', "Don't know"], why: 'Changes the leg cut list', kind: 'readers-disagree' },
      { question: 'Is there a lower shelf?', options: ['Yes', 'No'], why: 'Adds a shelf and two rails', kind: 'not-visible' },
      { question: 'Are the slats spaced?', options: ['Tight', '1/4 in gaps'], why: 'Changes slat count', kind: 'readers-disagree' },
      { question: 'Does the top overhang the legs?', options: ['Yes, about 1 in', 'Flush'], why: 'Changes top length', kind: 'not-visible' },
      { question: 'Is the back closed in?', options: ['Boards', 'Open'], why: 'Adds back boards', kind: 'not-visible' }
    ]
  })
  it('drops factory-material and finish questions', () => {
    expect(combined.questions.some(q => /veneer|finish/i.test(q.question))).toBe(false)
  })
  it('keeps at most 4, in order', () => {
    expect(combined.questions.map(q => q.question)).toEqual([
      'Are the legs solid posts or L-shaped from two boards?', 'Is there a lower shelf?', 'Are the slats spaced?', 'Does the top overhang the legs?'
    ])
  })
  it('always offers "Not sure" once, as the last answer', () => {
    for (const q of combined.questions) expect(q.options.at(-1)).toBe(NOT_SURE)
    expect(combined.questions[0]!.options).toEqual(['Solid posts', 'L-shaped', NOT_SURE])
  })
  it('tells both readers to plan with home-center stock', async () => {
    const c = fakeClient(cartReading)
    await readPhotos(c, 'm', [img('one')], {}, 'a')
    expect(sysText(c.calls[0].system)).toMatch(/home center/)
    expect(sysText(c.calls[0].system)).toMatch(/Never ask about veneer/)
  })
})
