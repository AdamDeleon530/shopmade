import type Anthropic from '@anthropic-ai/sdk'
import type { CaseSpec, DesignResult, Joinery, Size, TableSpec } from '../../shared/types/plan'
import type { PhotoCheck } from '../../shared/types/photoCheck'
import { askTool } from './askTool'
import { DESIGN_KNOWLEDGE } from '../knowledge'
import type { LoadedImage } from './safeFetch'
import { cleanShape } from '../../shared/utils/engine/table'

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
  /** The photos, so proportions and leg shapes come from what the piece looks like */
  images?: LoadedImage[]
  /** The store's dimension drawings: their numbers are exact */
  drawings?: LoadedImage[]
  /** A reviewer's corrections from comparing an earlier drawing with the photos */
  corrections?: string[]
}


const RULES = `You design furniture for Shopmade's plan engine so a customer can build the piece in the photo from home-center
lumber and plywood. The design is the most important thing Shopmade makes: a customer must look at our drawing and see the
same piece as the photo. A plan that looks like a generic table is a failure, even if every cut is right. Study the photos
closely and set every option from what you see; never fall back to a default when the photo shows something different.

You pick a template and its options; the engine computes every cut, so you never list parts or cut lengths.

Sizes: the store's dimension drawing and the measurement lines marked "store drawing" are exact. Set every option they cover
to those numbers, in inches, never a rounder or "typical" value: overall size, leg size, top thickness, overhangs (from the
leg positions), the width of end boards or leaves (if the drawing gives the length with and without them, each end board is
half the difference), gaps, apron and shelf heights. Estimate from the photos only what no number covers.

Templates:
- table: a top on four legs: dining, coffee, console, side and end tables, desks and benches.
- case: a box: nightstands, sideboards, cabinets, bookcases, dressers, media consoles.
- unsupported: chairs, beds, round tables, carts, outdoor kitchens and anything else; say why in one sentence.

Name: plain words for what it is, like "Oak dining table with splayed legs". Never mention extension leaves, leaves,
sets, chairs or brand names: we build one fixed piece.

Rules:
- Follow the parts list and the answers. Never add parts the photos don't show (stretchers, shelves, backs) unless the answers say so.
- Tables always get an apron; the legs need it to stand. When the photo shows none, it is hidden under the top: use apronHeight 2.5
  and a larger legInset only if the legs sit well in from the edge.
- Overhangs, apron height, shelf height and base height come from the photo's proportions and any measurements given.
- Joinery: "pocket" unless the parts list clearly shows something else.
- If no size is given, estimate a typical size from standard furniture sizes and any measurements or objects mentioned.

Photos: a store's photo set can include other pieces or other versions (a different base, a matching chair). The store's
dimension drawing shows the exact piece: when photos disagree, follow the drawing and the photos that match it.

Supports: count and shape them exactly as the photos show; never add legs that aren't there.
- legStyle "square", "tapered", "turned" or "L": four separate posts.
- legStyle "sled": each end is one rectangular frame: two uprights joined by a runner on the floor and a rail under the top
  (stores call this "sled" legs). legSize is the post size.
- legStyle "panel": each end is one solid slab of wood (plank legs, waterfall ends). legSize is the slab thickness.
- A store's "Leg Design" field (sled, panel, plank, waterfall, trestle) is a fact: follow it.

Read the photos for these, every time:
- legSize: the leg's square size in inches, from its width compared with the table's height and length.
  Chunky legs 3.5 to 5.5; ordinary dining legs 2.5 to 3.5; slim legs 1.5 to 2.
- legSplay: if the legs lean outward (angled, splayed), how many degrees from plumb, usually 4 to 10. 0 when they stand straight.
  legSplayDir: "length" when they lean out toward the ends only (an A shape seen from the long side, straight seen from
  the end), "depth" when toward the sides only, "both" when toward the corners.
- legSection: the leg's cross-section. Set it whenever the legs aren't plainly square: if the photo check calls them
  round, rounded, soft-cornered, cylindrical or conical, use "round". "round" when the leg is a cylinder or cone (shading changes smoothly across it, no
  corner line down its length, round foot); "oval" when round but clearly wider from one side; "octagon" for eight flat
  faces; "square" (or leave it out) when you see flat faces meeting at a sharp line.
- legBracket: when each leg meets the apron or top through a curved bracket or flare (the leg seems to sweep into the
  rail with a curve), give how far the curve reaches along the apron and how tall it is at the leg, in inches.
- topThickness: 0.75 for a thin top, 1.5 for a typical solid or chunky one.
- topEdge: "bevel" only when a photo clearly shows an angled face under the edge, or the store text (including words printed
  on the store's photos) says bevel, chamfer or undercut. "round" when the edge is visibly soft and rounded (a roundover or
  bullnose: the light rolls over the edge with no sharp line). Otherwise "square": a flat edge face with crisp corners.
- topCorner: the radius of the top's corners seen from above, in inches. 0 for sharp square corners. Look at each corner
  of the top in every photo: soft rounded corners are 1 to 3, clearly curved corners 3 to 6, a rounded-rectangle or
  "boat" shaped top 6 to 12 (measure the curve against the top's width). Never leave rounded corners square.
- topSplit: when the top is in separate pieces with a visible gap between them, give the number of pieces, the gap in inches,
  and dir: "across" when the gap runs across the width (pieces end to end), "along" when gaps run the full length (planks).
- topEnds: when a board runs across each end of the top (breadboard ends; stores sometimes call removable ones
  "leaves"), its width in inches. A lengthwise gap down the middle that stops at these end boards is topSplit
  { pieces: 2, dir: "along" } plus topEnds.
- Overhangs: measure them against the leg size in the photo.
- Turned legs: legTopBlock and legFootBlock are the square parts at the top and foot, as fractions of the leg height.
  legProfile lists the round section from just above the foot block to just below the top block, bottom to top: at is 0..1
  along that section, size is the diameter as a fraction of the leg's square size (0.3..1). Use 6 to 12 points and capture
  beads, coves and the vase or baluster shape you see.
- Tapered legs: taperStart is where the taper begins as a fraction of leg height from the floor; taperFoot is the size at the
  floor as a fraction of the leg size. Compare the leg's width where it meets the top with its width at the floor: if the
  foot is narrower, the leg is tapered, even when it is also angled. Angled (splayed) legs that narrow toward the floor are
  legStyle "tapered" with legSplay set; they usually taper along their whole length to about 0.4 to 0.6 at the foot.
  Only call legs "square" when they are the same width top to bottom.`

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
          legStyle: { type: 'string', enum: ['square', 'L', 'tapered', 'turned', 'sled', 'panel'] },
          legInset: num, legSize: num, topThickness: num, legSplay: num,
          topEdge: { type: 'string', enum: ['square', 'bevel', 'round'] }, topCorner: num, topEnds: num,
          legSplayDir: { type: 'string', enum: ['length', 'depth', 'both'] },
          legSection: { type: 'string', enum: ['square', 'round', 'oval', 'octagon'] },
          legBracket: { type: 'object', properties: { length: num, height: num } },
          topSplit: { type: 'object', properties: { pieces: num, gap: num, dir: { type: 'string', enum: ['across', 'along'] } } },
          legTopBlock: num, legFootBlock: num,
          legProfile: { type: 'array', items: { type: 'object', properties: { at: num, size: num }, required: ['at', 'size'] } },
          taperStart: num, taperFoot: num,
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
    qa && `Answers:\n${qa}`,
    input.corrections?.length && `A reviewer compared a drawing of your last design with the photos. Fix these:\n${input.corrections.map(c => `- ${c}`).join('\n')}`
  ].filter(Boolean).join('\n\n')
  const img = (i: LoadedImage) => ({ type: 'image' as const, source: { type: 'base64' as const, media_type: i.mediaType, data: i.data } })
  const content: Anthropic.ContentBlockParam[] = [
    ...(input.images ?? []).slice(0, 4).map(img),
    ...(input.drawings?.length ? [{ type: 'text' as const, text: 'The store\'s dimension drawing: every number on it is exact.' }, ...input.drawings.slice(0, 2).map(img)] : []),
    { type: 'text', text }
  ]
  const out = await askTool(client, { model, max_tokens: 2500, system: RULES, knowledge: DESIGN_KNOWLEDGE, tools: [tool], messages: [{ role: 'user', content }] }, tool.name)
  return normalizeDesign(out, input.size)
}

