/**
 * Turn the path of a request like
 *   /https://www.store.com/products/table?color=oak
 * back into the store URL. Handles the ways browsers and proxies mangle it:
 * a collapsed "https:/", a percent-encoded URL, and a bare domain with no scheme.
 * Returns null when the result is not a usable http(s) product URL.
 */
export function targetFromPath(fullPath: string, ownHosts: string[] = []): string | null {
  let s = fullPath.replace(/^\/+/, '').trim()
  if (!s) return null

  // Fully encoded ("https%3A%2F%2F...") from share sheets and some redirects
  if (/^https?%3A/i.test(s)) {
    try { s = decodeURIComponent(s) } catch { return null }
  }

  // "https:/store.com" -> "https://store.com" (double slash collapsed by a proxy)
  s = s.replace(/^(https?):\/+(?!\/)/i, '$1://')

  // Bare domain: "store.com/products/x"
  if (!/^[a-z][a-z0-9+.-]*:/i.test(s)) {
    if (!/^[a-z0-9-]+(\.[a-z0-9-]+)+(?::\d+)?(\/|$|\?)/i.test(s)) return null
    s = `https://${s}`
  }

  let u: URL
  try { u = new URL(s) } catch { return null }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') return null
  if (!u.hostname.includes('.')) return null
  if (isPrivateHost(u.hostname)) return null
  if (ownHosts.some(h => u.hostname === h || u.hostname.endsWith(`.${h}`))) return null
  u.hash = ''
  return u.toString()
}

/** Never let the server fetch internal addresses (SSRF guard). */
export function isPrivateHost(host: string): boolean {
  const h = host.toLowerCase().replace(/^\[|\]$/g, '')
  if (h === 'localhost' || h.endsWith('.localhost') || h.endsWith('.local') || h.endsWith('.internal')) return true
  if (h === '::1' || h.startsWith('fc') || h.startsWith('fd') || h.startsWith('fe80')) return true
  const m = h.match(/^(\d+)\.(\d+)\.(\d+)\.(\d+)$/)
  if (!m) return false
  const [a, b] = [Number(m[1]), Number(m[2])]
  return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127)
}

/** "www.potterybarn.com" -> "potterybarn.com" */
export function storeName(url: string): string {
  try { return new URL(url).hostname.replace(/^www\./, '') } catch { return '' }
}
