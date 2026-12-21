import type Anthropic from '@anthropic-ai/sdk'
import type { CaseSpec, DesignResult, Joinery, Size, TableSpec } from '../../shared/types/plan'
import type { PhotoCheck } from '../../shared/types/photoCheck'
import { askTool } from './askTool'

export interface DesignInput {
  title: string
  check: Pick<PhotoCheck, 'item' | 'style' | 'parts' | 'questions' | 'decisions' | 'upgrades'>
  /** Customer's own answers, which win over the reviewer's */
  answers?: Record<string, string>
  /** Known overall size; when missing the writer estimates one and it is marked as estimated */
  size?: Size
  /** Which piece of a set to build */
  piece?: string
  /** "Seat height: 19 in" lines from specs and drawings */
  measurements: string[]
}

export type { DesignResult }

const RULES = `You turn a description of a piece of furniture into a design for Shopmade's plan engine.
The customer builds it from home-center lumber and plywood. Pick the template and options that best match the photo-faithful
parts list. The engine computes every cut from your choices, so you never list parts or cut lengths.

Templates:
- table: anything that is a top on four legs: dining, coffee, console, side and end tables, desks and benches.
- case: anything that is a box: nightstands, sideboards, cabinets, bookcases, dressers, media consoles.
- unsupported: chairs, beds, round tables, carts, outdoor kitchens and anything else; say why in one sentence.

Rules:
- Follow the parts list and the answers. Never add parts the photos don't show (stretchers, backs, shelves) unless the answers say so.
- Overhangs, apron height, shelf height and base height come from the photo's proportions and any measurements given.
- Joinery: "pocket" unless the parts list clearly shows something else.
- If no size is given, estimate a typical size for this kind of piece from standard furniture sizes and any measurements or
  objects mentioned; never leave it out.`

const num = { type: 'number' } as const
const tool: Anthropic.Tool = {
  name: 'record_design',
  description: 'Record the template and options.',
  input_schema: {
    type: 'object',
    properties: {
      kind: { type: 'string', enum: ['table', 'case', 'unsupported'] },
      reason: { type: 'string', description: 'Only for unsupported' },
      name: { type: 'string', description: 'Short plain name, e.g. "Oak coffee table with lower shelf"' },
      use: { type: 'string', enum: ['dining', 'coffee', 'console', 'side', 'desk', 'bench', 'nightstand', 'sideboard', 'cabinet', 'bookcase', 'dresser', 'media'] },
      size: { type: 'object', properties: { width: num, depth: num, height: num }, required: ['width', 'depth', 'height'] },
      joinery: { type: 'string', enum: ['pocket', 'screws', 'dowels', 'mortise'] },
      table: {
        type: 'object',
        properties: {
          topBoards: { type: 'string', enum: ['wide', 'narrow'] },
          overhangEnd: num, overhangSide: num,
          legStyle: { type: 'string', enum: ['square', 'L', 'tapered', 'turned'] },
          legInset: num,
          apron: { type: 'boolean' }, apronHeight: { type: 'number', enum: [2.5, 3.5, 5.5] },
          lowerShelf: { type: 'boolean' }, lowerShelfHeight: num,
          stretchers: { type: 'string', enum: ['none', 'ends', 'H'] }
        }
      },
      case: {
        type: 'object',
        properties: {
          box: { type: 'string', enum: ['plywood', 'boards'] },
          base: { type: 'string', enum: ['legs', 'plinth', 'none'] }, baseHeight: num, legStyle: { type: 'string', enum: ['square', 'tapered'] },
          topOverhang: num, shelves: num, dividers: num, back: { type: 'boolean' },
          bays: { type: 'array', items: { type: 'object', properties: { drawers: num, door: { type: 'string', enum: ['none', 'single', 'pair'] } } } }
        }
      }
    },
    required: ['kind', 'name', 'use', 'size']
  }
}

export async function writeDesign(client: Anthropic, model: string, input: DesignInput): Promise<DesignResult> {
  const answers = { ...Object.fromEntries((input.check.decisions ?? []).map(d => [d.id, d.answer])), ...(input.answers ?? {}) }
  const qa = input.check.questions.map(q => `- ${q.question} -> ${answers[q.id] ?? 'simplest option'}`).join('\n')
  const text = [
    `Product: ${input.title}`,
    input.piece && `Build only this piece of the set: ${input.piece}`,
    `What it is: ${input.check.item}${input.check.style ? `, ${input.check.style}` : ''}`,
    input.size ? `Overall size (inches): ${input.size.width} W x ${input.size.depth} D x ${input.size.height} H` : 'No size given: estimate one.',
    input.measurements.length && `Measurements:\n${input.measurements.map(m => `- ${m}`).join('\n')}`,
    `Parts (agreed from the photos):\n${JSON.stringify(input.check.parts.map(p => ({ name: p.name, count: p.count, shape: p.shape, joinery: p.joinery })))}`,
    qa && `Answers:\n${qa}`
  ].filter(Boolean).join('\n\n')
  const out = await askTool(client, { model, max_tokens: 1500, system: RULES, tools: [tool], messages: [{ role: 'user', content: text }] }, tool.name)
  return normalizeDesign(out, input.size)
}

