import { describe, expect, it } from 'vitest'
import { buildResumeHash, readResumeHash } from '../shared/utils/resume'
import { safeRedirect } from '../shared/utils/safeRedirect'
import { targetFromPath } from '../shared/utils/targetUrl'

describe('finishing an action after sign-in', () => {
  it('round-trips the action, a typed size and the chosen piece', () => {
    const h = buildResumeHash({ then: 'check', size: { width: 84, depth: 40, height: 30 }, piece: 'Dining chair' })
    expect(readResumeHash(h)).toEqual({ then: 'check', size: { width: 84, depth: 40, height: 30 }, piece: 'Dining chair' })
  })
  it('ignores partial sizes and unknown actions', () => {
    expect(readResumeHash(buildResumeHash({ then: 'save', size: { width: 84 } }))).toEqual({ then: 'save' })
    expect(readResumeHash('#then=delete')).toBeUndefined()
    expect(readResumeHash('')).toBeUndefined()
  })
  it('survives the sign-in redirect and never becomes part of the store link', () => {
    const back = '/https://www.castlery.com/us/products/seb?color=oak' + buildResumeHash({ then: 'check' })
    expect(safeRedirect(back)).toBe(back)
    expect(targetFromPath(back)).toBe('https://www.castlery.com/us/products/seb?color=oak')
  })
})
