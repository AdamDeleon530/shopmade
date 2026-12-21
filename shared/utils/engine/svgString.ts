/**
 * Plain line drawings as SVG text, for the server: the match check rasterizes these and shows them
 * to Claude beside the photos. Black lines on white, no words, the same geometry as the blueprints.
 */
import type { Plan } from '../../types/plan'
import { boundsOf, isoBoxes, isoBounds, orthoRects } from './draw'

const f = (n: number) => Math.round(n * 10) / 10

export function frontSvg(plan: Plan, size = 640): string {
  const rects = orthoRects(plan, 'front')
  const b = boundsOf(rects)
  const k = (size - 40) / Math.max(b.maxX - b.minX, b.maxY - b.minY)
  const X = (v: number) => f(20 + (v - b.minX) * k), Y = (v: number) => f(20 + (v - b.minY) * k)
  const w = f((b.maxX - b.minX) * k + 40), h = f((b.maxY - b.minY) * k + 40)
  const shapes = rects.map(r => r.poly
    ? `<polygon points="${r.poly.map(([u, v]) => `${X(u)},${Y(v)}`).join(' ')}"/>`
    : `<rect x="${X(r.x)}" y="${Y(r.y)}" width="${f(r.w * k)}" height="${f(r.h * k)}"/>`).join('')
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><rect width="100%" height="100%" fill="#fff"/><g fill="#e9edf2" stroke="#111" stroke-width="1.5" stroke-linejoin="round">${shapes}</g></svg>`
}

export function isoSvg(plan: Plan, size = 640): string {
  const boxes = isoBoxes(plan)
  const b = isoBounds(boxes)
  const k = (size - 40) / Math.max(b.maxX - b.minX, b.maxY - b.minY)
  const P = (p: [number, number]) => `${f(20 + (p[0] - b.minX) * k)},${f(20 + (p[1] - b.minY) * k)}`
  const fill = { top: '#ffffff', front: '#dfe5ec', right: '#c3ccd8', round: '#dfe5ec' }
  const faces = boxes.flatMap(x => x.faces).map(fc => `<polygon fill="${fill[fc.side]}" points="${fc.pts.map(P).join(' ')}"/>`).join('')
  const w = f((b.maxX - b.minX) * k + 40), h = f((b.maxY - b.minY) * k + 40)
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><rect width="100%" height="100%" fill="#fff"/><g stroke="#111" stroke-width="1.2" stroke-linejoin="round">${faces}</g></svg>`
}
