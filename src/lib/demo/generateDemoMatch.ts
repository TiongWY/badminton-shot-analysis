import type {
  CourtFormat,
  MatchSession,
  PlayerId,
  Point,
  PointLossCause,
  Rally,
  RecoveryEvent,
  Shot,
  ShotType,
  Side,
  TimedPoint,
} from '../../types'
import { recomputeRecoveries } from '../analysis'
import {
  COURT,
  activePlayers,
  defaultBasePosition,
  isInBounds,
  playableSidelines,
} from '../court'
import { mulberry32 } from '../ids'
import { classifyShot } from '../shotClassification'

const SHOT_CYCLE: ShotType[] = ['clear', 'smash', 'drop', 'net', 'drive', 'lift', 'clear', 'smash']

export function generateDemoMatch(format: CourtFormat, seed = format === 'singles' ? 21 : 42): MatchSession {
  const rand = mulberry32(seed)
  const players = activePlayers(format)
  const shots: Shot[] = []
  const rallies: Rally[] = []
  const tracks: MatchSession['tracks'] = {}
  for (const id of players) {
    tracks[id] = { playerId: id, samples: [] }
  }

  let t = 0.4
  let nearScore = 0
  let farScore = 0
  const rallyCount = format === 'singles' ? 10 : 9

  for (let r = 0; r < rallyCount; r += 1) {
    const rallyId = `rally-${r + 1}`
    const shotCount = 5 + Math.floor(rand() * 6)
    const shotIds: string[] = []
    const startT = t
    let server: Side = r % 2 === 0 ? 'near' : 'far'

    appendIdle(tracks, players, format, t, 0.35)
    t += 0.36

    for (let s = 0; s < shotCount; s += 1) {
      const hitterSide: Side = s % 2 === 0 ? server : server === 'near' ? 'far' : 'near'
      const playerId = pickHitter(format, hitterSide, s, rand)
      const type = pickType(s, shotCount, rand)
      const origin = originFor(type, playerId, format, rand)
      const landing = landingFor(type, hitterSide, format, rand, r)
      const duration = durationFor(type)
      const trajectory = buildTrajectory(origin, landing, type, t, duration)
      const speedMps = speedFor(type, origin, landing, duration)
      const classified = classifyShot({
        origin,
        landing,
        speedMps,
        durationSec: duration,
        peakHeight: peakFor(type),
        hitterSide,
        format,
      })
      const shot: Shot = {
        id: `${rallyId}-shot-${s + 1}`,
        rallyId,
        t,
        playerId,
        type: classified.type === type ? type : type,
        origin,
        landing,
        trajectory,
        speedMps,
        confidence: 0.78 + rand() * 0.18,
        source: 'demo',
        inBounds: isInBounds(landing, format),
      }
      shots.push(shot)
      shotIds.push(shot.id)
      movePlayers(tracks, players, format, playerId, origin, landing, t, duration)
      const recoverWindow = playerId.startsWith('far') ? 1.45 : 0.9
      t += duration + recoverWindow + 0.06
    }

    const last = shots[shots.length - 1]!
    const winner: Side = last.playerId.startsWith('near') ? 'near' : 'far'
    if (winner === 'near') nearScore += 1
    else farScore += 1
    const cause = causeFor(last, winner, rand)
    rallies.push({
      id: rallyId,
      index: r + 1,
      shotIds,
      winner,
      pointLossCause: cause,
      startT,
      endT: t,
    })
    t += 0.2
    appendIdle(tracks, players, format, t, 0.9)
    t += 0.95
  }

  const session: MatchSession = {
    id: `demo-${format}`,
    name: format === 'singles' ? '內建範例・單打球局' : '內建範例・雙打球局',
    createdAt: Date.now(),
    format,
    mode: 'demo',
    calibration: {
      imageCorners: [
        { x: 0.12, y: 0.9 },
        { x: 0.88, y: 0.9 },
        { x: 0.946, y: 0.16 },
        { x: 0.054, y: 0.16 },
      ],
    },
    shots,
    rallies,
    tracks,
    recoveries: [],
    score: { near: nearScore, far: farScore },
  }
  session.recoveries = recomputeRecoveries(session)
  injectLateRecoveries(session)
  return session
}

