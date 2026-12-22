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

/**
 * How a leg is shaped, read from the photo. Heights are fractions of the leg's height from the floor;
 * sizes are fractions of the leg's square size.
 */
export interface LegShape {
  /** Square part left at the top (where aprons join) and at the foot */
  topBlock: number
  footBlock: number
  /** Turned legs: the round profile between the blocks, bottom to top (at 0..1 of the turned length) */
  profile?: Array<{ at: number, size: number }>
  /** Tapered legs: where the taper starts (fraction of height) and the size at the floor */
  taperStart?: number
  foot?: number
  /** Splayed legs: how far each leg leans out from plumb, in degrees */
  splay?: number
  /** Which way they lean: out along the length (A-frame seen from the front), the depth, or both toward the corner */
  splayDir?: 'length' | 'depth' | 'both'
  /** Cross-section: square (default), round, oval (wider seen from the front than the side) or octagon */
  section?: 'square' | 'round' | 'oval' | 'octagon'
  /** Measured outline: the leg's width at heights from the floor (at 0) to the top (at 1), as fractions of its top size */
  widths?: Array<{ at: number, size: number }>
  /** Curved brackets from the top of each leg along the long aprons, inches: how far they reach and how tall they are at the leg */
  bracket?: { length: number, height: number }
}

export interface TableSpec {
  kind: 'table'
  /** dining, coffee, console, side, desk or bench: sets sensible defaults */
  use: 'dining' | 'coffee' | 'console' | 'side' | 'desk' | 'bench'
  size: Size
  top: {
    boards: 'wide' | 'narrow', overhangEnd: number, overhangSide: number, thick?: number
    /** Edge profile: square, underside bevel (thin-looking modern edge) or rounded over (soft, rounded edge) */
    edge?: 'square' | 'bevel' | 'round'
    /** Radius of the top's outside corners seen from above, inches (0 or absent: sharp corners) */
    corner?: number
    /**
     * A top in separate pieces with a gap between them. across: the gap runs across the width
     * (pieces end to end, like a split or two-piece top); along: gaps run the length (planks).
     */
    split?: { pieces: number, gap: number, dir: 'across' | 'along' }
    /** Boards across each end of the top (breadboard ends), this wide; a lengthwise gap stops at them */
    ends?: number
  }
  /** size: square size of the leg in inches, read from the photo's proportions */
  /**
   * sled: each end is a rectangular frame (two posts on a floor runner, a rail under the top);
   * panel: each end is one solid slab (plank or waterfall legs). size is the post size or slab thickness.
   */
  legs: { style: 'square' | 'L' | 'tapered' | 'turned' | 'sled' | 'panel', inset: number, size?: number, shape?: LegShape }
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

/**
 * Drawing features. Positions on a part are measured along its length from the top end (legs)
 * or from the left end (everything else).
 */
export type Feature =
  | { kind: 'turned', shape: LegShape }
  | { kind: 'tapered', start: number, foot: number, splay?: number, splayDir?: 'length' | 'depth' | 'both', section?: LegShape['section'], widths?: LegShape['widths'] }
  /** A curved bracket: full height at the leg, curving up to nothing at `length` along the apron */
  | { kind: 'bracket', length: number, height: number }
  | { kind: 'bevel', width: number, edge: number }
  /** Outside corners of the top cut to this radius, seen from above */
  | { kind: 'corners', radius: number }
  /** Edges rounded over top and bottom with this radius */
  | { kind: 'roundover', radius: number }
  | { kind: 'tenon', length: number, thick: number, width: number }
  | { kind: 'mortise', face: string, fromTop: number, length: number, thick: number, depth: number, fromOutside: number, for: string }
  | { kind: 'pocket', perEnd: number }
  | { kind: 'dowels', perEnd: number, dia: number, depth: number }
  | { kind: 'seams', boards: number, boardW: number }
  | { kind: 'slats', count: number, gap: number }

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
  /** What to draw on the part drawing and in details: shape, tenons, mortises, holes, glue seams */
  features?: Feature[]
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
  /** Dimension chains for the drawings, in model inches */
  dims: DimChain[]
  /** Joint details for the joinery sheet */
  details: Detail[]
  notes: string[]
  steps: string[]
}

/** A row of dimensions on one view: marks along an axis, drawn `row` steps out from the view */
export interface DimChain {
  view: 'front' | 'side' | 'top'
  axis: 'h' | 'v'
  side: 'below' | 'above' | 'left' | 'right' | 'inside'
  row: number
  /** For side 'inside': where the line sits, in model inches across the axis (a height for h) */
  at?: number
  /** Positions along the axis (x for h; height z, or depth y on the top view, for v) */
  marks: number[]
  /** Words after each span's size, e.g. "OVERALL"; null draws the span with no text */
  labels?: Array<string | null | undefined>
}

export type Detail =
  | { kind: 'leg-corner', legSize: number, apronT: number, setback: number, joinery: Joinery, tenon?: { length: number, thick: number } , label: string }
  | { kind: 'apron-joint', legSize: number, apronH: number, apronT: number, joinery: Joinery, tenon?: { length: number, thick: number, width: number }, label: string }
  | { kind: 'top-attach', topT: number, apronH: number, apronT: number, how: 'figure8' | 'clips' | 'screws', label: string }
  | { kind: 'shelf', railH: number, shelfT: number, label: string }
  | { kind: 'case-corner', t: number, joinery: Joinery, label: string }
  | { kind: 'drawer', front: number, boxT: number, slide: number, label: string }

/** What the design writer returns: a design (with whether its size was estimated) or why it can't plan the piece */
export type DesignResult =
  | { spec: DesignSpec, sizeEstimated: boolean, match?: DesignMatch }
  | { unsupported: true, reason: string }

/** What the match check found comparing the drawn design with the photos */
export interface DesignMatch {
  score: number
  matches: string[]
  /** Differences found on the first drawing and corrected in this design */
  fixed: string[]
  /** Differences the plan can't draw */
  cannot: string[]
}
