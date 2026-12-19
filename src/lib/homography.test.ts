import { describe, expect, it } from 'vitest'
import {
  applyHomography,
  computeHomography,
  invertHomography,
  type Point,
} from './homography'

const UNIT: [Point, Point, Point, Point] = [
  { x: 0, y: 0 },
  { x: 1, y: 0 },
  { x: 1, y: 1 },
  { x: 0, y: 1 },
]

function nearlyEqual(a: number, b: number, eps = 1e-6): boolean {
  return Math.abs(a - b) <= eps
}

describe('computeHomography', () => {
  it('maps identical unit-square corners to an identity-like transform', () => {
    const h = computeHomography(UNIT, UNIT)
    const mid = applyHomography(h, { x: 0.25, y: 0.75 })
    expect(nearlyEqual(mid.x, 0.25)).toBe(true)
    expect(nearlyEqual(mid.y, 0.75)).toBe(true)
  })

  it('maps a perspective trapezoid onto a BWF doubles rectangle', () => {
    const image: [Point, Point, Point, Point] = [
      { x: 180, y: 420 },
      { x: 780, y: 420 },
      { x: 860, y: 80 },
      { x: 100, y: 80 },
    ]
    const court: [Point, Point, Point, Point] = [
      { x: 0, y: 13.4 },
      { x: 6.1, y: 13.4 },
      { x: 6.1, y: 0 },
      { x: 0, y: 0 },
    ]
    const h = computeHomography(image, court)

    for (let i = 0; i < 4; i += 1) {
      const mapped = applyHomography(h, image[i]!)
      expect(nearlyEqual(mapped.x, court[i]!.x, 1e-5)).toBe(true)
      expect(nearlyEqual(mapped.y, court[i]!.y, 1e-5)).toBe(true)
    }

    const netCenterImage = { x: 480, y: 250 }
    const netCenterCourt = applyHomography(h, netCenterImage)
    expect(netCenterCourt.x).toBeGreaterThan(2.4)
    expect(netCenterCourt.x).toBeLessThan(3.7)
    expect(netCenterCourt.y).toBeGreaterThan(5.5)
    expect(netCenterCourt.y).toBeLessThan(8.0)
  })

  it('round-trips points through the inverse homography', () => {
    const image: [Point, Point, Point, Point] = [
      { x: 40, y: 300 },
      { x: 600, y: 310 },
      { x: 540, y: 40 },
      { x: 90, y: 50 },
    ]
    const court: [Point, Point, Point, Point] = [
      { x: 0, y: 13.4 },
      { x: 6.1, y: 13.4 },
      { x: 6.1, y: 0 },
      { x: 0, y: 0 },
    ]
    const h = computeHomography(image, court)
    const inv = invertHomography(h)
    const original = { x: 320, y: 180 }
    const courtPt = applyHomography(h, original)
    const back = applyHomography(inv, courtPt)
    expect(nearlyEqual(back.x, original.x, 1e-4)).toBe(true)
    expect(nearlyEqual(back.y, original.y, 1e-4)).toBe(true)
  })

  it('rejects degenerate corner sets that collapse to a line', () => {
    const line: [Point, Point, Point, Point] = [
      { x: 0, y: 0 },
      { x: 1, y: 0 },
      { x: 2, y: 0 },
      { x: 3, y: 0 },
    ]
    expect(() => computeHomography(line, UNIT)).toThrow(/degenerate/i)
  })
})
