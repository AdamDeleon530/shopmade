import { describe, expect, it } from 'vitest'
import { safeRedirect } from '../shared/utils/safeRedirect'

describe('safeRedirect', () => {
  it('keeps same-site paths, including product routes', () => {
    expect(safeRedirect('/plans')).toBe('/plans')
    expect(safeRedirect('/https://www.store.com/p/1?x=2')).toBe('/https://www.store.com/p/1?x=2')
  })
  it('refuses anything that could leave the site', () => {
    for (const bad of ['https://evil.com', '//evil.com', '/\\evil.com', 'javascript:alert(1)', '/a\r\nSet-Cookie: x', undefined, 42]) {
      expect(safeRedirect(bad)).toBe('/')
    }
  })
})
