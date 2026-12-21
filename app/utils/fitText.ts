/**
 * Keep SVG text inside its space. Estimates the width from the character count (Public Sans
 * averages about 0.56 em); when too wide, squeezes it with textLength so it can never run over.
 */
export function fitText(text: string, maxWidth: number, fontPx: number): Record<string, string | number> {
  const est = text.length * fontPx * 0.56
  return est > maxWidth ? { textLength: Math.max(10, maxWidth), lengthAdjust: 'spacingAndGlyphs' } : {}
}

/** Split text into lines that fit a width, at most `max` lines; the last one ends in … when cut */
export function wrapText(text: string, maxWidth: number, fontPx: number, max = 2): string[] {
  const per = Math.max(8, Math.floor(maxWidth / (fontPx * 0.56)))
  const lines: string[] = []
  let cur = ''
  for (const w of text.split(/\s+/).filter(Boolean)) {
    if ((cur + ' ' + w).trim().length > per && cur) { lines.push(cur); cur = w } else cur = (cur + ' ' + w).trim()
  }
  if (cur) lines.push(cur)
  if (lines.length <= max) return lines
  const out = lines.slice(0, max)
  out[max - 1] = out[max - 1]!.replace(/\s*\S*$/, '') + '…'
  return out
}
