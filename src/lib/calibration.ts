import type { Calibration, Point } from '../types'

export function defaultNormalizedCorners(): Calibration['imageCorners'] {
  return [
    { x: 0.12, y: 0.9 },
    { x: 0.88, y: 0.9 },
    { x: 0.946, y: 0.16 },
    { x: 0.054, y: 0.16 },
  ]
}

/** True when the four corner handles form a usable convex quad (not collapsed). */
export function isUsableCalibration(corners: Calibration['imageCorners']): boolean {
  if (corners.length !== 4) return false
  for (const c of corners) {
    if (!Number.isFinite(c.x) || !Number.isFinite(c.y)) return false
    if (c.x < -0.05 || c.x > 1.05 || c.y < -0.05 || c.y > 1.05) return false
  }
  const area = Math.abs(polygonArea(corners))
  if (area < 0.04) return false
  return isConvexQuad(corners)
}

function polygonArea(points: readonly Point[]): number {
  let sum = 0
  for (let i = 0; i < points.length; i += 1) {
    const a = points[i]!
    const b = points[(i + 1) % points.length]!
    sum += a.x * b.y - b.x * a.y
  }
  return sum / 2
}

function cross(o: Point, a: Point, b: Point): number {
  return (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x)
}

function isConvexQuad(corners: Calibration['imageCorners']): boolean {
  let sign = 0
  for (let i = 0; i < 4; i += 1) {
    const o = corners[i]!
    const a = corners[(i + 1) % 4]!
    const b = corners[(i + 2) % 4]!
    const c = cross(o, a, b)
    if (Math.abs(c) < 1e-8) return false
    const next = c > 0 ? 1 : -1
    if (sign === 0) sign = next
    else if (sign !== next) return false
  }
  return true
}
