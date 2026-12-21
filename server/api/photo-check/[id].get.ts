import { and, eq } from 'drizzle-orm'

/** GET /api/photo-check/:id -> the check, its size, and answers from the plan it belongs to (owner only) */
export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const id = getRouterParam(event, 'id') ?? ''
  if (!/^[0-9a-f-]{36}$/i.test(id)) throw createError({ statusCode: 404, statusMessage: 'Photo check not found.' })
  const db = useDb()
  const [row] = await db.select().from(schema.photoChecks).where(and(eq(schema.photoChecks.id, id), eq(schema.photoChecks.userId, user.id))).limit(1)
  if (!row) throw createError({ statusCode: 404, statusMessage: 'Photo check not found.' })
  const [plan] = await db.select({ id: schema.plans.id, answers: schema.plans.answers }).from(schema.plans)
    .where(and(eq(schema.plans.checkId, id), eq(schema.plans.userId, user.id))).limit(1)
  return { check: row.result, dims: row.dims, sourceUrl: row.sourceUrl, planId: plan?.id, answers: plan?.answers ?? {} }
})
