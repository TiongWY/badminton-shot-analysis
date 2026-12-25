import { describe, expect, it } from 'vitest'
import { generateDemoMatch } from './demo/generateDemoMatch'
import { filterShotsWithinDuration, selectShotsForTrajectoryView } from './trajectoryView'
import type { MatchSession, Shot } from '../types'

function shot(partial: Partial<Shot> & Pick<Shot, 'id' | 't' | 'rallyId'>): Shot {
  return {
    playerId: 'near-left',
    type: 'clear',
    origin: { x: 1, y: 2 },
    landing: { x: 3, y: 8 },
    trajectory: [],
    speedMps: 20,
    confidence: 0.8,
    source: 'auto',
    inBounds: true,
    ...partial,
  }
}

describe('filterShotsWithinDuration', () => {
  it('drops timestamps outside the clip', () => {
    const shots = [shot({ id: 'a', t: 10, rallyId: 'r1' }), shot({ id: 'b', t: 50.1, rallyId: 'r1' })]
    expect(filterShotsWithinDuration(shots, 48.2).map((s) => s.id)).toEqual(['a'])
  })

  it('keeps boundary timestamps within epsilon', () => {
    const shots = [shot({ id: 'a', t: 41.4, rallyId: 'r1' })]
    expect(filterShotsWithinDuration(shots, 41.38).map((s) => s.id)).toEqual(['a'])
  })
})

describe('selectShotsForTrajectoryView', () => {
  it('defaults to the active rally only', () => {
    const session = generateDemoMatch('doubles', 7)
    const rally = session.rallies[1]!
    const mid = (rally.startT + rally.endT) / 2
    const selected = selectShotsForTrajectoryView(session, mid, 'rally')
    expect(selected.length).toBeGreaterThan(0)
    expect(selected.every((s) => s.rallyId === rally.id)).toBe(true)
  })

  it('returns only the current shot in shot mode', () => {
    const session = generateDemoMatch('singles', 11)
    const target = session.shots[3]!
    const selected = selectShotsForTrajectoryView(session, target.t + 0.01, 'shot', {
      highlightShotId: target.id,
    })
    expect(selected).toHaveLength(1)
    expect(selected[0]!.id).toBe(target.id)
  })

  it('returns all shots up to the scrubbed time in all mode', () => {
    const session = generateDemoMatch('singles', 11)
    const t = session.shots[4]!.t
    const selected = selectShotsForTrajectoryView(session, t, 'all')
    expect(selected.every((s) => s.t <= t + 0.05)).toBe(true)
    expect(selected.length).toBeGreaterThan(1)
  })

  it('ignores out-of-duration shots when duration is provided', () => {
    const session: MatchSession = {
      ...generateDemoMatch('singles', 3),
      shots: [
        shot({ id: 'ok', t: 1.2, rallyId: 'live-rally' }),
        shot({ id: 'late', t: 99, rallyId: 'live-rally' }),
      ],
      rallies: [
        {
          id: 'live-rally',
          index: 1,
          shotIds: ['ok', 'late'],
          winner: null,
          pointLossCause: 'unknown',
          startT: 0,
          endT: 5,
        },
      ],
    }
    const selected = selectShotsForTrajectoryView(session, 4, 'all', { durationSec: 5 })
    expect(selected.map((s) => s.id)).toEqual(['ok'])
  })
})
