import { describe, expect, it } from 'vitest'
import { generateTacticalReport, liveTacticalCue } from './tactics'
import type { MatchSession } from '../types'

function session(partial: Partial<MatchSession> = {}): MatchSession {
  return {
    id: 'demo',
    name: '測試球局',
    createdAt: 0,
    format: 'singles',
    mode: 'demo',
    calibration: {
      imageCorners: [
        { x: 0, y: 1 },
        { x: 1, y: 1 },
        { x: 1, y: 0 },
        { x: 0, y: 0 },
      ],
    },
    shots: [],
    rallies: [],
    tracks: {},
    recoveries: [],
    score: { near: 0, far: 0 },
    ...partial,
  }
}

describe('generateTacticalReport', () => {
  it('flags a vulnerable rear-court corner from clustered opponent landings', () => {
    const report = generateTacticalReport(
      session({
        shots: [
          smash('a', 'far-left', { x: 0.7, y: 1.1 }),
          smash('b', 'far-left', { x: 0.8, y: 1.3 }),
          smash('c', 'far-left', { x: 0.6, y: 1.0 }),
          smash('d', 'far-left', { x: 0.9, y: 1.4 }),
          clear('e', 'near-left', { x: 3.0, y: 12.0 }),
        ],
        rallies: [
          {
            id: 'r1',
            index: 1,
            shotIds: ['a', 'b', 'c', 'd', 'e'],
            winner: 'far',
            pointLossCause: 'late-recovery',
            startT: 0,
            endT: 8,
          },
        ],
        recoveries: [
          {
            playerId: 'near-left',
            shotId: 'a',
            recovered: false,
            timeSec: null,
            speedMps: null,
            distanceM: 3.2,
          },
        ],
      }),
    )

    expect(report.vulnerableZones.some((z) => z.includes('近端') && z.includes('左'))).toBe(true)
    expect(report.recommendations.length).toBeGreaterThan(0)
    expect(report.strengths.length + report.weaknesses.length).toBeGreaterThan(0)
    expect(report.summary.length).toBeGreaterThan(10)
  })

  it('recommends attacking a slow-recovering opponent', () => {
    const report = generateTacticalReport(
      session({
        recoveries: [
          rec('far-left', 1.6),
          rec('far-left', 1.8),
          rec('far-left', 1.5),
          rec('near-left', 0.7),
        ],
        shots: [clear('e', 'near-left', { x: 3.0, y: 12.0 })],
      }),
    )
    const text = [...report.opponentPatterns, ...report.recommendations].join(' ')
    expect(text).toMatch(/回中/)
  })

  it('surfaces net-error and late-recovery point-loss causes', () => {
    const report = generateTacticalReport(
      session({
        rallies: [
          rally('r1', 'net-error'),
          rally('r2', 'net-error'),
          rally('r3', 'late-recovery'),
          rally('r4', 'out'),
        ],
      }),
    )
    const text = [...report.weaknesses, ...report.recommendations, report.summary].join(' ')
    expect(text).toMatch(/下網|回中/)
  })
})

describe('liveTacticalCue', () => {
  it('warns when recovery after a shot is late', () => {
    const cue = liveTacticalCue({
      lastShotType: 'smash',
      recoveryTimeSec: 1.7,
      landingInBounds: true,
      format: 'singles',
    })
    expect(cue).toMatch(/回中/)
  })

  it('praises a deep clear that pins the opponent back', () => {
    const cue = liveTacticalCue({
      lastShotType: 'clear',
      recoveryTimeSec: 0.6,
      landingInBounds: true,
      landingZone: 'rear',
      format: 'singles',
    })
    expect(cue.length).toBeGreaterThan(4)
  })
})

function smash(id: string, playerId: MatchSession['shots'][number]['playerId'], landing: { x: number; y: number }) {
  return {
    id,
    rallyId: 'r1',
    t: 1,
    playerId,
    type: 'smash' as const,
    origin: { x: 3, y: 12 },
    landing,
    trajectory: [],
    speedMps: 72,
    confidence: 0.9,
    source: 'demo' as const,
    inBounds: true,
  }
}

function clear(id: string, playerId: MatchSession['shots'][number]['playerId'], landing: { x: number; y: number }) {
  return {
    id,
    rallyId: 'r1',
    t: 2,
    playerId,
    type: 'clear' as const,
    origin: { x: 3, y: 1.5 },
    landing,
    trajectory: [],
    speedMps: 31,
    confidence: 0.86,
    source: 'demo' as const,
    inBounds: true,
  }
}

function rec(playerId: MatchSession['recoveries'][number]['playerId'], timeSec: number) {
  return {
    playerId,
    shotId: 'x',
    recovered: true,
    timeSec,
    speedMps: 2.4,
    distanceM: 3.1,
  }
}

function rally(id: string, cause: MatchSession['rallies'][number]['pointLossCause']) {
  return {
    id,
    index: 1,
    shotIds: ['a'],
    winner: 'far' as const,
    pointLossCause: cause,
    startT: 0,
    endT: 4,
  }
}
