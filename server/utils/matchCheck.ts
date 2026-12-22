import type Anthropic from '@anthropic-ai/sdk'
import { Resvg } from '@resvg/resvg-js'
import type { DesignSpec, Plan } from '../../shared/types/plan'
import { frontSvg, isoSvg } from '../../shared/utils/engine/svgString'
import { describeDesign } from '../../shared/utils/engine/describe'
import { askTool } from './askTool'
import { REVIEW_KNOWLEDGE } from '../knowledge'
import type { LoadedImage } from './safeFetch'

/**
 * The match check: a reviewer looks at drawings of the design next to the customer's photos and
 * says what doesn't match. Differences that the design options can fix go back to the design writer
 * once; the rest are listed for the customer so nothing is silently wrong.
 */
export interface MatchResult {
  /** 0 to 100: how closely the drawing matches the photos, by the reviewer's judgment */
  score: number
  matches: string[]
  /** Things to change in the design, in plain words the design writer can act on */
  fixes: string[]
  /** Things the plan can't show (carvings, curves, metal parts), told to the customer */
  cannot: string[]
}

const RULES = `You are the last check before a customer sees a furniture plan. The design must match the piece in the photos;
a plan that looks generic or "close enough" makes us look like a cheap knockoff, so be strict.

The first images are the customer's photos. The last two are our drawings of the design: a front view and a 3D view.
Our drawings are simple line drawings; ignore color, wood grain, finish, hardware styling and camera angle.
A store's photos can include other pieces or versions (a different base, chairs). Judge against the photos that match the
store's dimension drawing, which shows the exact piece.

Compare the build, part by part:
- overall proportions (length to height to depth)
- supports: how many and what kind: four posts, sled frames (two uprights on a floor runner at each end), or solid slab
  ends. Extra or missing legs are the worst mistake. Then size, shape (square, tapered, turned profile, blocks at top and
  foot), cross-section (square or round: a round leg drawn square, or the reverse, is a fix), curved brackets where legs meet the apron, lean (splay), and where they sit
  (at the corners or set in). Compare each leg's width at the top with its width
  at the floor in both the photo and our drawing: a tapered leg drawn straight is a fix ("Legs taper from 3 inches at the
  top to about 1-1/2 inches at the floor").
- top: corners (sharp or rounded, and how round), thickness, edge (square, rounded or beveled underneath: a flat edge face with crisp corners is square; chair backs and other
  pieces behind the top are not part of its edge), overhangs, whether it is one piece or separate pieces with gaps
  (across the middle, or running the length), and boards across the ends (breadboard ends)
- aprons, lower shelf (height, slats or solid), stretchers, drawers, doors and their layout

- matches: what already matches, short.
- fixes: each difference our design can change, as a precise instruction with numbers: "Legs are thicker: about 4 inches
  square", "Legs lean out about 6 degrees", "Top is two pieces with a 1/2 inch gap running the length, closed by 6 inch boards across each end", "No stretchers".
- cannot: differences the plan can't draw (carvings, curved parts, metal, round tops). Short.
- score: 0 to 100 for how closely the drawing matches the build in the photos. 90+ only when a customer would call it the
  same piece.
Sizes: when the store gives a drawing or measurements, check every number we use against them (overall size, end boards or
leaves, gaps, leg size, top thickness, overhangs, heights). Any size off by more than 1/4 inch is a fix, with the store's number.
Never invent differences, and never list color, finish or wood species.
- Say the store lists something only when the store text or drawing given here actually says it. Never credit the store
  for a detail you only saw, or think you saw, in a photo.
`

const tool: Anthropic.Tool = {
  name: 'record_match',
  description: 'Record how well the drawing matches the photos.',
  input_schema: {
    type: 'object',
    properties: {
      score: { type: 'number' },
      matches: { type: 'array', items: { type: 'string' }, description: 'Each match as one short sentence' },
      fixes: { type: 'array', items: { type: 'string' }, description: 'Each change as one instruction with numbers; required whenever score is under 90' },
      cannot: { type: 'array', items: { type: 'string' }, description: 'Each difference the plan cannot draw, one short sentence' }
    },
    required: ['score', 'matches', 'fixes', 'cannot']
  }
}

