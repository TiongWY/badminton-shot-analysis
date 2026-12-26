import { describe, expect, it } from 'vitest'
import { defaultNormalizedCorners, isUsableCalibration } from './calibration'

describe('isUsableCalibration', () => {
  it('accepts the default broadcast-style corners', () => {
    expect(isUsableCalibration(defaultNormalizedCorners())).toBe(true)
  })

  it('rejects collapsed or non-convex quads', () => {
    expect(
      isUsableCalibration([
        { x: 0.5, y: 0.5 },
        { x: 0.5, y: 0.5 },
        { x: 0.5, y: 0.5 },
        { x: 0.5, y: 0.5 },
      ]),
    ).toBe(false)
    expect(
      isUsableCalibration([
        { x: 0.1, y: 0.1 },
        { x: 0.9, y: 0.1 },
        { x: 0.2, y: 0.2 },
        { x: 0.8, y: 0.9 },
      ]),
    ).toBe(false)
  })
})
