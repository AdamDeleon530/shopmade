import type { ProductDimensions } from '#shared/types/product'

interface Body {
  url?: string
  /** Inches, only when the listing had no size */
  size?: { width?: number, depth?: number, height?: number }
}

const okInches = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n) && n > 0 && n <= 400

/** POST /api/plans { url, size? } -> saves (or updates) a plan for the signed-in user */
export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const body = await readBody<Body>(event)
  const url = targetFromPath(String(body?.url ?? ''), [getRequestHost(event, { xForwardedHost: true }).split(':')[0]!])
  if (!url) throw createError({ statusCode: 400, statusMessage: 'That is not a product link we can read.' })

  // Re-read the listing on the server; never trust product data sent by the browser.
  const product = await cachedListing(event, url)
  if (product.blocked) throw createError({ statusCode: 422, statusMessage: 'We could not read that store page, so there is nothing to save yet.' })

  let dims: ProductDimensions | undefined = product.dims
  if (!dims) {
    const s = body?.size
    if (!s || !okInches(s.width) || !okInches(s.depth) || !okInches(s.height)) {
      throw createError({ statusCode: 422, statusMessage: 'Add the width, depth and height in inches before saving.' })
    }
    dims = { width: { value: s.width, source: 'user' }, depth: { value: s.depth, source: 'user' }, height: { value: s.height, source: 'user' } }
  }

  const values = { userId: user.id, sourceUrl: url, store: product.store, title: product.title || product.store, product, dims }
  const [plan] = await useDb().insert(schema.plans).values(values)
    .onConflictDoUpdate({ target: [schema.plans.userId, schema.plans.sourceUrl], set: { ...values, updatedAt: new Date() } })
    .returning({ id: schema.plans.id })
  setResponseStatus(event, 201)
  return plan
})
