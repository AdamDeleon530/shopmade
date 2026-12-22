import Anthropic from '@anthropic-ai/sdk'
import { and, count, eq, gt } from 'drizzle-orm'
import type { PhotoCheck } from '#shared/types/photoCheck'
import type { ProductDimensions } from '#shared/types/product'
import { fetchImage, imageFromDataUrl, type LoadedImage } from '../../utils/safeFetch'
import { createHash, timingSafeEqual } from 'node:crypto'
import { desc } from 'drizzle-orm'
/** Bump when the photo readers change in a way that should re-read cached store links */
const READER_VERSION = 3
import { readPhotos, reconcileReadings, reviewQuestions, sizeLine, type ReadingContext } from '../../utils/photoReader'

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

const CACHE_DAYS = 30

/**
 * POST /api/photo-check -> PhotoCheck & { cached }
 * No sign-in needed. A store link's check is shared: everyone who pastes it after the first person gets it instantly.
 * New checks are limited per visitor and per site each day.
 */
export default defineEventHandler(async (event): Promise<PhotoCheck & { cached: boolean }> => {
  const session = await getUserSession(event)
  const user = session.user
  const config = useRuntimeConfig(event)
  const db = useDb()
  const body = await readBody<Body>(event)
  const hasUploads = Array.isArray(body?.images) && body.images.length > 0

  // Shared result for a store link (uploads are always read fresh)
  if (body?.url && !hasUploads) {
    const url = targetFromPath(String(body.url), [getRequestHost(event, { xForwardedHost: true }).split(':')[0]!])
    if (url) {
      const [hit] = await db.select().from(schema.photoChecks)
        .where(and(eq(schema.photoChecks.sourceUrl, url), gt(schema.photoChecks.createdAt, new Date(Date.now() - CACHE_DAYS * 864e5))))
        .orderBy(desc(schema.photoChecks.createdAt)).limit(1)
      // Only reuse checks the reviewer finished; older ones (before the reviewer) run again
      // Only reuse checks made by the current readers (the reviewer, the part checklist, the woodworking reference)
      if (hit?.result?.parts && Array.isArray(hit.result.decisions) && (hit.result.readerVersion ?? 1) >= READER_VERSION) return { ...hit.result, cached: true }
    }
  }

  const apiKey = config.anthropicApiKey || process.env.ANTHROPIC_API_KEY
  if (!apiKey) throw createError({ statusCode: 503, statusMessage: 'The photo check is not set up yet.' })

  const ip = getRequestIP(event, { xForwardedFor: true }) ?? 'unknown'
  const requester = user?.id ?? `ip:${createHash('sha256').update(`${ip}:${process.env.NUXT_APP_SECRET ?? ''}`).digest('hex').slice(0, 24)}`
  const since = new Date(Date.now() - 24 * 60 * 60 * 1000)
  const [mine] = await db.select({ n: count() }).from(schema.photoChecks).where(and(eq(schema.photoChecks.requester, requester), gt(schema.photoChecks.createdAt, since)))
  const [site] = await db.select({ n: count() }).from(schema.photoChecks).where(gt(schema.photoChecks.createdAt, since))
  const limit = Number(user ? config.photoChecksPerDay : config.photoChecksPerVisitor)
  // Our own test runs (scripts/eval-designs.mjs) send a private token and skip the per-person limit; the site cap still holds
  const evalToken = process.env.EVAL_TOKEN
  const sent = getHeader(event, 'x-shopmade-eval')
  const isEval = !!evalToken && evalToken.length >= 32 && !!sent && sent.length === evalToken.length && timingSafeEqual(Buffer.from(sent), Buffer.from(evalToken))
  if (!isEval && (mine?.n ?? 0) >= limit) {
    throw createError({ statusCode: 429, statusMessage: user ? `You've used today's ${limit} photo checks. More open up tomorrow.` : `You've used today's ${limit} free photo checks. Sign in for more, or come back tomorrow.` })
  }
  if ((site?.n ?? 0) >= Number(config.photoChecksSiteCap)) {
    throw createError({ statusCode: 429, statusMessage: 'Shopmade is very busy today. Links other people already checked still work; try a new one tomorrow.' })
  }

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
  // Size is context for the readers, never something they estimate; without it they still describe the parts
  ctx.sizeLine = sizeLine(dims, fromUser ? 'from the listing and the customer' : 'from the listing')

  const client = new Anthropic({ apiKey, maxRetries: 2, timeout: 90_000 })
  const model = String(config.photoModel)
  let combined
  try {
    const [a, b] = await Promise.all([readPhotos(client, model, images, ctx, 'a'), readPhotos(client, model, images, ctx, 'b')])
    combined = await reconcileReadings(client, model, a, b, ctx)
    // The reviewer answers every question so the customer gets a finished plan
    const decisions = await reviewQuestions(client, model, images, combined.questions, combined.parts, ctx)
    combined = { ...combined, decisions, readerVersion: READER_VERSION }
  } catch (e) {
    console.error('[photo-check]', e)
    throw createError({ statusCode: 502, statusMessage: 'The photo check didn\'t finish. Try again in a minute.' })
  }

  const [row] = await db.insert(schema.photoChecks).values({
    userId: user?.id ?? null, requester, sourceUrl: hasUploads ? null : sourceUrl, dims, model,
    images: hasUploads ? (body!.images as string[]).slice(0, MAX_PHOTOS) : null,
    result: { id: '', ...combined, photoCount: images.length, createdAt: new Date().toISOString() }
  }).returning({ id: schema.photoChecks.id, createdAt: schema.photoChecks.createdAt })

  const result: PhotoCheck = { ...combined, id: row!.id, photoCount: images.length, createdAt: row!.createdAt.toISOString() }
  await db.update(schema.photoChecks).set({ result }).where(eq(schema.photoChecks.id, row!.id))
  return { ...result, cached: false }
})
