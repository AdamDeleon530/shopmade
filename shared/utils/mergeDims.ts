import type { ProductDimensions } from '../types/product'

type Size = { width?: unknown, depth?: unknown, height?: unknown } | undefined
const KEYS = ['width', 'depth', 'height'] as const
const inches = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n) && n > 0 && n <= 400

/**
 * The store's numbers win where it gives them; the customer fills in the rest.
 * Returns undefined unless all three are known (a plan needs a full size).
 */
export function mergeDims(listing: ProductDimensions | undefined | null, size: Size): ProductDimensions | undefined {
  const out: ProductDimensions = {}
  for (const k of KEYS) {
    const fromListing = listing?.[k]
    const fromUser = size?.[k]
    if (fromListing) out[k] = fromListing
    else if (inches(fromUser)) out[k] = { value: fromUser, source: 'user' }
    else return undefined
  }
  if (listing?.raw) out.raw = listing.raw
  if (listing?.orderAssumed) out.orderAssumed = true
  return out
}
