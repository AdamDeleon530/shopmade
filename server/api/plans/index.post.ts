import { and, eq } from 'drizzle-orm'
import type { PhotoAnswers } from '#shared/types/photoCheck'
import type { Product, ProductDimensions } from '#shared/types/product'

interface Body {
  /** Store link (omit for plans made from uploaded photos) */
  url?: string
  /** Inches, only when the listing had no size */
  size?: { width?: number, depth?: number, height?: number }
  /** Photo check to attach, and the customer's answers to its questions */
  checkId?: string
  answers?: PhotoAnswers
  /** "diagram" when the size came from the store's drawing; piece = which piece of a set */
  sizeFrom?: string
  piece?: string
  /** The design and price tier the customer is looking at */
  spec?: unknown
  tier?: string
}

/** POST /api/plans -> saves (or updates) a plan for the signed-in user */
export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const body = await readBody<Body>(event)
  const db = useDb()

  // The photo check must belong to this user; answers are kept only for its questions.
  let check: typeof schema.photoChecks.$inferSelect | undefined
  if (body?.checkId) {
    if (!/^[0-9a-f-]{36}$/i.test(body.checkId)) throw createError({ statusCode: 400, statusMessage: 'Unknown photo check.' })
    ;[check] = await db.select().from(schema.photoChecks).where(eq(schema.photoChecks.id, body.checkId)).limit(1)
    if (!check || (check.userId && check.userId !== user.id)) throw createError({ statusCode: 404, statusMessage: 'Unknown photo check.' })
  }

  let sourceUrl: string, product: Product, dims: ProductDimensions | undefined
  if (body?.url) {
    const url = targetFromPath(String(body.url), [getRequestHost(event, { xForwardedHost: true }).split(':')[0]!])
    if (!url) throw createError({ statusCode: 400, statusMessage: 'That is not a product link we can read.' })
    // Re-read the listing on the server; never trust product data sent by the browser.
    product = await cachedListing(event, url)
    if (product.blocked && !check) throw createError({ statusCode: 422, statusMessage: 'We could not read that store page. Run a photo check with screenshots first.' })
    sourceUrl = url
    dims = body.sizeFrom === 'diagram' ? sizeFromDrawing(body.size, body.piece) : (mergeDims(product.dims, body.size) ?? check?.dims ?? undefined)
    const drawings = await cachedDrawings(product)
    if (drawings.length) product = { ...product, drawings }
  } else if (check) {
    sourceUrl = `upload:${check.id}`
    product = { url: '', store: 'Your photos', title: check.result.item, photos: [], materials: [], sources: [] }
    dims = check.dims ?? mergeDims(undefined, body?.size)
  } else {
    throw createError({ statusCode: 400, statusMessage: 'Paste a product link or run a photo check first.' })
  }
  if (!dims) throw createError({ statusCode: 422, statusMessage: 'Add the width, depth and height in inches before saving.' })

  // Keep answers only for questions we actually asked: photo check and drawing questions
  const asked = [...(check?.result.questions ?? []), ...(product.drawings ?? []).flatMap(d => d.questions)]
  const answers: PhotoAnswers = {}
  for (const q of asked) {
    const a = body?.answers?.[q.id]
    if (typeof a === 'string' && a.trim()) answers[q.id] = a.trim().slice(0, 200)
  }
  // One plan per piece of a set (the table and a chair from the same link are separate plans)
  if (body?.piece && body.url) {
    const name = String(body.piece).slice(0, 60)
    product = { ...product, title: `${product.title} (${name})` }
    sourceUrl = `${sourceUrl}#piece=${encodeURIComponent(name)}`
  }

  const title = product.title || check?.result.item || product.store
  const openQuestions = (check?.result.questions ?? []).filter(q => !answers[q.id]).length
  const status = check ? (openQuestions ? 'checking' : 'ready') : 'draft'
  const tier = (['budget', 'mid', 'premium'] as const).find(t => t === body?.tier) ?? null
  const spec = body?.spec && typeof body.spec === 'object' && JSON.stringify(body.spec).length < 20_000 ? body.spec as any : null
  const values = { userId: user.id, sourceUrl, store: product.store, title, product, dims, checkId: check?.id ?? null, answers: Object.keys(answers).length ? answers : null, status, spec, tier } as const

  const [plan] = await db.insert(schema.plans).values(values)
    .onConflictDoUpdate({ target: [schema.plans.userId, schema.plans.sourceUrl], set: { ...values, updatedAt: new Date() } })
    .returning({ id: schema.plans.id, status: schema.plans.status })
  setResponseStatus(event, 201)
  return plan
})
