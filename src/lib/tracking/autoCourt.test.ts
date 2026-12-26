import { describe, expect, it } from 'vitest'
import { estimateCourtCornersFromFrame, estimateCourtCornersFromVideo } from './autoCourt'
import { isUsableCalibration } from '../calibration'

function paintCourtFrame(width: number, height: number): Uint8ClampedArray {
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
  // Trapezoid green court: narrow at top, wide at bottom.
  for (let y = 8; y < height - 6; y += 1) {
    const t = (y - 8) / (height - 14)
    const left = Math.round(22 - t * 14)
    const right = Math.round(width - 22 + t * 14)
    for (let x = left; x <= right; x += 1) {
      const i = (y * width + x) * 4
      data[i] = 30
      data[i + 1] = 120
      data[i + 2] = 45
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
