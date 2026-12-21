/** Where a number came from. Every dimension in a plan carries one. */
export type DimensionSource = 'listing' | 'user' | 'sizing-object' | 'estimated'

export interface Dimension {
  /** Inches */
  value: number
  source: DimensionSource
}

export interface ProductDimensions {
  width?: Dimension
  depth?: Dimension
  height?: Dimension
  /** The raw text the numbers were read from, for the photo check table */
  raw?: string
  /** True when the listing gave three numbers without W/D/H labels and we assumed W x D x H order */
  orderAssumed?: boolean
}

export interface Price {
  amount: number
  currency: string
}

export interface Product {
  url: string
  store: string
  title: string
  brand?: string
  price?: Price
  photos: string[]
  dims?: ProductDimensions
  materials: string[]
  /** Which parts of the page the data came from, in order of trust */
  sources: Array<'json-ld' | 'open-graph' | 'specs' | 'page-text'>
  /** Set when the store refused the server read; the app then offers screenshots or the extension */
  blocked?: { reason: 'robots' | 'http' | 'challenge' | 'network'; status?: number }
}
