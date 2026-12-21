import type { BoardToBuy, Part, SheetPiece, SheetToBuy, StockRef } from '../../types/plan'
import { BOARD_LENGTHS, KERF, SHEET, TRIM } from './stock'

const stockKey = (s: StockRef) => `${s.kind}|${s.name}|${s.material}|${s.t}`

/** Pieces to cut from boards: glue-up parts become several boards cut 2" long */
export function boardPieces(parts: Part[]) {
  const out: Array<{ letter: string, length: number, width: number, stock: StockRef }> = []
  for (const p of parts) {
    if (p.stock.kind !== 'board') continue
    if (p.make === 'glue-up') {
      for (let i = 0; i < p.qty * (p.boards ?? 1); i++) out.push({ letter: p.letter, length: p.l + 2, width: p.stock.w, stock: p.stock })
    } else {
      for (let i = 0; i < p.qty; i++) out.push({ letter: p.letter, length: p.l, width: p.w, stock: p.stock })
    }
  }
  return out
}

/**
 * First-fit decreasing into the longest board, then shrink each board to the shortest
 * length that still holds its cuts. Strips narrower than the board are ripped first.
 */
export function packBoards(parts: Part[]): BoardToBuy[] {
  const groups = new Map<string, ReturnType<typeof boardPieces>>()
  for (const piece of boardPieces(parts)) {
    const k = stockKey(piece.stock)
    groups.set(k, [...(groups.get(k) ?? []), piece])
  }
  const boards: BoardToBuy[] = []
  const longest = BOARD_LENGTHS.at(-1)!
  for (const pieces of groups.values()) {
    const stock = pieces[0]!.stock
    // Strips: pieces of the same width ripped side by side when the board is wide enough
    type Bin = { cuts: Array<{ letter: string, length: number }>, width: number, used: number }
    const bins: Bin[] = []
    for (const p of [...pieces].sort((a, b) => b.length - a.length)) {
      if (p.length + TRIM + KERF > longest) throw new Error(`Part ${p.letter} (${p.length}") is longer than a ${longest / 12} ft board`)
      const bin = bins.find(b => b.width === p.width && b.used + p.length + KERF <= longest)
      if (bin) { bin.cuts.push({ letter: p.letter, length: p.length }); bin.used += p.length + KERF }
      else bins.push({ cuts: [{ letter: p.letter, length: p.length }], width: p.width, used: TRIM + p.length + KERF })
    }
    // Two strips share one board when both fit across its width
    const merged: Array<{ strips: Bin[] }> = []
    for (const b of bins) {
      const host = merged.find(m => m.strips.length === 1 && m.strips[0]!.width + b.width + KERF <= stock.w + 1e-6 && Math.max(m.strips[0]!.used, b.used) <= longest)
      if (host && b.width < stock.w - 0.05 && host.strips[0]!.width < stock.w - 0.05) host.strips.push(b)
      else merged.push({ strips: [b] })
    }
    for (const m of merged) {
      const used = Math.max(...m.strips.map(s => s.used))
      const length = BOARD_LENGTHS.find(l => l >= used - 1e-6)!
      const rips = m.strips.length > 1 || m.strips[0]!.width < stock.w - 0.05 ? m.strips.map(s => s.width) : undefined
      boards.push({ id: '', stock, length, cuts: m.strips.flatMap(s => s.cuts), rips, waste: length - used })
    }
  }
  boards.sort((a, b) => a.stock.name.localeCompare(b.stock.name) || b.length - a.length)
  boards.forEach((b, i) => { b.id = `B${i + 1}` })
  return boards
}

/**
 * Plywood: rip full-length strips first (one per part width), crosscut parts along each strip,
 * then fit strips across 48" sheets. Grain runs the 96" way; parts longer than 96 are rotated if they fit.
 */
export function packSheets(parts: Part[]): SheetToBuy[] {
  const groups = new Map<string, Array<{ letter: string, w: number, l: number, stock: StockRef }>>()
  for (const p of parts) {
    if (p.stock.kind !== 'sheet') continue
    for (let i = 0; i < p.qty; i++) {
      let w = p.w, l = p.l
      if (l > SHEET.l && w <= SHEET.l && l <= SHEET.w) [w, l] = [l, w]
      if (w > l && w <= SHEET.l && l <= SHEET.w) [w, l] = [l, w] // keep the long side with the grain
      if (l > SHEET.l || w > SHEET.w) throw new Error(`Part ${p.letter} (${w}" x ${l}") does not fit on a 4 x 8 sheet`)
      const k = stockKey(p.stock)
      groups.set(k, [...(groups.get(k) ?? []), { letter: p.letter, w, l, stock: p.stock }])
    }
  }
  const sheets: SheetToBuy[] = []
  for (const pieces of groups.values()) {
    const stock = pieces[0]!.stock
    type Strip = { width: number, pieces: Array<{ letter: string, w: number, l: number, y: number }>, used: number }
    const strips: Strip[] = []
    for (const p of [...pieces].sort((a, b) => b.w - a.w || b.l - a.l)) {
      const s = strips.find(st => st.width >= p.w - 1e-6 && st.width - p.w < 4 && st.used + p.l <= SHEET.l + 1e-6)
      if (s) { s.pieces.push({ ...p, y: s.used }); s.used += p.l + KERF }
      else strips.push({ width: p.w, pieces: [{ ...p, y: 0 }], used: p.l + KERF })
    }
    const bins: Array<{ strips: Array<Strip & { x: number }>, used: number }> = []
    for (const st of strips.sort((a, b) => b.width - a.width)) {
      const b = bins.find(bn => bn.used + st.width <= SHEET.w + 1e-6)
      if (b) { b.strips.push({ ...st, x: b.used }); b.used += st.width + KERF }
      else bins.push({ strips: [{ ...st, x: 0 }], used: st.width + KERF })
    }
    for (const b of bins) {
      const placed: SheetPiece[] = b.strips.flatMap(st => st.pieces.map(p => ({ letter: p.letter, x: st.x, y: p.y, w: p.w, l: p.l })))
      sheets.push({ id: '', stock, pieces: placed, usedArea: placed.reduce((a, p) => a + p.w * p.l, 0) })
    }
  }
  sheets.forEach((s, i) => { s.id = `S${i + 1}` })
  return sheets
}
