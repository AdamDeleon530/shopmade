import { createHash } from 'node:crypto'
import Anthropic from '@anthropic-ai/sdk'
import { and, count, eq, gt, inArray } from 'drizzle-orm'
import type { DiagramReading } from '#shared/types/diagram'
import { fetchImage } from '../utils/safeFetch'
import { diagramFetchUrl, diagramKey, readDiagram } from '../utils/diagramReader'

/**
 * POST /api/diagram { url } -> { readings, limited?, unavailable? }
 * Reads the dimension drawings found on a product page. Each drawing is read once and shared.
 */
export default defineEventHandler(async (event): Promise<{ readings: DiagramReading[], limited?: boolean, unavailable?: boolean }> => {
  const body = await readBody<{ url?: string }>(event)
  const url = targetFromPath(String(body?.url ?? ''), [getRequestHost(event, { xForwardedHost: true }).split(':')[0]!])
  if (!url) throw createError({ statusCode: 400, statusMessage: 'That is not a product link we can read.' })

  const product = await cachedListing(event, url)
  const diagrams = (product.diagrams ?? []).slice(0, 2)
  if (!diagrams.length) return { readings: [] }

  const config = useRuntimeConfig(event)
  const db = useDb()
  const keys = diagrams.map(diagramKey)
  const cached = await db.select().from(schema.diagramReads).where(inArray(schema.diagramReads.imageKey, keys))
  const byKey = new Map(cached.map(r => [r.imageKey, r.result]))
  const missing = diagrams.filter(d => !byKey.has(diagramKey(d)))

  let limited = false
  let unavailable = false
  if (missing.length) {
    const apiKey = config.anthropicApiKey || process.env.ANTHROPIC_API_KEY
    const session = await getUserSession(event)
    const ip = getRequestIP(event, { xForwardedFor: true }) ?? 'unknown'
    const requester = session.user?.id ?? `ip:${createHash('sha256').update(`${ip}:${config.appSecret ?? process.env.NUXT_APP_SECRET ?? ''}`).digest('hex').slice(0, 24)}`
    const since = new Date(Date.now() - 24 * 60 * 60 * 1000)
    const [mine] = await db.select({ n: count() }).from(schema.diagramReads).where(and(eq(schema.diagramReads.requester, requester), gt(schema.diagramReads.createdAt, since)))
    const [site] = await db.select({ n: count() }).from(schema.diagramReads).where(gt(schema.diagramReads.createdAt, since))

    if (!apiKey) unavailable = true
    else if ((mine?.n ?? 0) + missing.length > Number(config.diagramReadsPerDay) || (site?.n ?? 0) >= Number(config.diagramReadsSiteCap)) limited = true
    else {
      const client = new Anthropic({ apiKey, maxRetries: 2, timeout: 60_000 })
      const model = String(config.photoModel)
      const context = [product.title && `Product: ${product.title}${product.store ? ` (${product.store})` : ''}`, product.dims?.raw && `The listing also says: ${product.dims.raw}`].filter(Boolean).join('\n')
      await Promise.all(missing.map(async (src) => {
        const image = await fetchImage(diagramFetchUrl(src), config.botContact) ?? await fetchImage(src, config.botContact)
        if (!image) return
        try {
          const reading = await readDiagram(client, model, image, src, context)
          byKey.set(diagramKey(src), reading)
          await db.insert(schema.diagramReads).values({ imageKey: diagramKey(src), result: reading, model, requester }).onConflictDoNothing()
        } catch (e) {
          console.error('[diagram]', src, e)
        }
      }))
    }
  }

  const readings = diagrams.map(d => byKey.get(diagramKey(d))).filter((r): r is DiagramReading => !!r && r.pieces.length > 0)
  return { readings, ...(limited ? { limited } : {}), ...(unavailable ? { unavailable } : {}) }
})
