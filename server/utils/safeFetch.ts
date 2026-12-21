import { lookup } from 'node:dns/promises'
import { isPrivateHost } from '../../shared/utils/targetUrl'

/** True when every address the host resolves to is public. Blocks DNS names that point inside a network. */
export async function resolvesPublic(hostname: string): Promise<boolean> {
  if (isPrivateHost(hostname)) return false
  try {
    const addrs = await lookup(hostname, { all: true })
    return addrs.length > 0 && addrs.every(a => !isPrivateHost(a.address))
  } catch {
    return false
  }
}

export interface LoadedImage { mediaType: 'image/jpeg' | 'image/png' | 'image/webp' | 'image/gif', data: string }

const TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif'])
const MAX_BYTES = 3_750_000 // Anthropic's per-image limit is 5 MB of base64

/** Download one store photo with the same address guard as page reads. Returns undefined on any problem. */
export async function fetchImage(src: string, contact: string): Promise<LoadedImage | undefined> {
  let u: URL
  try { u = new URL(src) } catch { return undefined }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') return undefined
  if (!(await resolvesPublic(u.hostname))) return undefined
  try {
    const res = await fetch(u, { redirect: 'follow', signal: AbortSignal.timeout(8_000), headers: { 'user-agent': `ShopmadeBot/0.1 (+${contact})`, accept: 'image/*' } })
    if (!res.ok || !(await resolvesPublic(new URL(res.url || src).hostname))) return undefined
    const type = (res.headers.get('content-type') ?? '').split(';')[0]!.trim().toLowerCase()
    if (!TYPES.has(type)) return undefined
    const buf = Buffer.from(await res.arrayBuffer())
    if (buf.byteLength === 0 || buf.byteLength > MAX_BYTES) return undefined
    return { mediaType: type as LoadedImage['mediaType'], data: buf.toString('base64') }
  } catch {
    return undefined
  }
}

/** Accept a browser-made data URL (already resized on the device). */
export function imageFromDataUrl(value: unknown): LoadedImage | undefined {
  if (typeof value !== 'string') return undefined
  const m = /^data:(image\/(?:jpeg|png|webp|gif));base64,([A-Za-z0-9+/=]+)$/.exec(value)
  if (!m) return undefined
  if (m[2]!.length * 0.75 > MAX_BYTES) return undefined
  return { mediaType: m[1] as LoadedImage['mediaType'], data: m[2]! }
}
