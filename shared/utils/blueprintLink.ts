import type { DesignSpec, Tier } from '../types/plan'

/**
 * A blueprint link carries the design itself (a few hundred bytes), so blueprints open, refresh
 * and print without a saved plan or sign-in. The engine rebuilds everything from it.
 */
export function encodeBlueprint(spec: DesignSpec, tier: Tier): string {
  const bytes = new TextEncoder().encode(JSON.stringify({ v: 1, spec, tier }))
  let bin = ''
  for (const b of bytes) bin += String.fromCharCode(b)
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

export function decodeBlueprint(d: string): { spec: DesignSpec, tier: Tier } | undefined {
  if (!d || d.length > 8000) return undefined
  try {
    const bin = atob(d.replace(/-/g, '+').replace(/_/g, '/'))
    const json = JSON.parse(new TextDecoder().decode(Uint8Array.from(bin, c => c.charCodeAt(0))))
    if (json?.v !== 1 || !json.spec || !['table', 'case'].includes(json.spec.kind)) return undefined
    const tier: Tier = ['budget', 'mid', 'premium'].includes(json.tier) ? json.tier : 'mid'
    return { spec: json.spec, tier }
  } catch {
    return undefined
  }
}
