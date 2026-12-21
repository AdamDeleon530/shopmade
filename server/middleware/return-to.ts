/** Remember where to come back to after Google sign-in (/auth/google?redirect=/some/path). */
export default defineEventHandler((event) => {
  const url = getRequestURL(event)
  if (url.pathname !== '/auth/google' || url.searchParams.has('code')) return
  const back = url.searchParams.get('redirect')
  if (back) setCookie(event, 'sm_return', safeRedirect(back), { httpOnly: true, sameSite: 'lax', secure: url.protocol === 'https:', maxAge: 600, path: '/' })
})
