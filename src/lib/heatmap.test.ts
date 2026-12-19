import { describe, expect, it } from 'vitest'
import { binHeatmap, filterLandings, maxBin } from './heatmap'
import type { Shot } from '../types'

const shots: Shot[] = [
  {
    id: 's1',
    rallyId: 'r1',
    t: 1,
    playerId: 'near-left',
    type: 'smash',
    origin: { x: 3, y: 1.5 },
    landing: { x: 1.2, y: 12.0 },
    trajectory: [],
    speedMps: 70,
    confidence: 0.9,
    source: 'demo',
    inBounds: true,
  },
  {
    id: 's2',
    rallyId: 'r1',
    t: 2,
    playerId: 'far-left',
    type: 'clear',
    origin: { x: 3, y: 12 },
    landing: { x: 4.8, y: 1.4 },
    trajectory: [],
    speedMps: 30,
    confidence: 0.8,
    source: 'demo',
    inBounds: true,
  },
  {
    id: 's3',
    rallyId: 'r2',
    t: 3,
    playerId: 'near-left',
    type: 'drop',
    origin: { x: 4, y: 1.6 },
    landing: { x: 1.3, y: 7.4 },
    trajectory: [],
    speedMps: 20,
    confidence: 0.85,
    source: 'manual',
    inBounds: true,
  },
]

describe('heatmap binning', () => {
  it('places landings into the correct court bins', () => {
    const grid = binHeatmap(
      shots.map((s) => s.landing),
      6,
      10,
      'doubles',
    )
    expect(grid).toHaveLength(10)
    expect(grid[0]).toHaveLength(6)
    const peak = maxBin(grid)
    expect(peak.value).toBeGreaterThanOrEqual(1)
    const total = grid.flat().reduce((a, b) => a + b, 0)
    expect(total).toBe(3)
  })

  it('filters landings by player, shot type, and rally', () => {
    expect(filterLandings(shots, { playerId: 'near-left' })).toHaveLength(2)
    expect(filterLandings(shots, { shotType: 'smash' })).toHaveLength(1)
    expect(filterLandings(shots, { rallyId: 'r2' })).toHaveLength(1)
    expect(
      filterLandings(shots, { playerId: 'near-left', shotType: 'drop', rallyId: 'r2' }),
    ).toHaveLength(1)
  })
})