export function renderPng(svg: string): string {
  return new Resvg(svg, { fitTo: { mode: 'width', value: 640 }, background: '#ffffff' }).render().asPng().toString('base64')
}

export async function matchCheck(client: Anthropic, model: string, photos: LoadedImage[], plan: Plan, drawings: LoadedImage[] = [], measurements: string[] = []): Promise<MatchResult> {
  const renders = [frontSvg(plan), isoSvg(plan)].map(renderPng)
  const content: Anthropic.ContentBlockParam[] = [
    ...photos.slice(0, 4).map(img => ({ type: 'image' as const, source: { type: 'base64' as const, media_type: img.mediaType, data: img.data } })),
    { type: 'text', text: 'Above: the customer\'s photos. Next: our front view, then our 3D view.' },
    ...renders.map(d => ({ type: 'image' as const, source: { type: 'base64' as const, media_type: 'image/png' as const, data: d } })),
    ...(drawings.length ? [{ type: 'text' as const, text: 'The store\'s dimension drawing (numbers on it are exact):' }, ...drawings.slice(0, 2).map(d => ({ type: 'image' as const, source: { type: 'base64' as const, media_type: d.mediaType, data: d.data } }))] : []),
    { type: 'text', text: [
      `Our design, in words:\n${describeDesign(plan.spec).map(d => `- ${d.label}: ${d.text}`).join('\n')}`,
      `Our design, as data: ${describe(plan.spec)}`,
      `Our parts (inches): ${plan.parts.map(p => `${p.name} x${p.qty}: ${p.t} x ${p.w} x ${p.l}`).join('; ')}`,
      measurements.length ? `Store measurements:\n${measurements.join('\n')}` : ''
    ].filter(Boolean).join('\n\n') }
  ]
  const out = await askTool(client, { model, max_tokens: 3000, system: RULES, knowledge: REVIEW_KNOWLEDGE, tools: [tool], messages: [{ role: 'user', content }] }, tool.name)
  const m = normalizeMatch(out)
  if (m.score < 90 && !m.fixes.length && !m.matches.length) console.warn('[match] empty lists from the reviewer', JSON.stringify(out).slice(0, 1500))
  return m
}

function describe(s: DesignSpec): string {
  return JSON.stringify(s.kind === 'table'
    ? { kind: s.kind, size: s.size, legs: { style: s.legs.style, size: s.legs.size, shape: s.legs.shape && { section: s.legs.shape.section ?? 'square', foot: s.legs.shape.foot, splay: s.legs.shape.splay, splayDir: s.legs.shape.splayDir, bracket: s.legs.shape.bracket } }, top: s.top, apron: s.apron, lowerShelf: s.lowerShelf, stretchers: s.stretchers }
    : { kind: s.kind, size: s.size, base: s.base, top: s.top, bays: s.bays, shelves: s.shelves })
}

/** Lists can arrive as arrays of strings, a JSON string, a bulleted string, or arrays of objects */
function list(v: unknown, n: number): string[] {
  let a: unknown = v
  if (typeof a === 'string') {
    const t = a.trim()
    try { a = JSON.parse(t) } catch { a = t.split(/\n+|;\s+(?=[A-Z])/).map(x => x.replace(/^\s*[-*•\d.)]+\s*/, '')) }
  }
  if (!Array.isArray(a)) return []
  return a.map((x) => {
    if (typeof x === 'string') return x
    if (x && typeof x === 'object') return Object.values(x).filter(y => typeof y === 'string' || typeof y === 'number').join(': ')
    return ''
  }).map(x => x.trim()).filter(Boolean).map(x => x.slice(0, 220)).slice(0, n)
}
export function normalizeMatch(input: any): MatchResult {
  const score = Number(input?.score)
  return { score: Number.isFinite(score) ? Math.max(0, Math.min(100, Math.round(score))) : 50, matches: list(input?.matches, 8), fixes: list(input?.fixes, 8), cannot: list(input?.cannot, 6) }
}
