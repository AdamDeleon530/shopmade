/** What a store's dimension drawing says, piece by piece. */

export interface DiagramMeasurement {
  /** Plain description: "Top length, leaves out", "Seat height" */
  label: string
  inches: number
  /** Which way it runs on the piece */
  what: 'length' | 'width' | 'depth' | 'height' | 'thickness' | 'spacing' | 'clearance' | 'other'
  /** False when the drawing could mean two things */
  certain: boolean
  /** When not certain: the readings it could be */
  alternatives?: string[]
}

export interface DiagramPiece {
  /** "Dining table", "Dining chair", "Extension leaf" */
  name: string
  measurements: DiagramMeasurement[]
  /** Overall size in inches when the drawing gives it (width = the long side seen from the front) */
  overall?: { width?: number, depth?: number, height?: number }
  /** For pieces that change size: "Leaves out" / "Leaves in" */
  note?: string
}

/** A sum the drawing implies, checked by the server, not the model */
export interface DiagramCheck {
  piece: string
  whole: string
  printed: number
  added: number
  ok: boolean
  /** "68.5 + 2 × 17.9 = 104.3" */
  math: string
}

export interface DiagramQuestion {
  id: string
  /** Which piece it is about */
  piece: string
  question: string
  options: string[]
  why: string
}

export interface DiagramReading {
  image: string
  pieces: DiagramPiece[]
  checks: DiagramCheck[]
  questions: DiagramQuestion[]
}
