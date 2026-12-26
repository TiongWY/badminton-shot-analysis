import type { Calibration, Point } from '../../types'
import { isCourtGreenPixel } from './playScene'
import { isUsableCalibration } from '../calibration'

/**
 * Sample the current video frame and estimate court corners.
 * Returns null when the element is not ready or estimation fails.
 */
export function estimateCourtCornersFromVideo(
  video: HTMLVideoElement,
  maxWidth = 640,
): Calibration['imageCorners'] | null {
  if (!video.videoWidth || !video.videoHeight) return null
  const canvas = document.createElement('canvas')
  const w = Math.min(maxWidth, video.videoWidth)
  const h = Math.max(1, Math.round((w * video.videoHeight) / video.videoWidth))
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) return null
  try {
    ctx.drawImage(video, 0, 0, w, h)
    return estimateCourtCornersFromFrame(ctx.getImageData(0, 0, w, h).data, w, h)
  } catch {
    return null
  }
}

/**
 * Estimate the four outer court corners (normalized 0–1) from a broadcast-style
 * frame. Prefers white baseline ends + green-inset far corners so the quad
 * follows the outer doubles lines rather than the oversized green apron.
 */
export function estimateCourtCornersFromFrame(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
): [Point, Point, Point, Point] | null {
  if (width < 16 || height < 16) return null

  const gray = new Float32Array(width * height)
  const green = new Uint8Array(width * height)
  for (let i = 0, p = 0; i < gray.length; i += 1, p += 4) {
    const r = rgba[p]!
    const g = rgba[p + 1]!
    const b = rgba[p + 2]!
    gray[i] = r * 0.299 + g * 0.587 + b * 0.114
    green[i] = isCourtGreenPixel(r, g, b) ? 1 : 0
  }

  const g2 = dilateMask(green, width, height, 2)
  const vert = verticalContrast(gray, width, height)

  const whiteStrict = new Uint8Array(width * height)
  const whiteLoose = new Uint8Array(width * height)
  const bright = new Uint8Array(width * height)
  for (let i = 0, p = 0; i < gray.length; i += 1, p += 4) {
    const r = rgba[p]!
    const g = rgba[p + 1]!
    const b = rgba[p + 2]!
    const gy = gray[i]!
    const onCourt = g2[i]! === 1 || g > 70
    if (r > 145 && g > 145 && b > 130 && gy > 150 && onCourt) whiteStrict[i] = 1
    if (r > 130 && g > 130 && b > 115 && gy > 135 && onCourt) whiteLoose[i] = 1
    if (g2[i]! === 1 && gy > 110 && vert[i]! > 14) bright[i] = 1
  }

  const nearFromStrict = findNearBaseline(whiteStrict, width, height)
  const nearMaskLoose = new Uint8Array(width * height)
  for (let i = 0; i < nearMaskLoose.length; i += 1) {
    const looseHit = whiteLoose[i]! === 1 || (bright[i]! === 1 && gray[i]! > 125)
    nearMaskLoose[i] = looseHit ? 1 : 0
  }
  const near = nearFromStrict ?? findNearBaseline(nearMaskLoose, width, height)

  // Fallback: green trapezoid with a default apron inset when lines are missing.
  if (!near) {
    return estimateFromGreenExtents(green, width, height)
  }

  const insetX = Math.max(2, Math.round(0.007 * width))
  const insetY = Math.max(1, Math.round(0.004 * height))
  let nearY = Math.max(0, near.y - insetY)
  let nearLeft = near.left + insetX
  let nearRight = near.right - insetX
  if (nearRight <= nearLeft + 4) {
    nearLeft = near.left
    nearRight = near.right
    nearY = near.y
  }

  const whiteCourt = new Uint8Array(width * height)
  for (let i = 0; i < whiteCourt.length; i += 1) {
    whiteCourt[i] = whiteStrict[i]! === 1 || whiteLoose[i]! === 1 ? 1 : 0
  }
  const nearGreen = medianGreenSpan(green, width, height, near.y, 5)
  if (!nearGreen) {
    return estimateFromGreenExtents(green, width, height)
  }
  const greenWidth = Math.max(1, nearGreen.right - nearGreen.left)
  let leftInset = (nearLeft - nearGreen.left) / greenWidth
  let rightInset = (nearGreen.right - nearRight) / greenWidth
  if (leftInset < 0.03) leftInset = 0.08
  if (rightInset < 0.03) rightInset = 0.08
  leftInset = clamp(leftInset, 0.03, 0.22)
  rightInset = clamp(rightInset, 0.03, 0.22)

  const farY = findFarBaselineY(green, bright, whiteCourt, width, height)
  const farGreen = farY != null ? robustFarGreenSpan(green, width, height, farY) : null
  if (farY == null || !farGreen) {
    // Keep the good near baseline; derive far corners from green with the same inset.
    const greenFar = estimateFromGreenExtents(green, width, height)
    if (!greenFar) return null
    const corners: [Point, Point, Point, Point] = [
      { x: nearLeft / width, y: nearY / height },
      { x: nearRight / width, y: nearY / height },
      greenFar[2]!,
      greenFar[3]!,
    ]
    return isUsableCalibration(corners) ? corners : greenFar
  }
  const farWidth = Math.max(1, farGreen.right - farGreen.left)
  let farLeft = farGreen.left + leftInset * farWidth
  let farRight = farGreen.right - rightInset * farWidth
  const nearSpan = nearRight - nearLeft
  if (farRight - farLeft > nearSpan * 1.02) {
    const target = nearSpan * 0.7
    const mid = 0.5 * (farLeft + farRight)
    farLeft = mid - target / 2
    farRight = mid + target / 2
  }

  const corners: [Point, Point, Point, Point] = [
    { x: nearLeft / width, y: nearY / height },
    { x: nearRight / width, y: nearY / height },
    { x: clamp(farRight / width, 0, 1), y: farY / height },
    { x: clamp(farLeft / width, 0, 1), y: farY / height },
  ]

  if (!isUsableCalibration(corners)) {
    return estimateFromGreenExtents(green, width, height)
  }
  return corners
}

