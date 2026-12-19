import { describe, expect, it } from 'vitest'
import { classifyShot } from './shotClassification'

describe('classifyShot', () => {
  it('classifies a rear-to-rear high arc as a clear', () => {
    const result = classifyShot({
      origin: { x: 3.0, y: 1.4 },
      landing: { x: 3.1, y: 12.1 },
      speedMps: 32,
      durationSec: 1.15,
      peakHeight: 0.92,
      hitterSide: 'near',
      format: 'singles',
    })
    expect(result.type).toBe('clear')
    expect(result.confidence).toBeGreaterThan(0.55)
  })

  it('classifies a fast downward rear-to-mid trajectory as a smash', () => {
    const result = classifyShot({
      origin: { x: 2.4, y: 1.6 },
      landing: { x: 4.2, y: 9.4 },
      speedMps: 78,
      durationSec: 0.28,
      peakHeight: 0.35,
      hitterSide: 'near',
      format: 'singles',
    })
    expect(result.type).toBe('smash')
  })

  it('classifies a rear-to-front slower shot as a drop', () => {
    const result = classifyShot({
      origin: { x: 4.8, y: 1.8 },
      landing: { x: 1.4, y: 7.4 },
      speedMps: 22,
      durationSec: 0.85,
      peakHeight: 0.55,
      hitterSide: 'near',
      format: 'doubles',
    })
    expect(result.type).toBe('drop')
  })

  it('classifies a net-to-net exchange as a net shot', () => {
    const result = classifyShot({
      origin: { x: 2.2, y: 6.1 },
      landing: { x: 3.8, y: 7.3 },
      speedMps: 14,
      durationSec: 0.55,
      peakHeight: 0.28,
      hitterSide: 'near',
      format: 'doubles',
    })
    expect(result.type).toBe('net')
  })

  it('classifies a flat mid-court punch as a drive', () => {
    const result = classifyShot({
      origin: { x: 1.6, y: 4.6 },
      landing: { x: 4.5, y: 8.8 },
      speedMps: 48,
      durationSec: 0.32,
      peakHeight: 0.22,
      hitterSide: 'near',
      format: 'doubles',
    })
    expect(result.type).toBe('drive')
  })

  it('classifies a front-to-rear defensive lift', () => {
    const result = classifyShot({
      origin: { x: 1.8, y: 6.0 },
      landing: { x: 4.4, y: 12.0 },
      speedMps: 28,
      durationSec: 1.05,
      peakHeight: 0.88,
      hitterSide: 'near',
      format: 'singles',
    })
    expect(result.type).toBe('lift')
  })
})
