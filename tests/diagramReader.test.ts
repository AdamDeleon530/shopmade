import { describe, expect, it } from 'vitest'
import { diagramFetchUrl, diagramKey, finishReading, readDiagram } from '../server/utils/diagramReader'

/** The system prompt as text (it is sent as blocks: the cached knowledge base, then the instructions) */
const sysText = (s: unknown) => (Array.isArray(s) ? s.map((b: any) => b.text).join('\n') : String(s))


// What the Nathan James 41702-BD12-DIM drawing says, in the shape the model returns
const njAnswer = {
  isDimensionDrawing: true,
  pieces: [
    {
      name: 'Dining table',
      note: 'Overall is with the leaves out',
      overall: { width: 68.5, depth: 32.3, height: 29.6 },
      measurements: [
        { label: 'Top length, leaves out', inches: 68.5, what: 'length', certain: true },
        { label: 'Extension leaf', inches: 17.9, what: 'length', certain: true },
        { label: 'Length with both leaves', inches: 103.9, what: 'length', certain: true },
        { label: 'Top width', inches: 32.3, what: 'depth', certain: true },
        { label: 'Height', inches: 29.6, what: 'height', certain: true },
        { label: 'Leg spacing along the length', inches: 51.3, what: 'spacing', certain: true },
        { label: 'Leg spacing across the width', inches: 26.8, what: 'spacing', certain: true },
        { label: 'Base depth at the floor', inches: 30.7, what: 'depth', certain: false, alternatives: ['Depth of the leg base at the floor', 'Depth of the top at its edge'] },
        { label: 'Leaf end to leg', inches: 25.7, what: 'other', certain: false, alternatives: ['From the end of a leaf to the nearest leg', 'Clearance under the top'] },
        { label: 'junk', inches: -3, what: 'length', certain: true }
      ]
    },
    {
      name: 'Dining chair',
      overall: { width: 19.4, depth: 21.4, height: 36.1 },
      measurements: [
        { label: 'Height', inches: 36.1, what: 'height', certain: true },
        { label: 'Seat height', inches: 19, what: 'height', certain: true },
        { label: 'Width', inches: 19.4, what: 'width', certain: true },
        { label: 'Depth', inches: 21.4, what: 'depth', certain: true }
      ]
    }
  ],
  sums: [{ piece: 'Dining table', whole: 'Length with both leaves', parts: [{ label: 'Top length, leaves out', times: 1 }, { label: 'Extension leaf', times: 2 }] }]
}

describe('finishReading', () => {
  const r = finishReading(njAnswer, 'https://cdn.shopify.com/x/41702-BD12-DIM.jpg')
  it('keeps both pieces and drops impossible numbers', () => {
    expect(r.pieces.map(p => p.name)).toEqual(['Dining table', 'Dining chair'])
    expect(r.pieces[0]!.measurements.some(m => m.label === 'junk')).toBe(false)
    expect(r.pieces[1]!.overall).toEqual({ width: 19.4, depth: 21.4, height: 36.1 })
  })
  it('does the arithmetic itself and flags the 0.4" mismatch', () => {
    expect(r.checks).toEqual([{ piece: 'Dining table', whole: 'Length with both leaves', printed: 103.9, added: 104.3, ok: false, math: '68.5 + 2 × 17.9 = 104.3' }])
  })
  it('turns lines that could mean two things into questions', () => {
    expect(r.questions.map(q => q.question)).toEqual([
      'On the dining table drawing, what does the 30.7" line measure?',
      'On the dining table drawing, what does the 25.7" line measure?'
    ])
    expect(r.questions[0]!.options).toEqual(['Depth of the leg base at the floor', 'Depth of the top at its edge', 'Not sure, use the most likely'])
    expect(r.questions[0]!.piece).toBe('Dining table')
  })
  it('returns nothing for a photo that is not a drawing', () => {
    expect(finishReading({ isDimensionDrawing: false, pieces: njAnswer.pieces }, 'x').pieces).toEqual([])
  })
  it('ignores sums that name measurements that do not exist', () => {
    const bad = finishReading({ ...njAnswer, sums: [{ piece: 'Dining table', whole: 'Nope', parts: [{ label: 'Extension leaf', times: 2 }] }] }, 'x')
    expect(bad.checks).toEqual([])
  })
})

describe('readDiagram', () => {
  it('sends the image and forces the tool', async () => {
    const calls: any[] = []
    const client: any = { messages: { create: async (req: any) => { calls.push(req); return { content: [{ type: 'tool_use', name: req.tools[0].name, input: njAnswer }] } } } }
    const r = await readDiagram(client, 'm', { mediaType: 'image/jpeg', data: 'abc' }, 'img', 'Product: Rattan set')
    expect(calls[0].tool_choice).toEqual({ type: 'auto' })
    expect(sysText(calls[0].system)).toMatch(/Answer only by calling the record_diagram tool/)
    expect(calls[0].messages[0].content[0].source.data).toBe('abc')
    expect(sysText(calls[0].system)).toMatch(/Never invent a number/)
    expect(r.pieces).toHaveLength(2)
  })
})

describe('helpers', () => {
  it('asks Shopify for a readable size and shares cache across ?v= versions', () => {
    expect(diagramFetchUrl('https://cdn.shopify.com/a/DIM.jpg?v=1')).toBe('https://cdn.shopify.com/a/DIM.jpg?v=1&width=1600')
    expect(diagramKey('https://cdn.shopify.com/a/DIM.jpg?v=1')).toBe(diagramKey('https://cdn.shopify.com/a/DIM.jpg?v=2'))
  })
})