function findNearBaseline(
  mask: Uint8Array,
  width: number,
  height: number,
): { y: number; left: number; right: number; count: number } | null {
  const cands: { y: number; left: number; right: number; count: number }[] = []
  const y0 = Math.floor(0.84 * height)
  const y1 = Math.floor(0.98 * height)
  const minCount = Math.max(10, Math.floor(0.03 * width))
  for (let y = y0; y < y1; y += 1) {
    let count = 0
    let left = -1
    let right = -1
    const row = y * width
    for (let x = 0; x < width; x += 1) {
      if (mask[row + x]! !== 1) continue
      count += 1
      if (left < 0) left = x
      right = x
    }
    if (count < minCount || left < 0 || right <= left) continue
    const span = (right - left + 1) / width
    if (span < 0.4) continue
    const dens = count / Math.max(1, right - left + 1)
    if (dens < 0.1) continue
    cands.push({ y, left, right, count })
  }
  if (cands.length === 0) return null
  const best = Math.max(...cands.map((c) => c.count))
  const strong = cands.filter((c) => c.count >= best * 0.55)
  return strong.reduce((a, b) => (a.y >= b.y ? a : b))
}

function findFarBaselineY(
  green: Uint8Array,
  bright: Uint8Array,
  white: Uint8Array,
  width: number,
  height: number,
): number | null {
  let topGreen = Math.floor(0.4 * height)
  for (let y = 0; y < height; y += 1) {
    const span = rowGreenSpan(green, width, y)
    if (span && span.right - span.left >= width * 0.08) {
      topGreen = y
      break
    }
  }
  // Far baseline sits in the upper-middle band. Keep the window ordered even when
  // green starts near the top of the frame (otherwise y1 < y0 and detection fails).
  let y0 = Math.max(Math.floor(0.42 * height), topGreen)
  let y1 = Math.min(Math.floor(0.56 * height), Math.max(y0 + Math.floor(0.08 * height), topGreen + Math.floor(0.2 * height)))
  if (y1 <= y0) y1 = Math.min(height - 1, y0 + Math.max(8, Math.floor(0.1 * height)))
  const cands: { y: number; score: number }[] = []
  const minScore = Math.max(8, Math.floor(0.015 * width))
  const minXs = Math.max(6, Math.floor(0.015 * width))
  for (let y = y0; y < y1; y += 1) {
    const span = rowGreenSpan(green, width, y)
    if (!span || span.right - span.left < 0.25 * width) continue
    let score = 0
    let xs = 0
    const row = y * width
    for (let x = span.left; x <= span.right; x += 1) {
      if (bright[row + x]!) score += 2
      if (white[row + x]!) score += 3
    }
    if (score < minScore) continue
    for (let x = Math.max(0, span.left - 5); x <= Math.min(width - 1, span.right + 5); x += 1) {
      if (bright[row + x]! || white[row + x]!) xs += 1
    }
    if (xs < minXs) continue
    cands.push({ y, score })
  }
  if (cands.length === 0) return null
  const best = Math.max(...cands.map((c) => c.score))
  const strong = cands.filter((c) => c.score >= best * 0.6)
  return strong.reduce((a, b) => (a.y <= b.y ? a : b)).y
}

