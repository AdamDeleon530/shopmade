import { mkdirSync, writeFileSync } from 'node:fs'
import { expect, test } from '@playwright/test'
import sites from './sites.json' with { type: 'json' }

/**
 * For each real product page: read it the way the site does (API), read the drawing if any,
 * open the page, screenshot it, and compare the size with what the store really lists.
 * Results go to e2e-results/sites/<id>.json and e2e-results/report.html (see report.ts).
 */
type Site = (typeof sites)[number] & { expect?: { width?: number, depth?: number, height?: number }, trap?: string, mayBlock?: boolean, expectDrawing?: boolean, expectPieces?: string[], expectNotProduct?: boolean }
const OUT = 'e2e-results/sites'
mkdirSync(OUT, { recursive: true })
const close = (a?: number, b?: number) => a != null && b != null && Math.abs(a - b) <= 0.5

for (const site of sites as Site[]) {
  test(`${site.store}: ${site.id}`, async ({ page, request }) => {
    const started = Date.now()
    const result: Record<string, any> = { id: site.id, store: site.store, url: site.url, why: site.why, trap: site.trap ?? null }

    // 1. What the server reads from the page
    const extract = await request.post('/api/extract', { data: { url: site.url }, timeout: 60_000 })
    result.extractStatus = extract.status()
    const product = extract.ok() ? await extract.json() : null
    result.product = product && {
      title: product.title, blocked: product.blocked ?? null, sources: product.sources, dims: product.dims ?? null,
      measurements: product.measurements ?? [], materials: product.materials, specsCount: product.specs?.length ?? 0,
      photos: product.photos?.length ?? 0, diagrams: product.diagrams ?? [], notProduct: !!product.notProduct
    }

    // 2. Dimension drawings
    if (product?.diagrams?.length && !product.blocked) {
      const d = await request.post('/api/diagram', { data: { url: site.url }, timeout: 120_000 })
      result.drawing = d.ok() ? await d.json() : { error: d.status() }
    }

    // 3. The page itself, once every step has settled
    await page.goto(`/${site.url}`)
    await page.locator('#progress-title').waitFor({ timeout: 60_000 }).catch(() => {})
    await expect.poll(async () => page.locator('[aria-live="polite"] [data-state="now"]').count(), { timeout: 120_000 }).toBe(0).catch(() => {})
    await page.screenshot({ path: `${OUT}/${site.id}.png`, fullPage: true })
    result.screenshot = `sites/${site.id}.png`

    // 4. Verdict
    const dims = product?.dims
    const pieces = result.drawing?.readings?.flatMap((r: any) => r.pieces) ?? []
    const drawingOverall = pieces[0]?.overall
    const got = { width: dims?.width?.value ?? drawingOverall?.width, depth: dims?.depth?.value ?? drawingOverall?.depth, height: dims?.height?.value ?? drawingOverall?.height }
    result.got = got
    const problems: string[] = []
    if (product?.blocked) {
      if (!site.mayBlock) problems.push(`Blocked (${product.blocked.reason}) but this store usually lets us read`)
    } else if (!product) {
      problems.push(`extract failed: HTTP ${result.extractStatus}`)
    } else {
      for (const k of ['width', 'depth', 'height'] as const) {
        const want = site.expect?.[k]
        if (want != null && !close(got[k], want)) problems.push(`${k}: expected ${want}", got ${got[k] ?? 'nothing'}`)
      }
      if (site.expectDrawing && !pieces.length) problems.push('Expected a dimension drawing to be read')
      if (site.expectNotProduct && !product.notProduct) problems.push('Should say this is not a single product page')
      if (!site.expectNotProduct && product.notProduct) problems.push('Flagged as not a product page')
      for (const p of site.expectPieces ?? []) if (!pieces.some((x: any) => x.name.toLowerCase().includes(p))) problems.push(`Drawing should include a ${p}`)
    }
    result.verdict = product?.blocked ? 'blocked' : problems.length ? 'fail' : (site.expect || site.expectDrawing || site.expectNotProduct) ? 'pass' : 'review'
    result.problems = problems
    result.seconds = Math.round((Date.now() - started) / 1000)
    writeFileSync(`${OUT}/${site.id}.json`, JSON.stringify(result, null, 2))

    expect(problems, problems.join('\n')).toEqual([])
  })
}
