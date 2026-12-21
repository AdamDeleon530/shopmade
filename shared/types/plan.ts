/**
 * The plan engine's shapes. A DesignSpec is what Claude chooses (a template and its options);
 * everything in a Plan is computed from it by code.
 */

export type Tier = 'budget' | 'mid' | 'premium'
export type Joinery = 'screws' | 'pocket' | 'dowels' | 'mortise'

/** Axis-aligned box in inches. x = width (left to right), y = depth (front to back), z = height (up). */
export interface Box { x: number, y: number, z: number, dx: number, dy: number, dz: number }

export interface Size { width: number, depth: number, height: number }

// ---------------------------------------------------------------- templates

export interface TableSpec {
  kind: 'table'
  /** dining, coffee, console, side, desk or bench: sets sensible defaults */
  use: 'dining' | 'coffee' | 'console' | 'side' | 'desk' | 'bench'
  size: Size
  top: { boards: 'wide' | 'narrow', overhangEnd: number, overhangSide: number }
  legs: { style: 'square' | 'L' | 'tapered' | 'turned', inset: number }
  apron: { height: number, setback: number } | null
  lowerShelf: { height: number, gap: number } | null
  stretchers: 'none' | 'ends' | 'H'
}

export interface CaseSpec {
  kind: 'case'
  use: 'nightstand' | 'sideboard' | 'cabinet' | 'bookcase' | 'dresser' | 'media'
  size: Size
  box: 'plywood' | 'boards'
  base: { style: 'legs' | 'plinth' | 'none', height: number, legStyle: 'square' | 'tapered' }
  top: { overhang: number } | null
  shelves: number
  /** Vertical dividers, splitting the box into equal bays */
  dividers: number
  back: 'plywood' | 'none'
  /** Per bay, top to bottom: drawers, then a door or open space below */
  bays: Array<{ drawers: number, door: 'none' | 'single' | 'pair' }>
}

export type DesignSpec = (TableSpec | CaseSpec) & {
  joinery: Joinery
  /** What we called it, for titles: "Hacienda dining table" */
  name: string
}

// ---------------------------------------------------------------- outputs

export type StockKind = 'board' | 'sheet' | 'buy'

export interface StockRef {
  kind: StockKind
  /** "1x4", "2x6", "4x4", "3/4 plywood", "5/4 oak 5-1/2", "turned leg 3-1/2 x 29" */
  name: string
  /** Species or sheet type for the tier: "pine", "poplar", "white oak", "birch plywood" */
  material: string
  /** Actual thickness and width, inches (sheets: width is 48) */
  t: number
  w: number
}

export interface Part {
  letter: string
  name: string
  qty: number
  stock: StockRef
  /** Finished size, inches. l runs with the grain. */
  t: number
  w: number
  l: number
  /** Rip from a wider board, glue up from several, or use as is */
  make: 'as-is' | 'rip' | 'glue-up' | 'cut-from-sheet' | 'buy'
  /** Boards in a glue-up */
  boards?: number
  notes?: string
  /** Where each copy sits in the model (shoulder-to-shoulder; tenons are not modeled) */
  boxes: Box[]
  /** Part of the photo-faithful design (false = an upgrade the customer toggled on) */
  base: boolean
}

export interface BoardCut { letter: string, length: number }
export interface BoardToBuy {
  id: string
  stock: StockRef
  length: number
  /** Cuts in order from one end, each with a kerf after it */
  cuts: BoardCut[]
  /** Rip into strips first: widths of strips, when parts are narrower than the board */
  rips?: number[]
  waste: number
}
export interface SheetPiece { letter: string, x: number, y: number, w: number, l: number }
export interface SheetToBuy { id: string, stock: StockRef, pieces: SheetPiece[], usedArea: number }

export interface ShoppingItem {
  group: 'lumber' | 'sheet goods' | 'hardware' | 'finish' | 'legs'
  item: string
  qty: number
  unit: string
  /** Low and high estimate for the whole line, USD */
  low: number
  high: number
  notes?: string
}

export interface Check {
  id: string
  level: 'ok' | 'warn' | 'fail'
  title: string
  detail: string
}

export interface Upgrade { id: string, title: string, why: string, adds: string }

export interface Plan {
  spec: DesignSpec
  tier: Tier
  parts: Part[]
  boards: BoardToBuy[]
  sheets: SheetToBuy[]
  shopping: ShoppingItem[]
  checks: Check[]
  upgrades: Upgrade[]
  cost: { low: number, high: number }
  /** Stack-ups and overlap tests the engine ran on its own model */
  asserts: Array<{ what: string, ok: boolean }>
}

/** What the design writer returns: a design (with whether its size was estimated) or why it can't plan the piece */
export type DesignResult =
  | { spec: DesignSpec, sizeEstimated: boolean }
  | { unsupported: true, reason: string }
