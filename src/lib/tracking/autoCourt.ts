import type { Calibration, Point } from '../../types'
import { isCourtGreenPixel } from './playScene'
import { isUsableCalibration } from '../calibration'

/**
 * Sample the current video frame and estimate court corners.
 * Returns null when the element is not ready or estimation fails.
 */
export function estimateCourtCornersFromVideo(
  video: HTMLVideoElement,
  maxWidth = 320,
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
 * Estimate the four court corners (normalized 0–1) from a broadcast-style frame
 * by tracing the green playing surface. Returns null when the green region is
 * too small or the resulting quad is unusable.
 */
export function estimateCourtCornersFromFrame(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
): [Point, Point, Point, Point] | null {
  if (width < 16 || height < 16) return null

  const rowLeft: number[] = []
  const rowRight: number[] = []
  const rowY: number[] = []

  for (let y = 0; y < height; y += 1) {
    let left = -1
    let right = -1
    let green = 0
    for (let x = 0; x < width; x += 1) {
      const i = (y * width + x) * 4
      if (!isCourtGreenPixel(rgba[i]!, rgba[i + 1]!, rgba[i + 2]!)) continue
      green += 1
      if (left < 0) left = x
      right = x
    }
    if (green >= Math.max(4, width * 0.08) && left >= 0 && right > left) {
      rowLeft.push(left)
      rowRight.push(right)
      rowY.push(y)
    }
  }

  if (rowY.length < Math.max(8, height * 0.12)) return null

  const nearIdx = rowY.length - 1
  const farIdx = 0
  const midIdx = (rowY.length / 2) | 0

  // Prefer rows near the visual near/far baselines rather than a single noisy scanline.
  const nearBand = averageBand(rowLeft, rowRight, rowY, Math.max(0, nearIdx - 2), nearIdx)
  const farBand = averageBand(rowLeft, rowRight, rowY, farIdx, Math.min(rowY.length - 1, farIdx + 2))
  const midBand = averageBand(rowLeft, rowRight, rowY, Math.max(0, midIdx - 1), Math.min(rowY.length - 1, midIdx + 1))

  // If the far row is narrower than mid (typical broadcast), keep it; otherwise fall back.
  const farLeft = Math.min(farBand.left, midBand.left)
  const farRight = Math.max(farBand.right, midBand.right)

  const corners: [Point, Point, Point, Point] = [
    { x: nearBand.left / width, y: nearBand.y / height },
    { x: nearBand.right / width, y: nearBand.y / height },
    { x: farRight / width, y: farBand.y / height },
    { x: farLeft / width, y: farBand.y / height },
  ]

  // Expand slightly so handles sit on the outer doubles lines rather than inside.
  const expanded = expandQuad(corners, 0.012)
  return isUsableCalibration(expanded) ? expanded : null
}

function averageBand(
  lefts: number[],
  rights: number[],
  ys: number[],
  from: number,
  to: number,
): { left: number; right: number; y: number } {
  let left = 0
  let right = 0
  let y = 0
  let n = 0
  for (let i = from; i <= to; i += 1) {
    left += lefts[i]!
    right += rights[i]!
    y += ys[i]!
    n += 1
  }
  return { left: left / n, right: right / n, y: y / n }
}

function expandQuad(corners: [Point, Point, Point, Point], pad: number): [Point, Point, Point, Point] {
  const cx = corners.reduce((s, p) => s + p.x, 0) / 4
  const cy = corners.reduce((s, p) => s + p.y, 0) / 4
  return corners.map((p) => ({
    x: clamp01(p.x + Math.sign(p.x - cx || 1) * pad),
    y: clamp01(p.y + Math.sign(p.y - cy || 1) * pad),
  })) as [Point, Point, Point, Point]
}

function clamp01(v: number): number {
  return Math.min(1, Math.max(0, v))
}
