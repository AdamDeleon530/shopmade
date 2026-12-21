/**
 * Carry an unfinished action through sign-in in the URL fragment (#then=check&w=84...).
 * The fragment never reaches the server and is never part of the store link.
 */
export type ResumeAction = 'check' | 'save'
export interface ResumeState { then: ResumeAction, size?: { width?: number, depth?: number, height?: number }, piece?: string }

export function buildResumeHash(state: ResumeState): string {
  const q = new URLSearchParams({ then: state.then })
  const s = state.size
  if (s?.width && s.depth && s.height) { q.set('w', String(s.width)); q.set('d', String(s.depth)); q.set('h', String(s.height)) }
  if (state.piece) q.set('piece', state.piece.slice(0, 60))
  return `#${q.toString()}`
}

export function readResumeHash(hash: string): ResumeState | undefined {
  const q = new URLSearchParams(hash.replace(/^#/, ''))
  const then = q.get('then')
  if (then !== 'check' && then !== 'save') return undefined
  const n = (k: string) => { const v = Number(q.get(k)); return Number.isFinite(v) && v > 0 && v <= 400 ? v : undefined }
  const size = { width: n('w'), depth: n('d'), height: n('h') }
  return { then, ...(size.width && size.depth && size.height ? { size } : {}), ...(q.get('piece') ? { piece: q.get('piece')!.slice(0, 60) } : {}) }
}
