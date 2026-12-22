#!/usr/bin/env node
/**
 * Runs the live design pipeline on real product links and saves everything needed to judge it:
 * the store's photos and dimension drawings, the photo check, and the design. Claude reads the
 * folder and compares our drawing with the photos.
 *
 *   pnpm eval:designs                  (links in e2e/designs.json)
 *   pnpm eval:designs <url> [<url>…]
 *
 * Needs .env.e2e with VERCEL_AUTOMATION_BYPASS_SECRET (and optionally SHOPMADE_URL).
 * Writes e2e-results/designs/<n>-<store>/.
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { join } from 'node:path'

const env = Object.fromEntries((existsSync('.env.e2e') ? await readFile('.env.e2e', 'utf8') : '').split('\n')
  .map(l => l.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/)).filter(Boolean).map(m => [m[1], m[2].replace(/^["']|["']$/g, '')]))
const BASE = process.env.SHOPMADE_URL || env.SHOPMADE_URL || 'https://shopmade.vercel.app'
const BYPASS = process.env.VERCEL_AUTOMATION_BYPASS_SECRET || env.VERCEL_AUTOMATION_BYPASS_SECRET
if (!BYPASS) { console.error('Add VERCEL_AUTOMATION_BYPASS_SECRET to .env.e2e first.'); process.exit(1) }
const headers = { 'content-type': 'application/json', 'x-vercel-protection-bypass': BYPASS }

const urls = process.argv.slice(2).length ? process.argv.slice(2) : JSON.parse(await readFile('e2e/designs.json', 'utf8'))
const OUT = 'e2e-results/designs'
await mkdir(OUT, { recursive: true })

async function api(path, body, timeoutMs = 170_000) {
  const res = await fetch(`${BASE}${path}`, { method: 'POST', headers, body: JSON.stringify(body), signal: AbortSignal.timeout(timeoutMs) })
  const text = await res.text()
  let json; try { json = JSON.parse(text) } catch { json = { raw: text.slice(0, 500) } }
  if (!res.ok) throw new Error(`${path} ${res.status}: ${json.statusMessage || json.message || text.slice(0, 200)}`)
  return json
}
async function save(url, file) {
  try {
    const res = await fetch(url, { headers: { 'user-agent': 'Mozilla/5.0 (Macintosh) ShopmadeEval' }, signal: AbortSignal.timeout(30_000) })
    if (!res.ok) return false
    await writeFile(file, Buffer.from(await res.arrayBuffer()))
    return true
  } catch { return false }
}

const summary = []
for (const [i, url] of urls.entries()) {
  const store = new URL(url).hostname.replace(/^www\./, '').split('.')[0]
  const dir = join(OUT, `${i + 1}-${store}`)
  await mkdir(dir, { recursive: true })
  const log = (m) => console.log(`[${i + 1} ${store}] ${m}`)
  const row = { url, dir }
  try {
    log('reading the listing')
    const product = await api('/api/extract', { url })
    await writeFile(join(dir, 'product.json'), JSON.stringify(product, null, 2))
    for (const [k, src] of (product.photos ?? []).slice(0, 4).entries()) await save(src, join(dir, `photo-${k + 1}.jpg`))
    for (const [k, src] of (product.diagrams ?? []).slice(0, 2).entries()) await save(src, join(dir, `drawing-${k + 1}.jpg`))
    if (product.diagrams?.length) {
      log('reading the dimension drawing')
      try { await writeFile(join(dir, 'drawing-reading.json'), JSON.stringify(await api('/api/diagram', { url }), null, 2)) } catch (e) { log(`drawing: ${e.message}`) }
    }
    log('checking the photos')
    const check = await api('/api/photo-check', { url })
    await writeFile(join(dir, 'check.json'), JSON.stringify(check, null, 2))
    log('designing (about a minute)')
    const design = await api('/api/design', { checkId: check.id, answers: {} })
    await writeFile(join(dir, 'design.json'), JSON.stringify(design, null, 2))
    row.title = product.title
    row.result = 'spec' in design ? `${design.spec.name}; photo match ${design.match?.score ?? 'n/a'}` : `unsupported: ${design.reason}`
    log(row.result)
  } catch (e) {
    row.error = e.message
    log(`failed: ${e.message}`)
  }
  summary.push(row)
}
await writeFile(join(OUT, 'summary.json'), JSON.stringify(summary, null, 2))
console.log(`\nSaved to ${OUT}. Tell Claude it's done.`)