function robustFarGreenSpan(
  green: Uint8Array,
  width: number,
  height: number,
  farY: number,
): { left: number; right: number } | null {
  const lefts: number[] = []
  const rights: number[] = []
  const band = Math.max(3, Math.floor(0.012 * height))
  for (let y = Math.max(0, farY - band); y <= Math.min(height - 1, farY + band); y += 1) {
    const span = rowGreenSpan(green, width, y)
    if (span && span.right - span.left > 0.25 * width) {
      lefts.push(span.left)
      rights.push(span.right)
    }
  }
  if (lefts.length === 0) return null
  if (lefts.length === 1) return { left: lefts[0]!, right: rights[0]! }
  let left = Math.round(percentile(lefts, 0.7))
  let right = Math.round(percentile(rights, 0.3))
  if (right - left < 0.25 * width) {
    left = Math.round(median(lefts))
    right = Math.round(median(rights))
  }
  return { left, right }
}

function estimateFromGreenExtents(
  green: Uint8Array,
  width: number,
  height: number,
): [Point, Point, Point, Point] | null {
  const rows: { y: number; left: number; right: number }[] = []
  for (let y = 0; y < height; y += 1) {
    const span = rowGreenSpan(green, width, y)
    if (!span) continue
    const count = span.right - span.left + 1
    if (count >= Math.max(4, width * 0.08)) rows.push({ y, left: span.left, right: span.right })
  }
  if (rows.length < Math.max(8, height * 0.12)) return null

  const near = averageBand(rows, Math.max(0, rows.length - 3), rows.length - 1)
  const far = averageBand(rows, 0, Math.min(rows.length - 1, 2))
  const mid = averageBand(
    rows,
    Math.max(0, ((rows.length / 2) | 0) - 1),
    Math.min(rows.length - 1, ((rows.length / 2) | 0) + 1),
  )
  const farLeft = Math.min(far.left, mid.left)
  const farRight = Math.max(far.right, mid.right)
  const inset = 0.085
  const nearW = Math.max(1, near.right - near.left)
  const farW = Math.max(1, farRight - farLeft)
  const corners: [Point, Point, Point, Point] = [
    { x: (near.left + inset * nearW) / width, y: near.y / height },
    { x: (near.right - inset * nearW) / width, y: near.y / height },
    { x: (farRight - inset * farW) / width, y: far.y / height },
    { x: (farLeft + inset * farW) / width, y: far.y / height },
  ]
  return isUsableCalibration(corners) ? corners : null
}

function averageBand(
  rows: { y: number; left: number; right: number }[],
  from: number,
  to: number,
): { left: number; right: number; y: number } {
  let left = 0
  let right = 0
  let y = 0
  let n = 0
  for (let i = from; i <= to; i += 1) {
    left += rows[i]!.left
    right += rows[i]!.right
    y += rows[i]!.y
    n += 1
  }
  return { left: left / n, right: right / n, y: y / n }
}

function rowGreenSpan(
  green: Uint8Array,
  width: number,
  y: number,
): { left: number; right: number } | null {
  const row = y * width
  let left = -1
  let right = -1
  for (let x = 0; x < width; x += 1) {
    if (green[row + x]! !== 1) continue
    if (left < 0) left = x
    right = x
  }
  if (left < 0 || right < left) return null
  return { left, right }
}

function medianGreenSpan(
  green: Uint8Array,
  width: number,
  height: number,
  y: number,
  band: number,
): { left: number; right: number } | null {
  const lefts: number[] = []
  const rights: number[] = []
  for (let yy = Math.max(0, y - band); yy <= Math.min(height - 1, y + band); yy += 1) {
    const span = rowGreenSpan(green, width, yy)
    if (span) {
      lefts.push(span.left)
      rights.push(span.right)
    }
  }
  if (lefts.length === 0) return null
  return { left: Math.round(median(lefts)), right: Math.round(median(rights)) }
}

function dilateMask(mask: Uint8Array, width: number, height: number, rounds: number): Uint8Array {
  let cur = mask
  for (let r = 0; r < rounds; r += 1) {
    const next = cur.slice()
    for (let y = 1; y < height - 1; y += 1) {
      for (let x = 1; x < width - 1; x += 1) {
        const i = y * width + x
        if (
          cur[i - width]! ||
          cur[i + width]! ||
          cur[i - 1]! ||
          cur[i + 1]! ||
          cur[i]!
        ) {
          next[i] = 1
        }
      }
    }
    cur = next
  }
  return cur
}

function verticalContrast(gray: Float32Array, width: number, height: number): Float32Array {
  const out = new Float32Array(width * height)
  for (let y = 2; y < height - 2; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const i = y * width + x
      out[i] = gray[i]! - 0.5 * (gray[i - 2 * width]! + gray[i + 2 * width]!)
    }
  }
  return out
}

function percentile(values: number[], p: number): number {
  const sorted = values.slice().sort((a, b) => a - b)
  const idx = clamp(p, 0, 1) * (sorted.length - 1)
  const lo = Math.floor(idx)
  const hi = Math.ceil(idx)
  if (lo === hi) return sorted[lo]!
  return sorted[lo]! * (hi - idx) + sorted[hi]! * (idx - lo)
}

function median(values: number[]): number {
  return percentile(values, 0.5)
}

function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v))
}