// ---------------------------------------------------------------- pure, tested

const clamp = (v: unknown, lo: number, hi: number, d: number) => { const n = Number(v); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d }
const pick = <T extends string>(v: unknown, allowed: readonly T[], d: T): T => (allowed.includes(v as T) ? v as T : d)
const TABLE_USES = ['dining', 'coffee', 'console', 'side', 'desk', 'bench'] as const
/** Leg sizes you can make from home-center stock: 2x (1-1/2), ripped or glued 2x, 4x4 (3-1/2), glued-up blanks */
const snapLeg = (n: number) => Math.round(n * 4) / 4
/** Home-center tops are 3/4 (1x) or 1-1/2 (2x); thicker slabs aren't planned yet */
const snapThick = (n: number) => (n < 1.1 ? 0.75 : 1.5)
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
  // We build one fixed piece: never promise leaves or a set
  const rawName = typeof input?.name === 'string' ? input.name.replace(/\b(extension|extendable|expandable|extending|leaf|leaves|set)\b\s*/gi, '').replace(/\s+-(?=style|look)/gi, ' ').replace(/\s+/g, ' ').replace(/^-|\s-\s/g, ' ').trim() : ''
  const name = rawName ? (rawName[0]!.toUpperCase() + rawName.slice(1)).slice(0, 70) : 'Your build'

  if (kind === 'table') {
    const use = pick(input?.use, TABLE_USES, size.height < 22 ? 'coffee' : 'dining')
    const t = input?.table ?? {}
    const d = TABLE_DEFAULT[use]
    const maxOh = Math.min(size.width, size.depth) / 3
    const spec: TableSpec = {
      kind: 'table', use, size,
      top: { boards: pick(t.topBoards, ['wide', 'narrow'], 'wide'), overhangEnd: clamp(t.overhangEnd, 0, Math.min(14, size.width / 4), 1.5), overhangSide: clamp(t.overhangSide, 0, Math.min(8, maxOh), 1),
        ...(t.topThickness != null ? { thick: snapThick(clamp(t.topThickness, 0.75, 3, 1.5)) } : {}),
        ...(t.topEdge === 'bevel' || t.topEdge === 'round' ? { edge: t.topEdge as 'bevel' | 'round' } : {}),
        ...(Number(t.topCorner) > 0.2 ? { corner: Math.round(clamp(t.topCorner, 0.25, Math.min(14, size.depth / 2), 1) * 4) / 4 } : {}),
        ...(Number(t.topEnds) > 0 ? { ends: Math.round(clamp(t.topEnds, 2, Math.min(12, size.width / 6), 5.5) * 4) / 4 } : {}),
        ...(t.topSplit && Number(t.topSplit.pieces) > 1 ? { split: { pieces: Math.round(clamp(t.topSplit.pieces, 2, 8, 2)), gap: Math.round(clamp(t.topSplit.gap, 0.125, 2, 0.5) * 16) / 16, dir: pick(t.topSplit.dir, ['across', 'along'], 'across') } } : {}) },
      legs: { style: pick(t.legStyle, ['square', 'L', 'tapered', 'turned', 'sled', 'panel'], 'square'), inset: clamp(t.legInset, 0, 3, 0),
        ...(t.legSize != null ? { size: snapLeg(clamp(t.legSize, 1.5, Math.min(6, size.depth / 4), 2.5)) } : {}) },
      // Tables always get an apron: without one the legs have nothing to join
      apron: { height: [2.5, 3.5, 5.5].includes(Number(t.apronHeight)) ? Number(t.apronHeight) : t.apron === false ? 2.5 : d.apron, setback: 0.5 },
      lowerShelf: (t.lowerShelf ?? d.shelf) ? { height: clamp(t.lowerShelfHeight, 5, Math.max(6, size.height * 0.45), Math.min(10, size.height * 0.3)), gap: 0.5 } : null,
      stretchers: pick(t.stretchers, ['none', 'ends', 'H'], 'none')
    }
    if (spec.lowerShelf && spec.stretchers !== 'none') spec.stretchers = 'none' // the shelf rails do the stretchers' job
    if (spec.legs.style === 'sled' || spec.legs.style === 'panel') spec.stretchers = 'none' // the end frames brace it
    const legH = size.height - (spec.top.thick ?? 1.5)
    const shape = cleanShape(spec.legs.style, {
      topBlock: t.legTopBlock, footBlock: t.legFootBlock, taperStart: t.taperStart, foot: t.taperFoot, splay: t.legSplay, splayDir: t.legSplayDir,
      ...(['round', 'oval', 'octagon'].includes(t.legSection) ? { section: t.legSection } : {}),
      ...(t.legBracket && Number(t.legBracket.length) > 0.5 && Number(t.legBracket.height) > 0.5 ? { bracket: { length: Number(t.legBracket.length), height: Number(t.legBracket.height) } } : {}),
      profile: Array.isArray(t.legProfile) ? t.legProfile.slice(0, 16) : undefined
    } as any, spec.apron ? (spec.apron.height + 0.5) / legH : 0.12)
    if (shape) spec.legs.shape = shape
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

export interface StoreMeasure { label: string, inches: number, what?: string, certain?: boolean }

/**
 * Store numbers win. After the design step, any size the store's drawing states outright replaces the
 * design's guess: the width of leaves or end boards, and where the legs stand (their spread at the floor).
 */
export function applyStoreNumbers(result: DesignResult, measures: StoreMeasure[]): DesignResult {
  if (!('spec' in result) || result.spec.kind !== 'table') return result
  const spec = structuredClone(result.spec) as Extract<typeof result.spec, { kind: 'table' }>
  const { width: W, depth: D, height: H } = spec.size
  // Leaves or end boards
  const leaf = measures.find(m => /\b(leaf|leaves|end board|breadboard)\b/i.test(m.label) && m.inches >= 2 && m.inches <= W / 4)
  if (leaf && spec.top.ends) spec.top.ends = Math.round(leaf.inches * 16) / 16
  // Leg spread at the floor, outside to outside: the longer one runs the length, the shorter the depth
  const spreads = measures.filter(m => m.what === 'spacing' && m.certain !== false).map(m => m.inches).sort((a, b) => b - a)
  const along = spreads.find(v => v < W - 1 && v > W * 0.35)
  const across = spreads.find(v => v !== along && v < D - 0.5 && v > D * 0.35)
  const sh = spec.legs.shape
  const s = spec.legs.size ?? 2.5
  const legH = H - (spec.top.thick ?? 1.5)
  const off = sh?.splay ? legH * Math.tan(sh.splay * Math.PI / 180) : 0
  const dir = sh?.splayDir ?? 'both'
  const taperIn = sh?.foot && sh.foot < 1 ? (s - s * sh.foot) / 2 : 0
  const r16 = (n: number) => Math.round(n * 16) / 16
  // The foot's outer face sits `off` further out than the top of the leg, less the taper
  if (along) {
    const floor = (W - along) / 2
    spec.top.overhangEnd = r16(Math.max(0, floor + (dir !== 'depth' ? off : 0) - taperIn))
    spec.legs.inset = 0
  }
  if (across) {
    const floor = (D - across) / 2
    spec.top.overhangSide = r16(Math.max(0, floor + (dir !== 'length' ? off : 0) - taperIn))
    spec.legs.inset = 0
  }
  return { ...result, spec }
}
