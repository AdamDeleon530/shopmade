import { index, jsonb, pgTable, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core'
import type { Product, ProductDimensions } from '#shared/types/product'
import type { PhotoAnswers, PhotoCheck } from '#shared/types/photoCheck'
import type { DiagramReading } from '#shared/types/diagram'
import type { DesignResult, DesignSpec, Tier } from '#shared/types/plan'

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

/** Dimension drawings read by Claude, shared by everyone who pastes a link to that product. */
export const diagramReads = pgTable('diagram_reads', {
  /** Image URL without its query string */
  imageKey: text('image_key').primaryKey(),
  result: jsonb('result').$type<DiagramReading>().notNull(),
  model: text('model').notNull(),
  /** Signed-in user id, or a hashed IP for visitors (for the daily limit) */
  requester: text('requester').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow()
}, t => [index('diagram_reads_requester_idx').on(t.requester, t.createdAt), index('diagram_reads_created_idx').on(t.createdAt)])

/** Every photo check run, kept for the plan and as the daily usage count. */
export const photoChecks = pgTable('photo_checks', {
  id: uuid('id').primaryKey().defaultRandom(),
  /** Signed-in user who ran it, or null for visitors (checks of store links are shared by everyone) */
  userId: uuid('user_id').references(() => users.id, { onDelete: 'set null' }),
  /** User id or hashed IP, for daily limits */
  requester: text('requester').notNull().default(''),
  /** Store page the photos came from; null for uploaded photos */
  sourceUrl: text('source_url'),
  result: jsonb('result').$type<PhotoCheck>().notNull(),
  dims: jsonb('dims').$type<ProductDimensions>(),
  /** Uploaded photos (resized data URLs), kept so the design step and match check can see them */
  images: jsonb('images').$type<string[]>(),
  model: text('model').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow()
}, t => [index('photo_checks_user_idx').on(t.userId, t.createdAt), index('photo_checks_source_idx').on(t.sourceUrl, t.createdAt), index('photo_checks_requester_idx').on(t.requester, t.createdAt)])

/** Designs written from a photo check, its answers and the size; shared by everyone with the same inputs */
export const designs = pgTable('designs', {
  key: text('key').primaryKey(),
  checkId: uuid('check_id').references(() => photoChecks.id, { onDelete: 'cascade' }),
  /** { spec, sizeEstimated } or { unsupported, reason } */
  spec: jsonb('spec').$type<DesignResult>().notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow()
})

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
  spec: jsonb('spec').$type<DesignSpec>(),
  tier: text('tier').$type<Tier>(),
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
