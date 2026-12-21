import { createHash } from 'node:crypto'
import Anthropic from '@anthropic-ai/sdk'
import { count, eq } from 'drizzle-orm'
import type { PhotoCheck } from '#shared/types/photoCheck'
import type { Size } from '#shared/types/plan'
import { writeDesign, type DesignResult } from '../utils/specWriter'
import { normalizeDecisions } from '../utils/photoReader'

interface Body {
  checkId?: string
  /** Customer's changes to the reviewer's decisions, by question id */
  answers?: Record<string, string>
  /** Overall size, when known (listing, drawing piece or typed) */
  size?: { width?: number, depth?: number, height?: number }
  piece?: string
}

const okIn = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n) && n > 0 && n <= 400
const MAX_PER_CHECK = 40

/** POST /api/design -> DesignResult. No sign-in; shared by everyone with the same check, answers, size and piece. */
export default defineEventHandler(async (event): Promise<DesignResult & { cached: boolean }> => {
  const body = await readBody<Body>(event)
  if (!body?.checkId || !/^[0-9a-f-]{36}$/i.test(body.checkId)) throw createError({ statusCode: 400, statusMessage: 'Run the photo check first.' })
  const db = useDb()
  const [row] = await db.select().from(schema.photoChecks).where(eq(schema.photoChecks.id, body.checkId)).limit(1)
  // Store-link checks are shared; a signed-in user's own uploads stay theirs
  if (!row || (row.userId && !row.sourceUrl && row.userId !== (await getUserSession(event)).user?.id)) throw createError({ statusCode: 404, statusMessage: 'Photo check not found.' })
  const stored: PhotoCheck = row.result
  // Checks saved before the reviewer existed get the same simplest-build answers the page shows
  const check: PhotoCheck = Array.isArray(stored.decisions) ? stored : { ...stored, decisions: normalizeDecisions({ decisions: [] }, stored.questions) }

  const asked = new Set(check.questions.map(q => q.id))
  const answers = Object.fromEntries(Object.entries(body.answers ?? {}).filter(([k, v]) => asked.has(k) && typeof v === 'string' && v.length <= 200).sort())
  const s = body.size
  const size: Size | undefined = s && okIn(s.width) && okIn(s.depth) && okIn(s.height) ? { width: s.width, depth: s.depth, height: s.height } : undefined
  const piece = typeof body.piece === 'string' ? body.piece.slice(0, 60) : undefined
  const key = createHash('sha256').update(JSON.stringify({ v: 1, check: row.id, answers, size, piece })).digest('hex')

  const [hit] = await db.select().from(schema.designs).where(eq(schema.designs.key, key)).limit(1)
  if (hit) return { ...(hit.spec as DesignResult), cached: true }

  const [n] = await db.select({ n: count() }).from(schema.designs).where(eq(schema.designs.checkId, row.id))
  if ((n?.n ?? 0) >= MAX_PER_CHECK) throw createError({ statusCode: 429, statusMessage: 'Too many changes to this plan today. Try again tomorrow.' })

  const config = useRuntimeConfig(event)
  const apiKey = config.anthropicApiKey || process.env.ANTHROPIC_API_KEY
  if (!apiKey) throw createError({ statusCode: 503, statusMessage: 'Plans are not set up yet.' })

  // Everything we know about the product: title, spec measurements and the store's drawing
  let title = check.item
  let measurements: string[] = []
  let knownSize = size
  if (row.sourceUrl) {
    const product = await cachedListing(event, row.sourceUrl)
    title = product.title || title
    measurements = (product.measurements ?? []).slice(0, 20).map(m => `${m.label}: ${m.inches != null ? `${m.inches} in` : m.text}`)
    measurements.push(...drawingLines(await cachedDrawings(product), piece))
    knownSize ??= mergeDims(product.dims, undefined) ? { width: product.dims!.width!.value, depth: product.dims!.depth!.value, height: product.dims!.height!.value } : undefined
  } else if (row.dims?.width && row.dims.depth && row.dims.height) {
    knownSize ??= { width: row.dims.width.value, depth: row.dims.depth.value, height: row.dims.height.value }
  }

  let result: DesignResult
  try {
    const client = new Anthropic({ apiKey, maxRetries: 2, timeout: 60_000 })
    result = await writeDesign(client, String(config.photoModel), { title, check, answers, size: knownSize, piece, measurements })
  } catch (e) {
    console.error('[design]', e)
    throw createError({ statusCode: 502, statusMessage: 'The plan didn\'t finish. Try again in a minute.' })
  }
  await db.insert(schema.designs).values({ key, checkId: row.id, spec: result }).onConflictDoNothing()
  return { ...result, cached: false }
})
