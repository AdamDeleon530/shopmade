import { describe, expect, it, vi } from 'vitest'
import { finishReading } from '../server/utils/diagramReader'
import { mergeDims } from '../shared/utils/mergeDims'

vi.stubGlobal('mergeDims', mergeDims) // auto-imported in Nuxt
vi.stubGlobal('useDb', () => { throw new Error('no db in tests') })
vi.stubGlobal('schema', {})
const { drawingLines, sizeFromDrawing } = await import('../server/utils/drawings')

const reading = finishReading({
  isDimensionDrawing: true,
  pieces: [
    { name: 'Dining table', overall: { width: 68.5, depth: 32.3, height: 29.6 }, measurements: [{ label: 'Height', inches: 29.6, what: 'height', certain: true }, { label: 'Unclear', inches: 30.7, what: 'other', certain: false, alternatives: ['a', 'b'] }] },
    { name: 'Dining chair', overall: { width: 19.4, depth: 21.4, height: 36.1 }, measurements: [{ label: 'Seat height', inches: 19, what: 'height', certain: true }] }
  ]
}, 'img')

describe('drawings', () => {
  it('a size taken from the drawing counts as the store\'s number', () => {
    const d = sizeFromDrawing({ width: 19.4, depth: 21.4, height: 36.1 }, 'Dining chair')
    expect(d?.width).toEqual({ value: 19.4, source: 'listing' })
    expect(d?.raw).toBe('Store drawing: Dining chair')
    expect(sizeFromDrawing({ width: 19.4 }, 'x')).toBeUndefined()
  })
  it('gives the design every number for the chosen piece, marking unclear readings', () => {
    expect(drawingLines([reading], 'Dining chair')).toEqual(['Dining chair, Seat height: 19 in (store drawing)'])
    expect(drawingLines([reading], 'Dining table')).toEqual(['Dining table, Height: 29.6 in (store drawing)', 'Dining table, Unclear: 30.7 in (store drawing, read less clearly; could be: a / b)'])
  })
})
