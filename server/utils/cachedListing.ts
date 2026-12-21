import { fetchListing } from './fetchListing'

/** One read per URL per 24 hours, shared across users. */
export const cachedListing = defineCachedFunction(
  async (event, url: string) => fetchListing(url, useRuntimeConfig(event).botContact),
  { maxAge: 60 * 60 * 24, name: 'listing', getKey: (_e, url: string) => url, swr: false }
)