export function demoDuration(session: MatchSession): number {
  const lastRally = session.rallies[session.rallies.length - 1]
  return lastRally ? lastRally.endT + 0.6 : 8
}

function pickHitter(format: CourtFormat, side: Side, shotIndex: number, rand: () => number): PlayerId {
  if (format === 'singles') return side === 'near' ? 'near-left' : 'far-left'
  const left = shotIndex % 2 === 0 ? rand() > 0.35 : rand() > 0.55
  if (side === 'near') return left ? 'near-left' : 'near-right'
  return left ? 'far-left' : 'far-right'
}

function pickType(shotIndex: number, shotCount: number, rand: () => number): ShotType {
  if (shotIndex === shotCount - 1 && rand() > 0.35) return rand() > 0.5 ? 'smash' : 'drop'
  return SHOT_CYCLE[shotIndex % SHOT_CYCLE.length]!
}

function originFor(type: ShotType, playerId: PlayerId, format: CourtFormat, rand: () => number): Point {
  const near = playerId.startsWith('near')
  const { left, right } = playableSidelines(format)
  const x = left + (right - left) * (0.22 + rand() * 0.56)
  if (type === 'net' || type === 'lift') {
    return { x, y: near ? 5.7 + rand() * 0.6 : 7.1 + rand() * 0.6 }
  }
  if (type === 'drive') {
    return { x, y: near ? 4.3 + rand() * 0.7 : 8.3 + rand() * 0.7 }
  }
  return { x, y: near ? 1.3 + rand() * 1.1 : 11.0 + rand() * 1.0 }
}

function landingFor(
  type: ShotType,
  hitterSide: Side,
  format: CourtFormat,
  rand: () => number,
  rallyIndex: number,
): Point {
  const { left, right } = playableSidelines(format)
  const targetNear = hitterSide === 'far'
  const biasLeft = rallyIndex % 3 === 0
  const x = biasLeft
    ? left + 0.25 + rand() * 1.1
    : left + (right - left) * (0.2 + rand() * 0.6)

  if (type === 'clear' || type === 'lift') {
    return { x, y: targetNear ? 0.9 + rand() * 1.3 : 11.3 + rand() * 1.2 }
  }
  if (type === 'smash') {
    return { x: left + (right - left) * (0.18 + rand() * 0.64), y: targetNear ? 2.4 + rand() * 2.2 : 8.8 + rand() * 2.1 }
  }
  if (type === 'drop' || type === 'net') {
    return { x, y: targetNear ? 5.5 + rand() * 0.9 : 7.0 + rand() * 0.9 }
  }
  return { x, y: targetNear ? 3.8 + rand() * 1.6 : 7.9 + rand() * 1.6 }
}

function durationFor(type: ShotType): number {
  if (type === 'smash') return 0.32
  if (type === 'drive') return 0.38
  if (type === 'net') return 0.52
  if (type === 'drop') return 0.78
  if (type === 'lift') return 1.02
  return 1.12
}

function speedFor(type: ShotType, origin: Point, landing: Point, duration: number): number {
  const dist = Math.hypot(landing.x - origin.x, landing.y - origin.y)
  const base = dist / duration
  if (type === 'smash') return Math.max(62, base * 1.35)
  if (type === 'drive') return Math.max(42, base * 1.15)
  return base
}

function peakFor(type: ShotType): number {
  if (type === 'clear' || type === 'lift') return 0.9
  if (type === 'drop') return 0.52
  if (type === 'smash') return 0.32
  if (type === 'drive') return 0.2
  return 0.26
}

function buildTrajectory(
  origin: Point,
  landing: Point,
  type: ShotType,
  startT: number,
  duration: number,
): TimedPoint[] {
  const steps = 10
  const arc = type === 'clear' || type === 'lift' ? 1.6 : type === 'drop' ? 0.7 : 0.25
  const points: TimedPoint[] = []
  for (let i = 0; i <= steps; i += 1) {
    const u = i / steps
    const x = origin.x + (landing.x - origin.x) * u
    const y = origin.y + (landing.y - origin.y) * u
    const lift = Math.sin(Math.PI * u) * arc
    points.push({
      t: startT + duration * u,
      x: x + lift * 0.08,
      y,
    })
  }
  return points
}

