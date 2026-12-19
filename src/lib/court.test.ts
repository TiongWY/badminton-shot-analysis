import { describe, expect, it } from 'vitest'
import {
  COURT,
  courtWidth,
  defaultBasePosition,
  isInBounds,
  landingZone,
  playableSidelines,
} from './court'

describe('BWF court bounds', () => {
  it('uses official doubles and singles widths', () => {
    expect(COURT.length).toBe(13.4)
    expect(COURT.doublesWidth).toBe(6.1)
    expect(COURT.singlesWidth).toBe(5.18)
    expect(courtWidth('doubles')).toBe(6.1)
    expect(courtWidth('singles')).toBe(5.18)
  })

  it('treats the singles tramlines as out of bounds in singles only', () => {
    const tramline = { x: 0.2, y: 6.7 }
    expect(isInBounds(tramline, 'doubles')).toBe(true)
    expect(isInBounds(tramline, 'singles')).toBe(false)
  })

  it('marks points beyond the baseline as out', () => {
    expect(isInBounds({ x: 3.05, y: -0.05 }, 'doubles')).toBe(false)
    expect(isInBounds({ x: 3.05, y: 13.45 }, 'singles')).toBe(false)
    expect(isInBounds({ x: 3.05, y: 6.7 }, 'singles')).toBe(true)
  })

  it('returns singles sidelines inset from the doubles alleys', () => {
    const singles = playableSidelines('singles')
    const doubles = playableSidelines('doubles')
    expect(doubles.left).toBe(0)
    expect(doubles.right).toBe(6.1)
    expect(singles.left).toBeCloseTo(0.46, 5)
    expect(singles.right).toBeCloseTo(5.64, 5)
  })
})

describe('court zones and base positions', () => {
  it('classifies front, mid, and rear landing zones on each half', () => {
    expect(landingZone({ x: 3.05, y: 6.2 }, 'near')).toBe('front')
    expect(landingZone({ x: 3.05, y: 4.4 }, 'near')).toBe('mid')
    expect(landingZone({ x: 3.05, y: 1.2 }, 'near')).toBe('rear')
    expect(landingZone({ x: 3.05, y: 7.2 }, 'far')).toBe('front')
    expect(landingZone({ x: 3.05, y: 12.2 }, 'far')).toBe('rear')
  })

  it('places singles bases at the centre of each half', () => {
    const near = defaultBasePosition('near-left', 'singles')
    const far = defaultBasePosition('far-left', 'singles')
    expect(near.x).toBeCloseTo(3.05, 5)
    expect(near.y).toBeCloseTo(3.35, 5)
    expect(far.x).toBeCloseTo(3.05, 5)
    expect(far.y).toBeCloseTo(10.05, 5)
  })

  it('places doubles bases with front/back and side-by-side awareness', () => {
    const nearFront = defaultBasePosition('near-left', 'doubles', 'front-back')
    const nearBack = defaultBasePosition('near-right', 'doubles', 'front-back')
    expect(nearFront.y).toBeGreaterThan(nearBack.y)
    expect(nearFront.y).toBeGreaterThan(4.5)

    const sideLeft = defaultBasePosition('near-left', 'doubles', 'side-by-side')
    const sideRight = defaultBasePosition('near-right', 'doubles', 'side-by-side')
    expect(sideLeft.x).toBeLessThan(sideRight.x)
    expect(Math.abs(sideLeft.y - sideRight.y)).toBeLessThan(0.4)
  })
})
