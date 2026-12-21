import type { StockRef, Tier } from '../../types/plan'

/**
 * What a US home center or lumberyard sells, at actual sizes.
 * Prices are rough per-foot and per-sheet estimates (late 2026), shown as ranges and labeled as estimates;
 * real prices vary by store and region. Keep this file the only place prices live.
 */

export const KERF = 0.125
/** Squaring allowance per board: 1/2" off each end */
export const TRIM = 1

/** Nominal 1x and 2x widths -> actual */
export const WIDTHS: Array<{ nominal: number, actual: number }> = [
  { nominal: 2, actual: 1.5 }, { nominal: 3, actual: 2.5 }, { nominal: 4, actual: 3.5 }, { nominal: 6, actual: 5.5 },
  { nominal: 8, actual: 7.25 }, { nominal: 10, actual: 9.25 }, { nominal: 12, actual: 11.25 }
]

/** Board lengths you can buy, inches */
export const BOARD_LENGTHS = [72, 96, 120, 144]
export const SHEET = { w: 48, l: 96 }

export interface TierStock {
  /** 3/4" boards: species and price per linear foot by nominal width */
  thin: { material: string, perFoot: Record<number, [number, number]> }
  /** 1-1/2" boards (2x stock or 8/4 hardwood) */
  thick: { material: string, perFoot: Record<number, [number, number]>, t: number }
  /** 4x4 posts or glued-up legs */
  post: { material: string, size: number, perFoot: [number, number] }
  plywood: { material: string, perSheet: Record<string, [number, number]> }
  finish: [number, number]
}

export const TIERS: Record<Tier, TierStock> = {
  budget: {
    thin: { material: 'pine (1x common board)', perFoot: { 2: [0.6, 1], 3: [0.9, 1.4], 4: [1, 1.8], 6: [1.6, 2.8], 8: [2.4, 3.8], 10: [3, 4.8], 12: [3.8, 6] } },
    thick: { material: 'construction lumber (2x)', perFoot: { 2: [0.8, 1.2], 4: [0.6, 1], 6: [0.9, 1.4], 8: [1.2, 1.9], 10: [1.6, 2.6], 12: [2.2, 3.4] }, t: 1.5 },
    post: { material: '4x4 fir post', size: 3.5, perFoot: [1.6, 2.6] },
    plywood: { material: 'sanded pine plywood', perSheet: { '3/4': [45, 65], '1/2': [35, 50], '1/4': [20, 30] } },
    finish: [25, 45]
  },
  mid: {
    thin: { material: 'select pine or poplar', perFoot: { 2: [1.5, 2.5], 3: [2.4, 3.6], 4: [3, 4.6], 6: [4.6, 7], 8: [6.6, 9.6], 10: [8.4, 12], 12: [10.5, 15] } },
    thick: { material: 'poplar (8/4) or kiln-dried 2x', perFoot: { 2: [2.2, 3.4], 4: [4.6, 7], 6: [7.2, 11], 8: [9.6, 14] }, t: 1.5 },
    post: { material: 'glued-up poplar leg blank', size: 3, perFoot: [6, 10] },
    plywood: { material: 'birch plywood', perSheet: { '3/4': [70, 95], '1/2': [55, 75], '1/4': [30, 45] } },
    finish: [40, 70]
  },
  premium: {
    thin: { material: 'red or white oak', perFoot: { 2: [2.5, 4], 3: [3.8, 6], 4: [5, 8], 6: [8, 12.5], 8: [11, 17], 10: [14, 22], 12: [17, 27] } },
    thick: { material: 'oak (8/4)', perFoot: { 2: [4, 6.5], 4: [9, 14], 6: [14, 21], 8: [19, 28] }, t: 1.5 },
    post: { material: 'glued-up oak leg blank', size: 3, perFoot: [12, 20] },
    plywood: { material: 'oak plywood', perSheet: { '3/4': [95, 130], '1/2': [75, 100], '1/4': [40, 55] } },
    finish: [60, 110]
  }
}

/** Smallest nominal width whose actual width covers w (undefined when wider than a 12) */
export function widthFor(w: number): { nominal: number, actual: number } | undefined {
  return WIDTHS.find(x => x.actual >= w - 1e-6)
}

export function boardStock(tier: Tier, thickness: 'thin' | 'thick', w: number): StockRef {
  const s = TIERS[tier][thickness]
  const fit = widthFor(w) ?? WIDTHS.at(-1)!
  const t = thickness === 'thin' ? 0.75 : TIERS[tier].thick.t
  const name = `${thickness === 'thin' ? '1' : '2'}x${fit.nominal}`
  return { kind: 'board', name, material: s.material, t, w: fit.actual }
}

export function sheetStock(tier: Tier, thick: '3/4' | '1/2' | '1/4'): StockRef {
  const t = { '3/4': 0.71, '1/2': 0.47, '1/4': 0.22 }[thick]
  return { kind: 'sheet', name: `${thick} plywood`, material: TIERS[tier].plywood.material, t, w: SHEET.w }
}

export function postStock(tier: Tier): StockRef {
  const p = TIERS[tier].post
  return { kind: 'board', name: p.size === 3.5 ? '4x4' : `${p.size}x${p.size} leg blank`, material: p.material, t: p.size, w: p.size }
}

/** Price range for one board of this stock and length */
export function boardPrice(tier: Tier, stock: StockRef, length: number): [number, number] {
  const ft = length / 12
  const s = TIERS[tier]
  if (stock.name === '4x4' || stock.name.includes('leg blank')) return [s.post.perFoot[0] * ft, s.post.perFoot[1] * ft]
  const nominal = Number(stock.name.split('x')[1])
  const table = stock.t >= 1.4 ? s.thick.perFoot : s.thin.perFoot
  const p = table[nominal] ?? table[Math.max(...Object.keys(table).map(Number))]!
  return [p[0] * ft, p[1] * ft]
}

export function sheetPrice(tier: Tier, stock: StockRef): [number, number] {
  const key = stock.t > 0.6 ? '3/4' : stock.t > 0.3 ? '1/2' : '1/4'
  return TIERS[tier].plywood.perSheet[key]!
}
