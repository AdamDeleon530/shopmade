import { neon } from '@neondatabase/serverless'
import { drizzle, type NeonHttpDatabase } from 'drizzle-orm/neon-http'
import * as schema from '../database/schema'

export { schema }
let db: NeonHttpDatabase<typeof schema> | undefined

/** Drizzle over Neon's HTTP driver (one round trip per query, fine for serverless). */
export function useDb() {
  if (db) return db
  const url = useRuntimeConfig().databaseUrl || process.env.DATABASE_URL
  if (!url) {
    throw createError({ statusCode: 503, statusMessage: 'Saving plans needs a database. Set DATABASE_URL.' })
  }
  db = drizzle(neon(url), { schema })
  return db
}