// ---------------------------------------------------------------- pure, tested

const clamp = (v: unknown, lo: number, hi: number, d: number) => { const n = Number(v); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d }
const pick = <T extends string>(v: unknown, allowed: readonly T[], d: T): T => (allowed.includes(v as T) ? v as T : d)
const TABLE_USES = ['dining', 'coffee', 'console', 'side', 'desk', 'bench'] as const
const CASE_USES = ['nightstand', 'sideboard', 'cabinet', 'bookcase', 'dresser', 'media'] as const

/** Defaults by use, for anything the model leaves out */
const TABLE_DEFAULT: Record<TableSpec['use'], { apron: number, shelf: boolean }> = {
  dining: { apron: 5.5, shelf: false }, coffee: { apron: 3.5, shelf: false }, console: { apron: 3.5, shelf: false },
  side: { apron: 2.5, shelf: false }, desk: { apron: 3.5, shelf: false }, bench: { apron: 2.5, shelf: false }
}

export function normalizeDesign(input: any, known?: Size): DesignResult {
  const kind = input?.kind
  if (kind !== 'table' && kind !== 'case') return { unsupported: true, reason: typeof input?.reason === 'string' && input.reason ? input.reason.slice(0, 200) : 'We can\'t plan this kind of piece yet.' }
  const s = input?.size ?? {}
  const size: Size = known ?? { width: clamp(s.width, 8, 144, 36), depth: clamp(s.depth, 6, 48, 18), height: clamp(s.height, 6, 96, 30) }
  const joinery = pick<Joinery>(input?.joinery, ['pocket', 'screws', 'dowels', 'mortise'], 'pocket')
  const name = typeof input?.name === 'string' && input.name.trim() ? input.name.trim().slice(0, 80) : 'Your build'

  if (kind === 'table') {
    const use = pick(input?.use, TABLE_USES, size.height < 22 ? 'coffee' : 'dining')
    const t = input?.table ?? {}
    const d = TABLE_DEFAULT[use]
    const maxOh = Math.min(size.width, size.depth) / 3
    const spec: TableSpec = {
      kind: 'table', use, size,
      top: { boards: pick(t.topBoards, ['wide', 'narrow'], 'wide'), overhangEnd: clamp(t.overhangEnd, 0, Math.min(14, size.width / 4), 1.5), overhangSide: clamp(t.overhangSide, 0, Math.min(8, maxOh), 1) },
      legs: { style: pick(t.legStyle, ['square', 'L', 'tapered', 'turned'], 'square'), inset: clamp(t.legInset, 0, 3, 0) },
      apron: t.apron === false ? null : { height: [2.5, 3.5, 5.5].includes(Number(t.apronHeight)) ? Number(t.apronHeight) : d.apron, setback: 0.5 },
      lowerShelf: (t.lowerShelf ?? d.shelf) ? { height: clamp(t.lowerShelfHeight, 5, Math.max(6, size.height * 0.45), Math.min(10, size.height * 0.3)), gap: 0.5 } : null,
      stretchers: pick(t.stretchers, ['none', 'ends', 'H'], 'none')
    }
    if (spec.lowerShelf && spec.stretchers !== 'none') spec.stretchers = 'none' // the shelf rails do the stretchers' job
    return { spec: { ...spec, joinery, name }, sizeEstimated: !known }
  }

  const use = pick(input?.use, CASE_USES, 'cabinet')
  const c = input?.case ?? {}
  const dividers = Math.round(clamp(c.dividers, 0, 4, 0))
  const rawBays: any[] = Array.isArray(c.bays) ? c.bays : []
  const bays = Array.from({ length: dividers + 1 }, (_, i) => {
    const b = rawBays[i] ?? rawBays[0] ?? {}
    return { drawers: Math.round(clamp(b.drawers, 0, 6, use === 'dresser' ? 4 : use === 'nightstand' ? 1 : 0)), door: pick(b.door, ['none', 'single', 'pair'], use === 'sideboard' || use === 'cabinet' ? 'single' : 'none') }
  })
  const baseStyle = pick(c.base, ['legs', 'plinth', 'none'], use === 'bookcase' ? 'plinth' : 'legs')
  const spec: CaseSpec = {
    kind: 'case', use, size,
    box: pick(c.box, ['plywood', 'boards'], size.depth <= 11.25 && use === 'bookcase' ? 'boards' : 'plywood'),
    base: { style: baseStyle, height: baseStyle === 'none' ? 0 : clamp(c.baseHeight, 2.5, Math.min(14, size.height / 3), baseStyle === 'legs' ? 6 : 3.5), legStyle: pick(c.legStyle, ['square', 'tapered'], 'square') },
    top: use === 'bookcase' && !c.topOverhang ? null : { overhang: clamp(c.topOverhang, 0, 2, 0.75) },
    shelves: Math.round(clamp(c.shelves, 0, 8, use === 'bookcase' ? 4 : 1)),
    dividers, back: c.back === false ? 'none' : 'plywood', bays
  }
  return { spec: { ...spec, joinery, name }, sizeEstimated: !known }
}
