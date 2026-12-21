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
}

const okInches = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n) && n > 0 && n <= 400
const userDims = (s: Body['size']): ProductDimensions | undefined =>
  s && okInches(s.width) && okInches(s.depth) && okInches(s.height)
    ? { width: { value: s.width, source: 'user' }, depth: { value: s.depth, source: 'user' }, height: { value: s.height, source: 'user' } }
    : undefined

/** POST /api/plans -> saves (or updates) a plan for the signed-in user */
export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const body = await readBody<Body>(event)
  const db = useDb()

  // The photo check must belong to this user; answers are kept only for its questions.
  let check: typeof schema.photoChecks.$inferSelect | undefined
  if (body?.checkId) {
    if (!/^[0-9a-f-]{36}$/i.test(body.checkId)) throw createError({ statusCode: 400, statusMessage: 'Unknown photo check.' })
    ;[check] = await db.select().from(schema.photoChecks).where(and(eq(schema.photoChecks.id, body.checkId), eq(schema.photoChecks.userId, user.id))).limit(1)
    if (!check) throw createError({ statusCode: 404, statusMessage: 'Unknown photo check.' })
  }
  const answers: PhotoAnswers = {}
  for (const q of check?.result.questions ?? []) {
    const a = body?.answers?.[q.id]
    if (typeof a === 'string' && a.trim()) answers[q.id] = a.trim().slice(0, 200)
  }

  let sourceUrl: string, product: Product, dims: ProductDimensions | undefined
  if (body?.url) {
    const url = targetFromPath(String(body.url), [getRequestHost(event, { xForwardedHost: true }).split(':')[0]!])
    if (!url) throw createError({ statusCode: 400, statusMessage: 'That is not a product link we can read.' })
    // Re-read the listing on the server; never trust product data sent by the browser.
    product = await cachedListing(event, url)
    if (product.blocked && !check) throw createError({ statusCode: 422, statusMessage: 'We could not read that store page. Run a photo check with screenshots first.' })
    sourceUrl = url
    dims = product.dims ?? check?.dims ?? userDims(body.size)
  } else if (check) {
    sourceUrl = `upload:${check.id}`
    product = { url: '', store: 'Your photos', title: check.result.item, photos: [], materials: [], sources: [] }
    dims = check.dims ?? userDims(body?.size)
  } else {
    throw createError({ statusCode: 400, statusMessage: 'Paste a product link or run a photo check first.' })
  }
  if (!dims) throw createError({ statusCode: 422, statusMessage: 'Add the width, depth and height in inches before saving.' })

  const title = product.title || check?.result.item || product.store
  const openQuestions = (check?.result.questions ?? []).filter(q => !answers[q.id]).length
  const status = check ? (openQuestions ? 'checking' : 'ready') : 'draft'
  const values = { userId: user.id, sourceUrl, store: product.store, title, product, dims, checkId: check?.id ?? null, answers: check ? answers : null, status } as const

  const [plan] = await db.insert(schema.plans).values(values)
    .onConflictDoUpdate({ target: [schema.plans.userId, schema.plans.sourceUrl], set: { ...values, updatedAt: new Date() } })
    .returning({ id: schema.plans.id, status: schema.plans.status })
  setResponseStatus(event, 201)
  return plan
})
