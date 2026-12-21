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

/** One row from the store's specifications, as written */
export interface SpecRow {
  label: string
  value: string
}

/** A measurement of the piece from the specifications: "Seat height", 18 in */
export interface Measurement {
  label: string
  /** Inches, when the row is a single measurement */
  inches?: number
  /** The value as the store wrote it */
  text: string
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
  /** Every label/value pair from the specifications section */
  specs?: SpecRow[]
  /** Measurements of the piece itself (not the box), in inches */
  measurements?: Measurement[]
  /** Which parts of the page the data came from, in order of trust */
  sources: Array<'json-ld' | 'open-graph' | 'specs' | 'page-text' | 'store-data' | 'diagram'>
  /** Dimension drawings found on the page (file name, alt text, or under a Dimensions heading) */
  diagrams?: string[]
  /** What those drawings say (attached when a plan is saved) */
  drawings?: import('./diagram').DiagramReading[]
  /** Set when the store refused the server read; the app then offers screenshots or the extension */
  blocked?: { reason: 'robots' | 'http' | 'challenge' | 'network' | 'empty'; status?: number }
  /** The page isn't a single product (category page, article, plans blog) */
  notProduct?: boolean
}
