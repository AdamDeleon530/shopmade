// Runs before `nuxt build` on Vercel. Applies pending migrations, or skips when no database is set.
import { neon } from '@neondatabase/serverless'
import { drizzle } from 'drizzle-orm/neon-http'
import { migrate } from 'drizzle-orm/neon-http/migrator'

const url = process.env.DATABASE_URL
if (!url) {
  console.log('[migrate] DATABASE_URL is not set; skipping migrations.')
} else {
  await migrate(drizzle(neon(url)), { migrationsFolder: './server/database/migrations' })
  console.log('[migrate] Database is up to date.')
}
