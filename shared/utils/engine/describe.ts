/**
 * The design in plain words, written from the same spec the drawings come from, so the cover sheet,
 * the plan page and the reviewer all describe exactly what's drawn.
 */
import type { DesignSpec, Plan } from '../../types/plan'
import { fmtIn } from './fraction'

export interface Description { label: string, text: string }

export function describeDesign(spec: DesignSpec, plan?: Plan): Description[] {
  const out: Description[] = []
  const { width: W, depth: D, height: H } = spec.size
  out.push({ label: 'Overall', text: `${fmtIn(W)} long, ${fmtIn(D)} deep, ${fmtIn(H)} high` })
  if (spec.kind === 'table') {
    const l = spec.legs, s = l.size
    // What was drawn wins over what was asked for (the engine limits the lean to what fits under the top)
    const drawnLeg = plan?.parts.find(p => /^Legs/.test(p.name))?.features?.find(f => f.kind === 'tapered') as Extract<NonNullable<Plan['parts'][number]['features']>[number], { kind: 'tapered' }> | undefined
    const sh = l.shape && drawnLeg ? { ...l.shape, splay: drawnLeg.splay, splayDir: drawnLeg.splayDir ?? l.shape.splayDir, foot: drawnLeg.foot } : l.shape
    let legs: string
    if (l.style === 'sled') legs = `Sled ends: at each end two ${s ? `${fmtIn(s)} ` : ''}posts on a floor runner, capped by a rail under the top`
    else if (l.style === 'panel') legs = `Solid slab ends${s ? `, ${fmtIn(s)} thick` : ''}`
    else if (l.style === 'turned') legs = `4 turned legs${s ? `, ${fmtIn(s)} square at the blocks` : ''}`
    else if (l.style === 'L') legs = '4 L-shaped legs made from two boards each'
    else {
      const taper = l.style === 'tapered' && sh?.foot && sh.foot < 1 && s ? `, ${fmtIn(s)} at the top tapering to ${fmtIn(s * sh.foot)} at the floor` : s ? `, ${fmtIn(s)} square` : ''
      const lean = sh?.splay ? `, leaning out ${sh.splay}° ${sh.splayDir === 'length' ? 'toward the ends' : sh.splayDir === 'depth' ? 'toward the sides' : 'toward the corners'}` : ''
      const sec = sh?.section && sh.section !== 'square' ? `${sh.section} ` : ''
      const taperR = sec ? taper.replace(' square', '') : taper
      legs = `4 ${sec}${l.style === 'tapered' ? 'tapered' : sec ? '' : 'square'} legs${taperR}${lean}`.replace(/ +/g, ' ')
      if (sh?.bracket) legs += ', curved brackets at the aprons'
    }
    out.push({ label: 'Legs', text: legs })
    const t = spec.top
    const parts = [`${fmtIn(t.thick ?? 1.5)} thick`]
    if (t.split) parts.push(`${t.split.pieces} ${t.split.dir === 'along' ? 'planks' : 'pieces'} with a ${fmtIn(t.split.gap)} gap ${t.split.dir === 'along' ? 'running the length' : 'across the width'}`)
    if (t.ends) parts.push(`${fmtIn(t.ends)} boards across each end`)
    parts.push(t.edge === 'bevel' ? 'beveled underneath at the edge' : t.edge === 'round' ? 'rounded edge' : 'square edge')
    if (t.corner && t.corner > 0.2) parts.push(`${fmtIn(t.corner)} radius corners`)
    parts.push(`overhangs ${fmtIn(t.overhangEnd)} at the ends and ${fmtIn(t.overhangSide)} at the sides`)
    out.push({ label: 'Top', text: parts.join(', ') })
    const frame = [spec.apron ? `${fmtIn(spec.apron.height)} apron` : '', spec.lowerShelf ? `lower shelf ${fmtIn(spec.lowerShelf.height)} up` : '', spec.stretchers !== 'none' ? `${spec.stretchers === 'H' ? 'H-' : 'end '}stretchers` : ''].filter(Boolean)
    if (frame.length) out.push({ label: 'Frame', text: frame.join(', ') })
  } else {
    const c = spec
    const bays = c.bays.map(b => [b.drawers ? `${b.drawers} drawer${b.drawers > 1 ? 's' : ''}` : '', b.door !== 'none' ? (b.door === 'pair' ? 'a pair of doors' : 'a door') : ''].filter(Boolean).join(' over ') || 'open').join(' | ')
    out.push({ label: 'Layout', text: `${c.bays.length} bay${c.bays.length > 1 ? 's' : ''}: ${bays}` })
    out.push({ label: 'Box', text: `${c.box === 'plywood' ? 'Plywood' : 'Solid boards'}${c.back ? ' with a back' : ''}${c.shelves ? `, ${c.shelves} shelf${c.shelves > 1 ? 'ves' : ''}` : ''}` })
    out.push({ label: 'Base', text: c.base.style === 'none' ? 'Sits on the floor' : c.base.style === 'plinth' ? `${fmtIn(c.base.height)} plinth` : `${fmtIn(c.base.height)} legs` })
  }
  const j = { pocket: 'Pocket screws and glue', screws: 'Glue and screws', dowels: 'Dowels and glue', mortise: 'Mortise and tenon' }[spec.joinery]
  out.push({ label: 'Joinery', text: j })
  if (plan) {
    out.push({ label: 'Parts', text: `${plan.parts.reduce((n, p) => n + p.qty, 0)} pieces (${plan.parts.length} kinds) from ${plan.boards.length} board${plan.boards.length === 1 ? '' : 's'}${plan.sheets.length ? ` and ${plan.sheets.length} sheet${plan.sheets.length > 1 ? 's' : ''}` : ''}` })
    out.push({ label: 'Materials', text: `$${plan.cost.low.toLocaleString('en-US')} to $${plan.cost.high.toLocaleString('en-US')}, ${plan.tier === 'mid' ? 'mid-range' : plan.tier}` })
  }
  return out
}
