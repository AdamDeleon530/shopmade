import type { H3Event } from 'h3'

/**
 * GET /auth/google?redirect=/path
 * First visit sends the user to Google; Google sends them back here with a code.
 */
export default defineOAuthGoogleEventHandler({
  config: { scope: ['openid', 'email', 'profile'], authorizationParams: { prompt: 'select_account' } },
  async onSuccess(e, { user: g }) {
    // nuxt-auth-utils 0.6 types this as Nuxt's newer RequestEvent; at runtime it is the h3 event.
    const event = e as unknown as H3Event
    if (!g?.sub || !g?.email || g.email_verified === false) {
      return sendRedirect(event, '/sign-in?error=email')
    }
    const db = useDb()
    const values = { googleSub: String(g.sub), email: String(g.email), name: g.name ?? null, avatarUrl: g.picture ?? null }
    const [user] = await db.insert(schema.users).values(values)
      .onConflictDoUpdate({ target: schema.users.googleSub, set: { ...values, lastSignInAt: new Date() } })
      .returning()
    if (!user) throw createError({ statusCode: 500, statusMessage: 'Could not save your account.' })

    await setUserSession(event, { user: { id: user.id, email: user.email, name: user.name, avatarUrl: user.avatarUrl } })
    const back = safeRedirect(getCookie(event, 'sm_return'))
    deleteCookie(event, 'sm_return')
    return sendRedirect(event, back)
  },
  onError(e, error) {
    const event = e as unknown as H3Event
    console.error('[auth/google]', error)
    return sendRedirect(event, '/sign-in?error=google')
  }
})

