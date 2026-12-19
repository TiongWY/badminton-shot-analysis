export interface Point {
  x: number
  y: number
}

/** Row-major 3×3 homography matrix. */
export type Mat3 = [
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
]

export function computeHomography(
  src: readonly [Point, Point, Point, Point],
  dst: readonly [Point, Point, Point, Point],
): Mat3 {
  if (isDegenerateQuad(src) || isDegenerateQuad(dst)) {
    throw new Error('Degenerate quadrilateral: corners are collinear or coincident')
  }

  const a: number[][] = []
  const b: number[] = []

  for (let i = 0; i < 4; i += 1) {
    const s = src[i]!
    const d = dst[i]!
    a.push([s.x, s.y, 1, 0, 0, 0, -d.x * s.x, -d.x * s.y])
    b.push(d.x)
    a.push([0, 0, 0, s.x, s.y, 1, -d.y * s.x, -d.y * s.y])
    b.push(d.y)
  }

  const h = solveLinearSystem(a, b)
  return [h[0]!, h[1]!, h[2]!, h[3]!, h[4]!, h[5]!, h[6]!, h[7]!, 1]
}

export function applyHomography(h: Mat3, p: Point): Point {
  const w = h[6] * p.x + h[7] * p.y + h[8]
  if (Math.abs(w) < 1e-12) {
    throw new Error('Homography mapped point to infinity')
  }
  return {
    x: (h[0] * p.x + h[1] * p.y + h[2]) / w,
    y: (h[3] * p.x + h[4] * p.y + h[5]) / w,
  }
}

export function invertHomography(h: Mat3): Mat3 {
  const [
    a, b, c,
    d, e, f,
    g, i, j,
  ] = h

  const A = e * j - f * i
  const B = c * i - b * j
  const C = b * f - c * e
  const D = f * g - d * j
  const E = a * j - c * g
  const F = c * d - a * f
  const G = d * i - e * g
  const H = b * g - a * i
  const I = a * e - b * d
  const det = a * A + b * D + c * G

  if (Math.abs(det) < 1e-12) {
    throw new Error('Homography matrix is not invertible')
  }

  const invDet = 1 / det
  return [
    A * invDet, B * invDet, C * invDet,
    D * invDet, E * invDet, F * invDet,
    G * invDet, H * invDet, I * invDet,
  ]
}

export function defaultImageCorners(
  width: number,
  height: number,
): [Point, Point, Point, Point] {
  const insetX = width * 0.12
  const top = height * 0.16
  const bottom = height * 0.9
  return [
    { x: insetX, y: bottom },
    { x: width - insetX, y: bottom },
    { x: width - insetX * 0.45, y: top },
    { x: insetX * 0.45, y: top },
  ]
}

function isDegenerateQuad(pts: readonly Point[]): boolean {
  const area = Math.abs(
    pts[0]!.x * (pts[1]!.y - pts[3]!.y) +
      pts[1]!.x * (pts[2]!.y - pts[0]!.y) +
      pts[2]!.x * (pts[3]!.y - pts[1]!.y) +
      pts[3]!.x * (pts[0]!.y - pts[2]!.y),
  )
  if (area < 1e-8) return true

  for (let i = 0; i < 4; i += 1) {
    for (let j = i + 1; j < 4; j += 1) {
      const dx = pts[i]!.x - pts[j]!.x
      const dy = pts[i]!.y - pts[j]!.y
      if (dx * dx + dy * dy < 1e-12) return true
    }
  }
  return false
}

function solveLinearSystem(matrix: number[][], rhs: number[]): number[] {
  const n = rhs.length
  const m = matrix.map((row, i) => [...row, rhs[i]!])

  for (let col = 0; col < n; col += 1) {
    let pivot = col
    for (let row = col + 1; row < n; row += 1) {
      if (Math.abs(m[row]![col]!) > Math.abs(m[pivot]![col]!)) pivot = row
    }
    if (Math.abs(m[pivot]![col]!) < 1e-12) {
      throw new Error('Degenerate quadrilateral: homography system is singular')
    }
    if (pivot !== col) {
      const tmp = m[col]!
      m[col] = m[pivot]!
      m[pivot] = tmp
    }
    const pivotVal = m[col]![col]!
    for (let j = col; j <= n; j += 1) m[col]![j]! /= pivotVal
    for (let row = 0; row < n; row += 1) {
      if (row === col) continue
      const factor = m[row]![col]!
      for (let j = col; j <= n; j += 1) {
        m[row]![j]! -= factor * m[col]![j]!
      }
    }
  }

  return m.map((row) => row[n]!)
}
