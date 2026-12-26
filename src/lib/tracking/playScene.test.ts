import { describe, expect, it } from 'vitest'
import { assessPlayScene, isCourtGreenPixel } from './playScene'

function rgbaFrame(
  width: number,
  height: number,
  paint: (set: (x: number, y: number, rgb: [number, number, number]) => void) => void,
): Uint8ClampedArray {
  const data = new Uint8ClampedArray(width * height * 4)
  const set = (x: number, y: number, rgb: [number, number, number]) => {
    const i = (y * width + x) * 4
    data[i] = rgb[0]
    data[i + 1] = rgb[1]
    data[i + 2] = rgb[2]
    data[i + 3] = 255
  }
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) set(x, y, [20, 20, 20])
  }
  paint(set)
  return data
}

function toGray(rgba: Uint8ClampedArray, width: number, height: number): Uint8ClampedArray {
  const gray = new Uint8ClampedArray(width * height)
  for (let i = 0, p = 0; i < gray.length; i += 1, p += 4) {
    gray[i] = (rgba[p]! * 0.299 + rgba[p + 1]! * 0.587 + rgba[p + 2]! * 0.114) | 0
  }
  return gray
}

describe('isCourtGreenPixel', () => {
  it('accepts court-like greens and rejects graphics colors', () => {
    expect(isCourtGreenPixel(30, 120, 40)).toBe(true)
    expect(isCourtGreenPixel(200, 40, 40)).toBe(false)
    expect(isCourtGreenPixel(20, 20, 200)).toBe(false)
    expect(isCourtGreenPixel(240, 240, 240)).toBe(false)
  })
})

describe('assessPlayScene', () => {
  it('rejects dark title-card style frames with little green', () => {
    const w = 40
    const h = 24
    const frame = rgbaFrame(w, h, (set) => {
      for (let y = 0; y < h; y += 1) {
        for (let x = 0; x < w; x += 1) set(x, y, [12, 14, 40])
      }
      for (let x = 4; x < 20; x += 1) set(x, 8, [240, 240, 240])
    })
    const result = assessPlayScene(frame, w, h, null)
    expect(result.isPlay).toBe(false)
    expect(result.reason).toBe('low-green')
  })

  it('accepts frames dominated by court green', () => {
    const w = 40
    const h = 24
    const frame = rgbaFrame(w, h, (set) => {
      for (let y = 0; y < h; y += 1) {
        for (let x = 0; x < w; x += 1) set(x, y, [28, 110, 42])
      }
    })
    const result = assessPlayScene(frame, w, h, null)
    expect(result.isPlay).toBe(true)
    expect(result.greenRatio).toBeGreaterThan(0.5)
  })

  it('rejects mostly-static graphic frames with sparse green', () => {
    const w = 40
    const h = 24
    const first = rgbaFrame(w, h, (set) => {
      for (let y = 0; y < h; y += 1) {
        for (let x = 0; x < w; x += 1) set(x, y, [8, 10, 30])
      }
      for (let y = 10; y < 14; y += 1) {
        for (let x = 10; x < 16; x += 1) set(x, y, [30, 100, 40])
      }
    })
    const second = rgbaFrame(w, h, (set) => {
      for (let y = 0; y < h; y += 1) {
        for (let x = 0; x < w; x += 1) set(x, y, [8, 10, 30])
      }
      for (let y = 10; y < 14; y += 1) {
        for (let x = 10; x < 16; x += 1) set(x, y, [30, 100, 40])
      }
    })
    const result = assessPlayScene(second, w, h, toGray(first, w, h))
    expect(result.isPlay).toBe(false)
  })
})
