import { index, jsonb, pgTable, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core'
import type { Product, ProductDimensions } from '#shared/types/product'
import type { PhotoAnswers, PhotoCheck } from '#shared/types/photoCheck'

export const users = pgTable('users', {
  id: uuid('id').primaryKey().defaultRandom(),
  googleSub: text('google_sub').notNull(),
  email: text('email').notNull(),
  name: text('name'),
  avatarUrl: text('avatar_url'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  lastSignInAt: timestamp('last_sign_in_at', { withTimezone: true }).notNull().defaultNow()
}, t => [
  uniqueIndex('users_google_sub_idx').on(t.googleSub),
  index('users_email_idx').on(t.email)
])

/** Every photo check run, kept for the plan and as the daily usage count. */
export const photoChecks = pgTable('photo_checks', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  /** Store page the photos came from; null for uploaded photos */
  sourceUrl: text('source_url'),
  result: jsonb('result').$type<PhotoCheck>().notNull(),
  dims: jsonb('dims').$type<ProductDimensions>(),
  model: text('model').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow()
}, t => [index('photo_checks_user_idx').on(t.userId, t.createdAt)])

/** A saved plan: the product it came from, the size we used, and (later) the 3D model and drawings. */
export const plans = pgTable('plans', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  sourceUrl: text('source_url').notNull(),
  store: text('store').notNull(),
  title: text('title').notNull(),
  /** Snapshot of the listing when the plan was saved */
  product: jsonb('product').$type<Product>().notNull(),
  /** Size the plan is built to: from the listing, or what the user told us */
  dims: jsonb('dims').$type<ProductDimensions>(),
  checkId: uuid('check_id').references(() => photoChecks.id, { onDelete: 'set null' }),
  answers: jsonb('answers').$type<PhotoAnswers>(),
  status: text('status', { enum: ['draft', 'checking', 'ready'] }).notNull().default('draft'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow()
}, t => [
  index('plans_user_idx').on(t.userId, t.updatedAt),
  uniqueIndex('plans_user_source_idx').on(t.userId, t.sourceUrl)
])

export type User = typeof users.$inferSelect
export type Plan = typeof plans.$inferSelect
export type PhotoCheckRow = typeof photoChecks.$inferSelect
