import type {
  CourtFormat,
  DoublesFormation,
  MatchSession,
  PlayerId,
  RecoveryEvent,
  Shot,
} from '../types'
import { activePlayers, defaultBasePosition, isInBounds } from './court'
import { coverageDistance, recoveryToBase } from './recovery'

export function recomputeRecoveries(session: MatchSession): RecoveryEvent[] {
  const events: RecoveryEvent[] = []
  for (let i = 0; i < session.shots.length; i += 1) {
    const shot = session.shots[i]!
    const nextShot = session.shots[i + 1]
    const track = session.tracks[shot.playerId]
    if (!track) continue
    const formation = inferFormation(session, shot.t)
    const base = defaultBasePosition(shot.playerId, session.format, formation)
    const result = recoveryToBase(
      track.samples,
      shot.t,
      base,
      session.format === 'singles' ? 0.7 : 0.8,
      nextShot ? nextShot.t : shot.t + 2.2,
    )
    events.push({
      playerId: shot.playerId,
      shotId: shot.id,
      recovered: result.recovered,
      timeSec: result.timeSec,
      speedMps: result.speedMps,
      distanceM: result.distanceM,
    })
  }
  return events
}

export function inferFormation(session: MatchSession, t: number): DoublesFormation {
  if (session.format === 'singles') return 'front-back'
  const left = sampleAt(session, 'near-left', t)
  const right = sampleAt(session, 'near-right', t)
  if (!left || !right) return 'front-back'
  return Math.abs(left.y - right.y) < 1.15 ? 'side-by-side' : 'front-back'
}

export function playerDistances(session: MatchSession): Record<PlayerId, number> {
  const out = {} as Record<PlayerId, number>
  for (const id of activePlayers(session.format)) {
    out[id] = coverageDistance(session.tracks[id]?.samples ?? [])
  }
  return out
}

export function applyManualShot(session: MatchSession, shot: Shot): MatchSession {
  const nextShot: Shot = {
    ...shot,
    inBounds: isInBounds(shot.landing, session.format),
    source: shot.source,
  }
  const shots = session.shots.some((s) => s.id === shot.id)
    ? session.shots.map((s) => (s.id === shot.id ? nextShot : s))
    : [...session.shots, nextShot].sort((a, b) => a.t - b.t)
  const next = { ...session, shots }
  return { ...next, recoveries: recomputeRecoveries(next) }
}

export function shotTypeCounts(shots: Shot[]): Record<string, number> {
  const counts: Record<string, number> = {}
  for (const shot of shots) {
    counts[shot.type] = (counts[shot.type] ?? 0) + 1
  }
  return counts
}

export function averageConfidence(shots: Shot[]): number {
  if (shots.length === 0) return 0
  return shots.reduce((sum, s) => sum + s.confidence, 0) / shots.length
}

function sampleAt(session: MatchSession, playerId: PlayerId, t: number) {
  const samples = session.tracks[playerId]?.samples
  if (!samples || samples.length === 0) return null
  let best = samples[0]!
  for (const sample of samples) {
    if (Math.abs(sample.t - t) < Math.abs(best.t - t)) best = sample
  }
  return best
}

export function formatLabel(format: CourtFormat): string {
  return format === 'singles' ? '單打' : '雙打'
}
