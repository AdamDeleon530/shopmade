import type { Product } from '#shared/types/product'

/** POST /api/extract  { url }  ->  Product (never an error for store problems; see Product.blocked) */
export default defineEventHandler(async (event): Promise<Product> => {
  const body = await readBody<{ url?: string }>(event)
  const url = targetFromPath(String(body?.url ?? ''), [getRequestHost(event, { xForwardedHost: true }).split(':')[0]!])
  if (!url) {
    throw createError({ statusCode: 400, statusMessage: 'That is not a product link we can read. Paste a link that starts with https://' })
  }
  return cachedListing(event, url)
})

