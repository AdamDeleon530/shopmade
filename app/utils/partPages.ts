import type { Part } from '#shared/types/plan'

export interface PartCellPlace { part: Part, x: number, y: number, w: number, h: number }

/** Cell size for one part drawn on its own (phones) */
export function cellSize(p: Part): { w: number, h: number } {
  if (/legs?\b/i.test(p.name) && p.l > p.w * 3 && p.l > 12) return { w: 525, h: 466 }
  if ((p.l / Math.max(p.w, 1) > 5 && p.make !== 'cut-from-sheet') || /^Top/.test(p.name)) return { w: 525, h: 233 }
  return { w: 262.5, h: 233 }
}

const COLS = 4, ROWS = 3, CW = 262.5, CH = 233

/**
 * Lay part drawings out on sheets of 4 × 3 cells: legs get a 2 × 2 block (drawn upright with room
 * for notes), long rails and aprons 2 × 1, everything else one cell. Fills each sheet in order.
 */
export function partPages(parts: Part[]): PartCellPlace[][] {
  const span = (p: Part): [number, number] => {
    if (/legs?\b/i.test(p.name) && p.l > p.w * 3 && p.l > 12) return [2, 2]
    if ((p.l / Math.max(p.w, 1) > 5 && p.make !== 'cut-from-sheet') || /^Top/.test(p.name)) return [2, 1]
    return [1, 1]
  }
  const pages: PartCellPlace[][] = []
  let grid: boolean[][] = [], page: PartCellPlace[] = []
  const fresh = () => { grid = Array.from({ length: ROWS }, () => Array(COLS).fill(false)); page = []; pages.push(page) }
  fresh()
  for (const p of parts) {
    const [cw, ch] = span(p)
    let placed = false
    for (let tries = 0; tries < 2 && !placed; tries++) {
      for (let r = 0; r <= ROWS - ch && !placed; r++) {
        for (let c = 0; c <= COLS - cw && !placed; c++) {
          let free = true
          for (let i = 0; i < ch; i++) for (let j = 0; j < cw; j++) if (grid[r + i]![c + j]) free = false
          if (!free) continue
          for (let i = 0; i < ch; i++) for (let j = 0; j < cw; j++) grid[r + i]![c + j] = true
          page.push({ part: p, x: c * CW, y: r * CH, w: cw * CW, h: ch * CH })
          placed = true
        }
      }
      if (!placed) fresh()
    }
  }
  return pages.filter(pg => pg.length)
}
