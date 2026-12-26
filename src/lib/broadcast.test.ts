import { describe, expect, it } from 'vitest'
import { generateDemoMatch } from './demo/generateDemoMatch'
import {
  buildBroadcastFrame,
  formatDistanceM,
  formatRallyClock,
  formatSpeedKmh,
  speedMpsToKmh,
} from './broadcast'
import type { MatchSession } from '../types'

function emptyLiveSession(): MatchSession {
  return {
    id: 'live',
    name: '即時',
    createdAt: 0,
    format: 'doubles',
    mode: 'camera',
    calibration: {
      imageCorners: [
        { x: 0.1, y: 0.9 },
        { x: 0.9, y: 0.9 },
        { x: 0.9, y: 0.1 },
        { x: 0.1, y: 0.1 },
      ],
    },
    shots: [],
    rallies: [
      {
        id: 'live-rally',
        index: 1,
        shotIds: [],
        winner: null,
        pointLossCause: 'unknown',
        startT: 0,
        endT: 0,
      },
    ],
    tracks: {},
    recoveries: [],
    score: { near: 0, far: 0 },
  }
}

describe('speedMpsToKmh', () => {
  it('converts metres per second to km/h', () => {
    expect(speedMpsToKmh(10)).toBeCloseTo(36)
    expect(speedMpsToKmh(50)).toBeCloseTo(180)
  })

  it('returns null for missing or non-positive speeds', () => {
    expect(speedMpsToKmh(null)).toBeNull()
    expect(speedMpsToKmh(undefined)).toBeNull()
    expect(speedMpsToKmh(0)).toBeNull()
    expect(speedMpsToKmh(-3)).toBeNull()
    expect(speedMpsToKmh(Number.NaN)).toBeNull()
  })
})

describe('formatters', () => {
  it('formats rally clock and placeholders', () => {
    expect(formatRallyClock(13.52)).toBe('0:13.52')
    expect(formatRallyClock(0)).toBe('0:00.00')
    expect(formatRallyClock(null)).toBe('—:—.—')
  })

  it('formats speed and distance placeholders', () => {
    expect(formatSpeedKmh(177.4)).toBe('177')
    expect(formatSpeedKmh(null)).toBe('—')
    expect(formatDistanceM(74.34)).toBe('74.3 m')
    expect(formatDistanceM(null)).toBe('尚無追蹤')
  })
})

describe('buildBroadcastFrame', () => {
  it('builds doubles HUD fields from the demo match mid-rally', () => {
    const session = generateDemoMatch('doubles', 42)
    const firstRally = session.rallies[0]!
    const mid = (firstRally.startT + firstRally.endT) / 2
    const frame = buildBroadcastFrame(session, mid)

    expect(frame.currentRally?.id).toBe(firstRally.id)
    expect(frame.rallyTimeSec).not.toBeNull()
    expect(frame.rallyTimeSec!).toBeGreaterThan(0)
    expect(frame.rallyCount).toBeGreaterThan(0)
    expect(frame.players).toHaveLength(4)
    expect(frame.nearTeamLabel).toContain('近端左')
    expect(frame.farTeamLabel).toContain('遠端左')
    expect(frame.shotLog.length).toBeGreaterThan(0)
    for (const player of frame.players) {
      expect(player.distanceM).not.toBeNull()
      expect(player.court).not.toBeNull()
    }
    if (frame.shotSpeedKmh != null) {
      expect(frame.shotSpeedKmh).toBeGreaterThan(0)
    }
  })

  it('uses two players for singles and advances distance with time', () => {
    const session = generateDemoMatch('singles', 21)
    const early = buildBroadcastFrame(session, 0.2)
    const late = buildBroadcastFrame(session, demoMid(session))
    expect(early.players).toHaveLength(2)
    expect(late.players).toHaveLength(2)
    const earlyDist = early.players[0]!.distanceM ?? 0
    const lateDist = late.players[0]!.distanceM ?? 0
    expect(lateDist).toBeGreaterThanOrEqual(earlyDist)
  })

  it('returns placeholders before any rally activity in an empty live session', () => {
    const frame = buildBroadcastFrame(emptyLiveSession(), 0)
    expect(frame.rallyCount).toBe(0)
    expect(frame.shotSpeedKmh).toBeNull()
    expect(frame.shotType).toBeNull()
    expect(frame.shotLog).toEqual([])
    expect(frame.players.every((p) => p.distanceM === null)).toBe(true)
  })

  it('counts only shots in the active rally up to the scrubbed time', () => {
    const session = generateDemoMatch('doubles', 42)
    const rally = session.rallies[1]!
    const shotsInRally = session.shots.filter((s) => s.rallyId === rally.id).sort((a, b) => a.t - b.t)
    expect(shotsInRally.length).toBeGreaterThan(2)
    const secondShot = shotsInRally[1]!
    const frame = buildBroadcastFrame(session, secondShot.t + 0.01)
    expect(frame.currentRally?.id).toBe(rally.id)
    expect(frame.rallyCount).toBe(2)
    expect(frame.shotLog[0]?.id).toBe(secondShot.id)
  })
})

function demoMid(session: MatchSession): number {
  const last = session.rallies[session.rallies.length - 1]
  return last ? last.endT * 0.6 : 5
}