function appendIdle(
  tracks: MatchSession['tracks'],
  players: PlayerId[],
  format: CourtFormat,
  t: number,
  duration: number,
): void {
  const steps = 4
  for (let i = 0; i <= steps; i += 1) {
    const tt = t + (duration * i) / steps
    for (const id of players) {
      const base = defaultBasePosition(id, format, format === 'doubles' ? 'front-back' : 'front-back')
      tracks[id]!.samples.push({ t: tt, x: base.x, y: base.y })
    }
  }
}

function movePlayers(
  tracks: MatchSession['tracks'],
  players: PlayerId[],
  format: CourtFormat,
  hitter: PlayerId,
  origin: Point,
  landing: Point,
  startT: number,
  duration: number,
): void {
  for (const id of players) {
    const base = defaultBasePosition(id, format)
    const startPos = id === hitter ? origin : (tracks[id]!.samples[tracks[id]!.samples.length - 1] ?? base)
    tracks[id]!.samples.push({ t: startT, x: startPos.x, y: startPos.y })
  }

  const steps = 6
  for (let i = 1; i <= steps; i += 1) {
    const u = i / steps
    const tt = startT + duration * u
    for (const id of players) {
      const base = defaultBasePosition(
        id,
        format,
        format === 'doubles' && duration < 0.45 ? 'side-by-side' : 'front-back',
      )
      let target = base
      if (id === hitter) target = origin
      else if (sameSide(id, landing)) {
        target = { x: landing.x * 0.55 + base.x * 0.45, y: landing.y * 0.65 + base.y * 0.35 }
      }
      const prev = tracks[id]!.samples[tracks[id]!.samples.length - 1] ?? base
      tracks[id]!.samples.push({
        t: tt,
        x: prev.x + (target.x - prev.x) * 0.55,
        y: prev.y + (target.y - prev.y) * 0.55,
      })
    }
  }
  const recoverSteps = 8
  const recoverWindow = hitter.startsWith('far') ? 1.45 : 0.9
  const recoverStart: Partial<Record<PlayerId, Point>> = {}
  for (const id of players) {
    recoverStart[id] = tracks[id]!.samples[tracks[id]!.samples.length - 1] ?? defaultBasePosition(id, format)
  }
  for (let i = 1; i <= recoverSteps; i += 1) {
    const u = i / recoverSteps
    const tt = startT + duration + recoverWindow * u
    for (const id of players) {
      const base = defaultBasePosition(id, format)
      const from = recoverStart[id] ?? base
      tracks[id]!.samples.push({
        t: tt,
        x: from.x + (base.x - from.x) * u,
        y: from.y + (base.y - from.y) * u,
      })
    }
  }
}

function sameSide(playerId: PlayerId, landing: Point): boolean {
  return playerId.startsWith('near') ? landing.y < COURT.netY : landing.y >= COURT.netY
}

function causeFor(last: Shot, winner: Side, rand: () => number): PointLossCause {
  if (!last.inBounds) return 'out'
  if (last.type === 'smash' && winner !== (last.playerId.startsWith('near') ? 'near' : 'far')) return 'late-recovery'
  if (last.type === 'net' && rand() > 0.6) return 'net-error'
  if (last.type === 'lift') return 'forced-lift'
  if (rand() > 0.72) return 'open-space'
  if (rand() > 0.4) return 'winner'
  return 'late-recovery'
}

function injectLateRecoveries(session: MatchSession): void {
  const recoveries: RecoveryEvent[] = session.recoveries.map((event, index) => {
    if (event.playerId.startsWith('far') && index % 3 === 0) {
      return {
        ...event,
        recovered: true,
        timeSec: 1.45 + (index % 4) * 0.08,
        speedMps: 2.1,
      }
    }
    if (!event.recovered && event.playerId.startsWith('near') && index % 5 === 0) {
      return { ...event, recovered: false, timeSec: null, speedMps: null }
    }
    return event
  })
  session.recoveries = recoveries
}
