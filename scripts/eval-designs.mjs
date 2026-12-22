#!/usr/bin/env node
/**
 * Runs the live design pipeline on real product links and saves everything needed to judge it:
 * the store's photos and dimension drawings, the photo check, and the design. Claude reads the
 * folder and compares our drawing with the photos.
 *
 *   pnpm eval:designs                  (links in e2e/designs.json)
 *   pnpm eval:designs <url> [<url>…]
 *
 * Stores that block our server: save the product photos by hand into the folder named by the case's "photos"
 * (for example e2e/photos/adene/1.jpg) and the run uploads them instead of reading the listing.
 * Needs .env.e2e with VERCEL_AUTOMATION_BYPASS_SECRET (and optionally SHOPMADE_URL).
 * Writes e2e-results/designs/<n>-<store>/.
 */
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { extname, join } from 'node:path'

const env = Object.fromEntries((existsSync('.env.e2e') ? await readFile('.env.e2e', 'utf8') : '').split('\n')
  .map(l => l.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/)).filter(Boolean).map(m => [m[1], m[2].replace(/^["']|["']$/g, '')]))
const BASE = process.env.SHOPMADE_URL || env.SHOPMADE_URL || 'https://shopmade.vercel.app'
const BYPASS = process.env.VERCEL_AUTOMATION_BYPASS_SECRET || env.VERCEL_AUTOMATION_BYPASS_SECRET
if (!BYPASS) { console.error('Add VERCEL_AUTOMATION_BYPASS_SECRET to .env.e2e first.'); process.exit(1) }
const EVAL_TOKEN = process.env.EVAL_TOKEN || env.EVAL_TOKEN
const headers = { 'content-type': 'application/json', 'x-vercel-protection-bypass': BYPASS, ...(EVAL_TOKEN ? { 'x-shopmade-eval': EVAL_TOKEN } : {}) }

// Each case: a link, and optionally an answer key of facts a correct design must have
const cases = (process.argv.slice(2).length ? process.argv.slice(2) : JSON.parse(await readFile('e2e/designs.json', 'utf8')))
  .map(c => (typeof c === 'string' ? { url: c } : c))

const get = (o, path) => path.split('.').reduce((v, k) => (v == null ? undefined : v[k]), o)
/**
 * Score a design against its answer key. A key's value is an exact value, [target, tolerance] for numbers,
 * or a list of allowed values, or "present" (any value).  floorSpread.* is measured from the design (legs outside to outside at the floor).
 */
function score(spec, expect) {
  const results = []
  const W = spec?.size?.width, D = spec?.size?.depth, H = spec?.size?.height
  const sh = spec?.legs?.shape ?? {}
  const off = sh.splay ? (H - (spec?.top?.thick ?? 1.5)) * Math.tan(sh.splay * Math.PI / 180) : 0
  const s = spec?.legs?.size ?? 2.5, taperIn = sh.foot && sh.foot < 1 ? (s - s * sh.foot) / 2 : 0
  const dir = sh.splayDir ?? 'both'
  const oe = (spec?.top?.overhangEnd ?? 0) + (spec?.legs?.inset ?? 0), os = (spec?.top?.overhangSide ?? 0) + (spec?.legs?.inset ?? 0)
  const derived = {
    'floorSpread.length': W - 2 * (oe - (dir !== 'depth' ? off : 0) + taperIn),
    'floorSpread.depth': D - 2 * (os - (dir !== 'length' ? off : 0) + taperIn)
  }
  for (const [key, want] of Object.entries(expect ?? {})) {
    const got = key in derived ? derived[key] : get(spec, key)
    let ok
    if (want === 'present') ok = got != null && got !== false
    else if (Array.isArray(want) && want.length === 2 && typeof want[0] === 'number' && typeof want[1] === 'number') ok = typeof got === 'number' && Math.abs(got - want[0]) <= want[1]
    else if (Array.isArray(want)) ok = want.some(w => (w === null ? got == null : got === w))
    else ok = want === null ? got == null : got === want
    results.push({ key, want, got: typeof got === 'number' ? Math.round(got * 100) / 100 : got, ok })
  }
  return results
}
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
for (const [i, c] of cases.entries()) {
  const { url, expect, name } = c
  const store = new URL(url).hostname.replace(/^www\./, '').split('.')[0]
  const dir = join(OUT, `${i + 1}-${store}`)
  await mkdir(dir, { recursive: true })
  const log = (m) => console.log(`[${i + 1} ${store}] ${m}`)
  const row = { url, dir }
  try {
    // Stores that block our server (Joss & Main, Wayfair): use photos saved by hand in the case's photos folder
    const local = typeof c.photos === 'string' && existsSync(c.photos)
      ? (await readdir(c.photos)).filter(f => /\.(jpe?g|png|webp)$/i.test(f)).sort().slice(0, 6).map(f => join(c.photos, f))
      : []
    if (local.length) {
      log(`using ${local.length} saved photos from ${c.photos}`)
      const images = await Promise.all(local.map(async f => `data:image/${/png$/i.test(f) ? 'png' : /webp$/i.test(f) ? 'webp' : 'jpeg'};base64,${(await readFile(f)).toString('base64')}`))
      for (const [k, f] of local.entries()) await writeFile(join(dir, `photo-${k + 1}${extname(f)}`), await readFile(f))
      log('checking the photos')
      const check = await api('/api/photo-check', { images, item: c.item, size: c.size })
      await writeFile(join(dir, 'check.json'), JSON.stringify(check, null, 2))
      log('designing (about a minute)')
      const design = await api('/api/design', { checkId: check.id, answers: {} })
      await writeFile(join(dir, 'design.json'), JSON.stringify(design, null, 2))
      row.title = c.item ?? 'saved photos'
      row.result = 'spec' in design ? `${design.spec.name}; photo match ${design.match?.score ?? 'n/a'}` : `unsupported: ${design.reason}`
      log(row.result)
      if (expect) {
        row.checks = score(design.spec, expect)
        const passed = row.checks.filter(x => x.ok).length
        row.score = `${passed}/${row.checks.length}`
        log(`answer key: ${row.score}${name ? ` (${name})` : ''}`)
        for (const x of row.checks.filter(x => !x.ok)) log(`  ✗ ${x.key}: wanted ${JSON.stringify(x.want)}, got ${JSON.stringify(x.got)}`)
      }
      summary.push(row)
      continue
    }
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
    if (expect) {
      row.checks = score(design.spec, expect)
      const passed = row.checks.filter(c => c.ok).length
      row.score = `${passed}/${row.checks.length}`
      log(`answer key: ${row.score}${name ? ` (${name})` : ''}`)
      for (const c of row.checks.filter(c => !c.ok)) log(`  ✗ ${c.key}: wanted ${JSON.stringify(c.want)}, got ${JSON.stringify(c.got)}`)
    }
  } catch (e) {
    row.error = e.message
    log(`failed: ${e.message}`)
  }
  summary.push(row)
}
await writeFile(join(OUT, 'summary.json'), JSON.stringify(summary, null, 2))
const all = summary.flatMap(r => r.checks ?? [])
if (all.length) console.log(`\nAnswer keys: ${all.filter(c => c.ok).length} of ${all.length} facts right (${Math.round(100 * all.filter(c => c.ok).length / all.length)}%)`)
console.log(`\nSaved to ${OUT}. Tell Claude it's done.`)
