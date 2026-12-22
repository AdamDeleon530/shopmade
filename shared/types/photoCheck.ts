/**
 * The photo check: two readers look at the photos without seeing each other's answer,
 * then a reconcile step keeps what they agree on and turns every disagreement into a question.
 */

export type Confidence = 'high' | 'medium' | 'low'

/** One distinct component, as one reader saw it */
export interface PartReading {
  /** Short, plain name: "leg", "apron (long side)", "top board", "lower shelf slat" */
  name: string
  count: number
  /** How it is shaped or built: "L-shaped, two boards joined along the edge", "turned round leg", "solid square post" */
  shape: string
  /** What it looks like it is made of: "cedar board", "plywood with edge banding", "unknown" */
  material: string
  /** How it attaches to its neighbours, only if visible: "pocket screws", "mortise and tenon", "not visible" */
  joinery: string
  confidence: Confidence
  /** What in the photo shows this, e.g. "end grain visible at the top of each leg in photo 2" */
  evidence: string
  /** Photo numbers (1-based) where the part can be seen */
  photos: number[]
}

/** Something the photos cannot settle. Asked to the user, never guessed. */
export interface OpenQuestion {
  id: string
  question: string
  /** 2 to 4 short answers the user can tap */
  options: string[]
  /** Why the photos can't settle it */
  why: string
  /** Name of the part it is about, when there is one */
  part?: string
  /** "readers-disagree": the two readers saw it differently; "not-visible": hidden in every photo */
  kind: 'readers-disagree' | 'not-visible'
}

export interface PhotoReading {
  /** What the piece is: "outdoor cooler cart", "trestle dining table" */
  item: string
  style: string
  parts: PartReading[]
  /** Things the readers could not see; become questions */
  unknowns: Array<{ question: string, options: string[], why: string, part?: string }>
  /** Changes a builder might want that are NOT in the photo. Shown as suggestions only. */
  upgrades: Array<{ title: string, why: string }>
  /** Objects in the photos with a known real size, useful for scale */
  sizingObjects: Array<{ name: string, note: string }>
  /** Watermarks, logos or credits that suggest these are someone's published plans */
  source?: { text: string, likelyPublishedPlans: boolean }
}

export interface PhotoCheck {
  id: string
  /** Which version of the photo readers made it; older cached checks are read again */
  readerVersion?: number
  item: string
  style: string
  /** Parts both readers agreed on (or the reconciler could settle from the evidence) */
  parts: PartReading[]
  questions: OpenQuestion[]
  upgrades: Array<{ title: string, why: string }>
  sizingObjects: Array<{ name: string, note: string }>
  source?: { text: string, likelyPublishedPlans: boolean }
  /** How many photos were read */
  photoCount: number
  /** The reviewer's answer to every question: from the photo when it shows it, else the simplest build */
  decisions?: Decision[]
  createdAt: string
}

export interface Decision {
  id: string
  answer: string
  reason: string
  /** reviewer: the photos settle it; simplest: they don't, so we chose the simplest build */
  by: 'reviewer' | 'simplest'
}

/** The user's answers, keyed by question id */
export type PhotoAnswers = Record<string, string>
