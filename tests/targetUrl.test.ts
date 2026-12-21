import { describe, expect, it } from 'vitest'
import { isPrivateHost, storeName, targetFromPath } from '../shared/utils/targetUrl'

describe('targetFromPath', () => {
  it('reads a normal prefixed URL with its query string', () => {
    expect(targetFromPath('/https://www.store.com/products/oak-table?color=oak&size=84'))
      .toBe('https://www.store.com/products/oak-table?color=oak&size=84')
  })
  it('repairs a collapsed https:/', () => {
    expect(targetFromPath('/https:/www.store.com/p/1')).toBe('https://www.store.com/p/1')
  })
  it('decodes a fully encoded URL', () => {
    expect(targetFromPath('/https%3A%2F%2Fwww.store.com%2Fp%2F1%3Fa%3Db')).toBe('https://www.store.com/p/1?a=b')
  })
  it('adds https to a bare domain', () => {
    expect(targetFromPath('/store.com/products/x')).toBe('https://store.com/products/x')
  })
  it('drops the #fragment', () => {
    expect(targetFromPath('/https://store.com/p#reviews')).toBe('https://store.com/p')
  })
  it('rejects junk, other schemes, internal hosts and our own site', () => {
    expect(targetFromPath('/')).toBeNull()
    expect(targetFromPath('/hello')).toBeNull()
    expect(targetFromPath('/javascript:alert(1)')).toBeNull()
    expect(targetFromPath('/ftp://store.com/x')).toBeNull()
    expect(targetFromPath('/http://localhost:3000/x')).toBeNull()
    expect(targetFromPath('/http://192.168.1.10/x')).toBeNull()
    expect(targetFromPath('/http://169.254.169.254/latest')).toBeNull()
    expect(targetFromPath('/https://shopmade.app/https://x.com', ['shopmade.app'])).toBeNull()
  })
})

describe('helpers', () => {
  it('names the store', () => expect(storeName('https://www.potterybarn.com/p')).toBe('potterybarn.com'))
  it('flags private hosts', () => {
    expect(isPrivateHost('10.0.0.5')).toBe(true)
    expect(isPrivateHost('172.20.1.1')).toBe(true)
    expect(isPrivateHost('store.com')).toBe(false)
  })
})
