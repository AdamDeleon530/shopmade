import type { Product } from '../../shared/types/product'
import { storeName } from '../../shared/utils/targetUrl'
import { looksLikeChallenge, parseListing } from './listing'
import { resolvesPublic } from './safeFetch'
import { findDiagrams, isShopify, mergeShopify, shopifyProductUrl } from './pageSections'
import { parse } from 'node-html-parser'

const UA = (contact: string) => `ShopmadeBot/0.1 (+${contact})`

/**
 * Fetch and read a product page. Never throws for store problems: a blocked or
 * failed read comes back as a Product with `blocked` set, so the page can offer
 * screenshots or the browser extension instead of an error.
 */
export async function fetchListing(url: string, contact: string): Promise<Product> {
  const empty = (reason: NonNullable<Product['blocked']>['reason'], status?: number): Product => ({
    url, store: storeName(url), title: '', photos: [], materials: [], sources: [], blocked: { reason, status }
  })

  const u = new URL(url)
  if (!(await resolvesPublic(u.hostname))) return empty('network')
  if (!(await robotsAllows(u, contact))) return empty('robots')

  let res: Response
  try {
    res = await fetch(url, {
      redirect: 'follow',
      signal: AbortSignal.timeout(10_000),
      headers: { 'user-agent': UA(contact), accept: 'text/html,application/xhtml+xml', 'accept-language': 'en-US,en;q=0.8' }
    })
  } catch {
    return empty('network')
  }
  if (!(await resolvesPublic(new URL(res.url || url).hostname))) return empty('network')
  if (!res.ok) return empty(res.status === 403 || res.status === 429 ? 'challenge' : 'http', res.status)

  const html = (await res.text()).slice(0, 3_000_000)
  if (looksLikeChallenge(html)) return empty('challenge', res.status)
  const finalUrl = res.url || url
  const product = parseListing(html, finalUrl)
  // A page with nothing on it (Article sends bots a blank 200) is a quiet block: offer screenshots
  if (!product.title && !product.sources.length) return empty('empty', res.status)

  // Shopify stores publish clean product data (description, every image with alt text) at /products/<handle>.js
  const dataUrl = isShopify(html) ? shopifyProductUrl(finalUrl) : undefined
  if (dataUrl && (await robotsAllows(new URL(dataUrl), contact)) && (await resolvesPublic(new URL(dataUrl).hostname))) {
    try {
      const r = await fetch(dataUrl, { signal: AbortSignal.timeout(6_000), headers: { 'user-agent': UA(contact), accept: 'application/json' } })
      if (r.ok) {
        const root = parse('<html></html>')
        mergeShopify(product, await r.json(), c => findDiagrams(root, c, finalUrl))
      }
    } catch { /* the page read still stands */ }
  }
  return product
}

/** Minimal robots.txt check for our user agent and "*". Unknown or missing robots.txt allows. */
export async function robotsAllows(u: URL, contact: string): Promise<boolean> {
  let body = ''
  try {
    const r = await fetch(`${u.origin}/robots.txt`, { signal: AbortSignal.timeout(4_000), headers: { 'user-agent': UA(contact) } })
    if (!r.ok) return true
    body = await r.text()
  } catch {
    return true
  }
  return robotsTxtAllows(body, u.pathname + u.search)
}

export function robotsTxtAllows(robots: string, path: string, agent = 'shopmadebot'): boolean {
  const groups: Array<{ agents: string[]; rules: Array<{ allow: boolean; path: string }> }> = []
  let cur: (typeof groups)[number] | undefined
  let lastWasAgent = false
  for (const raw of robots.split(/\r?\n/)) {
    const line = raw.replace(/#.*/, '').trim()
    const m = line.match(/^([a-z-]+)\s*:\s*(.*)$/i)
    if (!m) continue
    const key = m[1]!.toLowerCase(); const val = m[2]!.trim()
    if (key === 'user-agent') {
      if (!cur || !lastWasAgent) { cur = { agents: [], rules: [] }; groups.push(cur) }
      cur.agents.push(val.toLowerCase()); lastWasAgent = true
    } else if ((key === 'allow' || key === 'disallow') && cur) {
      lastWasAgent = false
      if (val) cur.rules.push({ allow: key === 'allow', path: val })
    }
  }
  const mine = groups.find(g => g.agents.some(a => a !== '*' && agent.includes(a))) ?? groups.find(g => g.agents.includes('*'))
  if (!mine) return true
  let best: { allow: boolean; len: number } | undefined
  for (const r of mine.rules) {
    const re = new RegExp('^' + r.path.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\\\$$/, '$'))
    if (re.test(path) && (!best || r.path.length > best.len || (r.path.length === best.len && r.allow))) {
      best = { allow: r.allow, len: r.path.length }
    }
  }
  return best ? best.allow : true
}
