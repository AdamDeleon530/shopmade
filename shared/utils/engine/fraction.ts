/** Inches to a tape-measure string, rounded to 1/16: 28.25 -> 28-1/4" */
export function fmtIn(x: number, mark = '"'): string {
  const neg = x < 0
  const n = Math.round(Math.abs(x) * 16)
  const whole = Math.floor(n / 16)
  let rem = n % 16
  let den = 16
  while (rem && rem % 2 === 0) { rem /= 2; den /= 2 }
  const s = rem ? (whole ? `${whole}-${rem}/${den}` : `${rem}/${den}`) : `${whole}`
  return `${neg ? '-' : ''}${s}${mark}`
}

/** Round to the nearest 1/16 */
export const r16 = (x: number) => Math.round(x * 16) / 16
