import Anthropic from '@anthropic-ai/sdk'
import { and, count, eq, gt } from 'drizzle-orm'
import type { PhotoCheck } from '#shared/types/photoCheck'
import type { ProductDimensions } from '#shared/types/product'
import { fetchImage, imageFromDataUrl, type LoadedImage } from '../../utils/safeFetch'
import { readPhotos, reconcileReadings, sizeLine, type ReadingContext } from '../../utils/photoReader'

interface Body {
  /** Store link: photos are read from the listing on the server */
  url?: string
  /** Or uploaded photos/screenshots as data URLs, resized in the browser (max 4) */
  images?: string[]
  /** Rough size in inches, required when the listing has none */
  size?: { width?: number, depth?: number, height?: number }
  /** A known object in the photos, e.g. "48-quart cooler, 24 x 14 x 15 in" */
  sizingObject?: string
  /** What it is, for uploads */
  item?: string
  /** "diagram" when the size came from the store's drawing; piece = which piece of a set */
  sizeFrom?: string
  piece?: string
}

const MAX_PHOTOS = 4

/** POST /api/photo-check -> PhotoCheck (signed-in users; daily limit) */
export default defineEventHandler(async (event): Promise<PhotoCheck> => {
  const { user } = await requireUserSession(event)
  const config = useRuntimeConfig(event)
  const apiKey = config.anthropicApiKey || process.env.ANTHROPIC_API_KEY
  if (!apiKey) throw createError({ statusCode: 503, statusMessage: 'The photo check is not set up yet.' })

  const db = useDb()
  const since = new Date(Date.now() - 24 * 60 * 60 * 1000)
  const [used] = await db.select({ n: count() }).from(schema.photoChecks).where(and(eq(schema.photoChecks.userId, user.id), gt(schema.photoChecks.createdAt, since)))
  if ((used?.n ?? 0) >= Number(config.photoChecksPerDay)) {
    throw createError({ statusCode: 429, statusMessage: `You've used today's ${config.photoChecksPerDay} photo checks. More open up tomorrow.` })
  }

  const body = await readBody<Body>(event)
  let images: LoadedImage[] = []
  let sourceUrl: string | null = null
  const ctx: ReadingContext = { sizingObject: body?.sizingObject ? String(body.sizingObject).slice(0, 160) : undefined }
  let dims: ProductDimensions | undefined

  if (body?.url) {
    const url = targetFromPath(String(body.url), [getRequestHost(event, { xForwardedHost: true }).split(':')[0]!])
    if (!url) throw createError({ statusCode: 400, statusMessage: 'That is not a product link we can read.' })
    const product = await cachedListing(event, url)
    sourceUrl = url
    Object.assign(ctx, {
      title: product.title, store: product.store, materials: product.materials,
      measurements: [
        ...(product.measurements ?? []).slice(0, 20).map(m => `${m.label}: ${m.inches != null ? `${m.inches} in` : m.text}`),
        ...drawingLines(await cachedDrawings(product), body.piece)
      ]
    })
    if (body.piece) ctx.title = `${product.title}: building the ${String(body.piece).slice(0, 60).toLowerCase()} only`
    dims = product.dims
    if (!product.blocked) {
      const loaded = await Promise.all(product.photos.slice(0, MAX_PHOTOS + 2).map(src => fetchImage(src, config.botContact)))
      images = loaded.filter((x): x is LoadedImage => !!x).slice(0, MAX_PHOTOS)
    }
  }
  // Uploaded photos or screenshots (also used when a store blocks us)
  const uploads = Array.isArray(body?.images) ? body.images.slice(0, MAX_PHOTOS).map(imageFromDataUrl).filter((x): x is LoadedImage => !!x) : []
  if (uploads.length) images = uploads
  if (body?.item && !ctx.title) ctx.title = String(body.item).slice(0, 120)

  if (!images.length) {
    throw createError({ statusCode: 422, statusMessage: sourceUrl ? 'We couldn\'t download this store\'s photos. Upload screenshots instead.' : 'Add at least one photo.' })
  }

  // Size first: the readers never estimate overall dimensions. Store numbers win; the customer fills gaps.
  dims = body?.sizeFrom === 'diagram' ? sizeFromDrawing(body.size, body.piece) : mergeDims(dims, body?.size)
  const fromUser = dims && [dims.width, dims.depth, dims.height].some(d => d?.source === 'user')
  ctx.sizeLine = sizeLine(dims, fromUser ? 'from the listing and the customer' : 'from the listing')
  if (!ctx.sizeLine && !ctx.sizingObject) {
    throw createError({ statusCode: 422, statusMessage: 'Add the width, depth and height (rough inches are fine), or tell us about something in the photo with a known size.' })
  }

  const client = new Anthropic({ apiKey, maxRetries: 2, timeout: 90_000 })
  const model = String(config.photoModel)
  let combined
  try {
    const [a, b] = await Promise.all([readPhotos(client, model, images, ctx, 'a'), readPhotos(client, model, images, ctx, 'b')])
    combined = await reconcileReadings(client, model, a, b, ctx)
  } catch (e) {
    console.error('[photo-check]', e)
    throw createError({ statusCode: 502, statusMessage: 'The photo check didn\'t finish. Try again in a minute.' })
  }

  const [row] = await db.insert(schema.photoChecks).values({
    userId: user.id, sourceUrl, dims, model,
    result: { id: '', ...combined, photoCount: images.length, createdAt: new Date().toISOString() }
  }).returning({ id: schema.photoChecks.id, createdAt: schema.photoChecks.createdAt })

  const result: PhotoCheck = { ...combined, id: row!.id, photoCount: images.length, createdAt: row!.createdAt.toISOString() }
  await db.update(schema.photoChecks).set({ result }).where(eq(schema.photoChecks.id, row!.id))
  return result
})
