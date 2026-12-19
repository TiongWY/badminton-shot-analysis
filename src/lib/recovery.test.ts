import { describe, expect, it } from 'vitest'
import { pathDistance, recoveryToBase } from './recovery'

describe('recoveryToBase', () => {
  it('measures recovery time and speed after a shot', () => {
    const samples = [
      { t: 1.0, x: 1.2, y: 1.4 },
      { t: 1.2, x: 1.8, y: 2.1 },
      { t: 1.4, x: 2.2, y: 2.5 },
      { t: 1.6, x: 2.5, y: 2.8 },
      { t: 1.8, x: 3.05, y: 3.35 },
    ]
    const result = recoveryToBase(samples, 1.0, { x: 3.05, y: 3.35 }, 0.35)
    expect(result.recovered).toBe(true)
    expect(result.timeSec).toBeCloseTo(0.8, 5)
    expect(result.distanceM).toBeGreaterThan(2)
    expect(result.speedMps).toBeGreaterThan(2)
    expect(result.speedMps).toBeCloseTo(result.distanceM / 0.8, 5)
  })

  it('reports unrecovered when the player never returns to base', () => {
    const samples = [
      { t: 2.0, x: 0.8, y: 1.1 },
      { t: 2.4, x: 0.6, y: 0.9 },
      { t: 2.8, x: 0.5, y: 0.8 },
    ]
    const result = recoveryToBase(samples, 2.0, { x: 3.05, y: 3.35 }, 0.6)
    expect(result.recovered).toBe(false)
    expect(result.timeSec).toBeNull()
    expect(result.speedMps).toBeNull()
  })

  it('uses the latest sample when several points share the shot timestamp', () => {
    const samples = [
      { t: 1.0, x: 3.05, y: 3.35 },
      { t: 1.0, x: 1.1, y: 1.2 },
      { t: 1.4, x: 2.0, y: 2.2 },
      { t: 1.9, x: 3.05, y: 3.35 },
    ]
    const result = recoveryToBase(samples, 1.0, { x: 3.05, y: 3.35 }, 0.35)
    expect(result.recovered).toBe(true)
    expect(result.timeSec).toBeCloseTo(0.9, 5)
  })

  it('treats a player already at base as an immediate recovery', () => {
    const samples = [
      { t: 0.5, x: 3.05, y: 3.35 },
      { t: 0.7, x: 3.1, y: 3.3 },
    ]
    const result = recoveryToBase(samples, 0.5, { x: 3.05, y: 3.35 }, 0.4)
    expect(result.recovered).toBe(true)
    expect(result.timeSec).toBe(0)
    expect(result.speedMps).toBe(0)
  })
})

describe('pathDistance', () => {
  it('sums consecutive court-metre segments', () => {
    const d = pathDistance([
      { x: 0, y: 0 },
      { x: 3, y: 4 },
      { x: 3, y: 8 },
    ])
    expect(d).toBeCloseTo(9, 6)
  })
})
