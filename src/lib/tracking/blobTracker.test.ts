import { describe, expect, it } from 'vitest'
import { createTrackerState, trackFrame } from './blobTracker'

function frame(width: number, height: number, paint: (data: Uint8ClampedArray) => void): Uint8ClampedArray {
  const data = new Uint8ClampedArray(width * height * 4)
  for (let i = 0; i < data.length; i += 4) {
    data[i] = 20
    data[i + 1] = 80
    data[i + 2] = 40
    data[i + 3] = 255
  }
  paint(data)
  return data
}

function fillRect(
  data: Uint8ClampedArray,
  width: number,
  x: number,
  y: number,
  w: number,
  h: number,
  rgb: [number, number, number],
): void {
  for (let yy = y; yy < y + h; yy += 1) {
    for (let xx = x; xx < x + w; xx += 1) {
      const i = (yy * width + xx) * 4
      data[i] = rgb[0]
      data[i + 1] = rgb[1]
      data[i + 2] = rgb[2]
    }
  }
}

describe('trackFrame', () => {
  it('detects a fast bright shuttle-like blob between frames', () => {
    const w = 80
    const h = 48
    const state = createTrackerState()
    const first = frame(w, h, (data) => fillRect(data, w, 10, 10, 3, 3, [250, 250, 250]))
    trackFrame(state, first, w, h)
    const second = frame(w, h, (data) => fillRect(data, w, 28, 16, 3, 3, [255, 255, 255]))
    const result = trackFrame(state, second, w, h)
    expect(result.shuttle).not.toBeNull()
    expect(result.confidence).toBeGreaterThan(0.3)
    expect(result.shuttle!.x).toBeGreaterThan(20)
  })

  it('does not treat large player-sized motion as a shuttle', () => {
    const w = 80
    const h = 48
    const state = createTrackerState()
    const first = frame(w, h, (data) => fillRect(data, w, 20, 18, 12, 16, [15, 15, 15]))
    trackFrame(state, first, w, h)
    const second = frame(w, h, (data) => fillRect(data, w, 34, 20, 12, 16, [18, 18, 18]))
    const result = trackFrame(state, second, w, h)
    expect(result.shuttle).toBeNull()
    expect(result.confidence).toBe(0)
    expect(result.players.length).toBeGreaterThan(0)
  })

  it('ignores shuttle candidates outside the court mask', () => {
    const w = 80
    const h = 48
    const state = createTrackerState()
    const mask = [
      { x: 20, y: 40 },
      { x: 60, y: 40 },
      { x: 55, y: 8 },
      { x: 25, y: 8 },
    ]
    const first = frame(w, h, (data) => fillRect(data, w, 2, 2, 3, 3, [255, 255, 255]))
    trackFrame(state, first, w, h, { courtMask: mask })
    const second = frame(w, h, (data) => fillRect(data, w, 6, 4, 3, 3, [255, 255, 255]))
    const result = trackFrame(state, second, w, h, { courtMask: mask })
    expect(result.shuttle).toBeNull()
  })
})
