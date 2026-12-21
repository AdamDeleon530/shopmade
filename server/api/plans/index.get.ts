import { desc, eq } from 'drizzle-orm'

/** GET /api/plans -> the signed-in user's plans, newest first */
export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const db = useDb()
  return db.select({
    id: schema.plans.id, title: schema.plans.title, store: schema.plans.store, sourceUrl: schema.plans.sourceUrl,
    dims: schema.plans.dims, checkId: schema.plans.checkId, status: schema.plans.status, updatedAt: schema.plans.updatedAt
  }).from(schema.plans).where(eq(schema.plans.userId, user.id)).orderBy(desc(schema.plans.updatedAt)).limit(200)
})
