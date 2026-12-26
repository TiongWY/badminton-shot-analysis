import { describe, expect, it } from 'vitest'
import { estimateCourtCornersFromFrame, estimateCourtCornersFromVideo } from './autoCourt'
import { isUsableCalibration } from '../calibration'

function paintCourtFrame(width: number, height: number, withLines = false): Uint8ClampedArray {
  const data = new Uint8ClampedArray(width * height * 4)
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const i = (y * width + x) * 4
      data[i] = 18
      data[i + 1] = 20
      data[i + 2] = 28
      data[i + 3] = 255
    }
  }
  // Trapezoid green court: narrow at top, wide at bottom (includes apron outside lines).
  const nearY = height - 8
  const farY = 10
  for (let y = farY; y <= nearY; y += 1) {
    const t = (y - farY) / Math.max(1, nearY - farY)
    const left = Math.round(20 - t * 12)
    const right = Math.round(width - 20 + t * 12)
    for (let x = left; x <= right; x += 1) {
      const i = (y * width + x) * 4
      data[i] = 30
      data[i + 1] = 120
      data[i + 2] = 45
    }
  }
  if (withLines) {
    // Outer white baselines inset from the green apron edges.
    const paintWhite = (x: number, y: number) => {
      if (x < 0 || x >= width || y < 0 || y >= height) return
      const i = (y * width + x) * 4
      data[i] = 220
      data[i + 1] = 220
      data[i + 2] = 210
    }
    const nearLeft = 28
    const nearRight = width - 28
    const farLeft = 30
    const farRight = width - 30
    for (let x = nearLeft; x <= nearRight; x += 1) {
      paintWhite(x, nearY - 2)
      paintWhite(x, nearY - 1)
    }
    for (let x = farLeft; x <= farRight; x += 1) {
      paintWhite(x, farY + 2)
      paintWhite(x, farY + 3)
    }
  }
  return data
}

describe('estimateCourtCornersFromFrame', () => {
  it('returns a usable trapezoid for a synthetic broadcast court', () => {
    const w = 80
    const h = 48
    const corners = estimateCourtCornersFromFrame(paintCourtFrame(w, h), w, h)
    expect(corners).not.toBeNull()
    expect(isUsableCalibration(corners!)).toBe(true)
    expect(corners![0]!.y).toBeGreaterThan(corners![3]!.y)
    expect(corners![1]!.x - corners![0]!.x).toBeGreaterThan(corners![2]!.x - corners![3]!.x - 0.05)
  })

  it('insets corners inside the green apron when white baselines are present', () => {
    const w = 160
    const h = 96
    const corners = estimateCourtCornersFromFrame(paintCourtFrame(w, h, true), w, h)
    expect(corners).not.toBeNull()
    expect(isUsableCalibration(corners!)).toBe(true)
    // Near edge should sit on the painted baseline band, not the bottom of the frame.
    expect(corners![0]!.y).toBeLessThan(0.98)
    expect(corners![0]!.y).toBeGreaterThan(0.8)
    // Near corners should be inset from the extreme left/right of the apron.
    expect(corners![0]!.x).toBeGreaterThan(0.1)
    expect(corners![1]!.x).toBeLessThan(0.9)
  })

  it('returns null for a non-court graphic frame', () => {
    const w = 40
    const h = 24
    const data = new Uint8ClampedArray(w * h * 4)
    for (let i = 0; i < data.length; i += 4) {
      data[i] = 10
      data[i + 1] = 12
      data[i + 2] = 40
      data[i + 3] = 255
    }
    expect(estimateCourtCornersFromFrame(data, w, h)).toBeNull()
  })

  it('returns null when the video element has no dimensions yet', () => {
    const video = {
      videoWidth: 0,
      videoHeight: 0,
    } as HTMLVideoElement
    expect(estimateCourtCornersFromVideo(video)).toBeNull()
  })
})
