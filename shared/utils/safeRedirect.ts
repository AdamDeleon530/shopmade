/** Only same-site paths survive; anything else (other hosts, protocol-relative, backslashes) becomes "/". */
export function safeRedirect(value: unknown, fallback = '/'): string {
  if (typeof value !== 'string' || !value.startsWith('/')) return fallback
  if (value.startsWith('//') || value.startsWith('/\\') || /[\r\n]/.test(value)) return fallback
  return value.slice(0, 2048)
}
