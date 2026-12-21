import type { CaseSpec, DesignSpec, TableSpec } from '../../shared/types/plan'

// The Hacienda table from this project (Rev B), checked by hand in Python (calc.py)
export const hacienda: DesignSpec = {
  kind: 'table', use: 'dining', name: 'Hacienda dining table', joinery: 'mortise',
  size: { width: 120, depth: 40, height: 30 },
  top: { boards: 'wide', overhangEnd: 3, overhangSide: 3 },
  legs: { style: 'turned', inset: 0 },
  apron: { height: 5, setback: 0.5 },
  lowerShelf: null, stretchers: 'ends'
}

const tables: TableSpec[] = []
for (const use of ['dining', 'coffee', 'console', 'side', 'bench', 'desk'] as const) {
  for (const legs of ['square', 'L', 'tapered', 'turned'] as const) {
    for (const shelf of [false, true]) {
      for (const stretchers of ['none', 'ends', 'H'] as const) {
        const size = { dining: [84, 40, 30], coffee: [48, 24, 18], console: [60, 14, 30], side: [20, 20, 24], bench: [60, 14, 18], desk: [54, 24, 30] }[use]
        tables.push({ kind: 'table', use, size: { width: size[0]!, depth: size[1]!, height: size[2]! },
          top: { boards: 'wide', overhangEnd: 1.5, overhangSide: 1 }, legs: { style: legs, inset: 0 },
          apron: use === 'bench' && shelf ? null : { height: 3.5, setback: 0.5 },
          lowerShelf: shelf && size[2]! >= 18 ? { height: 7, gap: 0.5 } : null, stretchers: shelf ? 'none' : stretchers })
      }
    }
  }
}
const cases: CaseSpec[] = []
for (const use of ['nightstand', 'sideboard', 'bookcase', 'dresser'] as const) {
  for (const box of ['plywood', 'boards'] as const) {
    for (const base of ['legs', 'plinth', 'none'] as const) {
      const s = { nightstand: [22, 16, 24], sideboard: [60, 18, 32], bookcase: [36, 11.25, 72], dresser: [48, 19, 34] }[use]
      cases.push({ kind: 'case', use, size: { width: s[0]!, depth: s[1]!, height: s[2]! }, box, base: { style: base, height: base === 'legs' ? 6 : 3.5, legStyle: 'tapered' },
        top: use === 'bookcase' ? null : { overhang: 0.75 }, shelves: use === 'bookcase' ? 4 : 1, dividers: use === 'sideboard' ? 2 : 0, back: 'plywood',
        bays: use === 'sideboard' ? [{ drawers: 1, door: 'single' }, { drawers: 0, door: 'pair' }, { drawers: 1, door: 'single' }]
          : use === 'dresser' ? [{ drawers: 4, door: 'none' }] : use === 'nightstand' ? [{ drawers: 1, door: 'none' }] : [{ drawers: 0, door: 'none' }] })
    }
  }
}
export const designs: Array<[string, DesignSpec]> = [
  ...tables.map((s, i) => [`table ${i}: ${s.use} ${s.legs.style} shelf=${!!s.lowerShelf} ${s.stretchers}`, { ...s, joinery: 'pocket', name: 'x' }] as [string, DesignSpec]),
  ...cases.map((s, i) => [`case ${i}: ${s.use} ${s.box} ${s.base.style}`, { ...s, joinery: 'pocket', name: 'x' }] as [string, DesignSpec])
]
