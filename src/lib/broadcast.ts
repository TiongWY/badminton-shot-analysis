import type { MatchSession, PlayerId, Point, Rally, Shot, ShotType } from '../types'
import { PLAYER_LABELS } from '../types'
import { activePlayers } from './court'
import { interpolateDemoFrame } from './demo/interpolate'
import { coverageDistance } from './recovery'

export interface BroadcastPlayerStat {
  id: PlayerId
  label: string
  distanceM: number | null
  court: Point | null
}

export interface BroadcastShotLogEntry {
  id: string
  playerId: PlayerId
  playerLabel: string
  type: ShotType
  speedKmh: number | null
  t: number
}

export interface BroadcastFrame {
  rallyTimeSec: number | null
  rallyCount: number | null
  shotSpeedKmh: number | null
  shotType: ShotType | null
  nearTeamLabel: string
  farTeamLabel: string
  players: BroadcastPlayerStat[]
  shotLog: BroadcastShotLogEntry[]
  currentRally: Rally | null
  currentShot: Shot | null
}

const PLACEHOLDER_SPEED = null

/** Convert metres-per-second to km/h. Returns null when the value is missing or invalid. */
export function speedMpsToKmh(speedMps: number | null | undefined): number | null {
  if (speedMps == null || !Number.isFinite(speedMps) || speedMps <= 0) return PLACEHOLDER_SPEED
  return speedMps * 3.6
}

export function formatRallyClock(seconds: number | null): string {
  if (seconds == null || !Number.isFinite(seconds) || seconds < 0) return '—:—.—'
  const totalCs = Math.floor(seconds * 100)
  const minutes = Math.floor(totalCs / 6000)
  const secs = Math.floor((totalCs % 6000) / 100)
  const cs = totalCs % 100
  return `${minutes}:${String(secs).padStart(2, '0')}.${String(cs).padStart(2, '0')}`
}

export function formatSpeedKmh(kmh: number | null): string {
  if (kmh == null || !Number.isFinite(kmh)) return '—'
  return `${Math.round(kmh)}`
}

export function formatDistanceM(metres: number | null): string {
  if (metres == null || !Number.isFinite(metres)) return '尚無追蹤'
  return `${metres.toFixed(1)} m`
}

function teamLabel(ids: PlayerId[]): string {
  return ids.map((id) => PLAYER_LABELS[id]).join(' · ')
}

function samplesUpTo(samples: { t: number; x: number; y: number }[], t: number) {
  return samples.filter((s) => s.t <= t + 1e-6)
}

/**
 * Pure selector: derive a broadcast HUD frame from the match session at time `t`.
 * Works for rear-baseline calibration because player positions stay in court metres;
 * the mini court map uses the same top-down mapping as CourtBoard.
 */
export function buildBroadcastFrame(
  session: MatchSession,
  t: number,
  options?: { durationSec?: number },
): BroadcastFrame {
  const players = activePlayers(session.format)
  const nearIds = players.filter((id) => id.startsWith('near'))
  const farIds = players.filter((id) => id.startsWith('far'))
  const duration = options?.durationSec
  const validShots = session.shots.filter((s) => {
    if (!Number.isFinite(s.t) || s.t < 0) return false
    if (duration != null && Number.isFinite(duration) && duration > 0) {
      return s.t <= duration + 0.05
    }
    return true
  })

  const currentRally =
    session.rallies.find((r) => t >= r.startT && t <= r.endT + 0.45) ??
    [...session.rallies].reverse().find((r) => t >= r.startT) ??
    null

  const rallyShots = currentRally
    ? validShots
        .filter((s) => s.rallyId === currentRally.id && s.t <= t + 0.05)
        .sort((a, b) => a.t - b.t)
    : validShots.filter((s) => s.t <= t + 0.05).sort((a, b) => a.t - b.t)

  const frame = interpolateDemoFrame(session, t)
  const currentShot =
    frame.activeShot ??
    [...rallyShots].reverse()[0] ??
    [...validShots].reverse().find((s) => s.t <= t + 0.05) ??
    null

  const rallyTimeSec =
    currentRally != null ? Math.max(0, Math.min(t, currentRally.endT + 0.45) - currentRally.startT) : null

  const playerStats: BroadcastPlayerStat[] = players.map((id) => {
    const samples = session.tracks[id]?.samples ?? []
    const upTo = samplesUpTo(samples, t)
    const court = frame.players.find((p) => p.id === id)?.court ?? null
    return {
      id,
      label: PLAYER_LABELS[id],
      distanceM: samples.length === 0 ? null : coverageDistance(upTo),
      court,
    }
  })

  const shotLog: BroadcastShotLogEntry[] = [...rallyShots]
    .reverse()
    .slice(0, 6)
    .map((shot) => ({
      id: shot.id,
      playerId: shot.playerId,
      playerLabel: PLAYER_LABELS[shot.playerId],
      type: shot.type,
      speedKmh: speedMpsToKmh(shot.speedMps),
      t: shot.t,
    }))

  return {
    rallyTimeSec,
    rallyCount: currentRally ? rallyShots.length : null,
    shotSpeedKmh: speedMpsToKmh(currentShot?.speedMps),
    shotType: currentShot?.type ?? null,
    nearTeamLabel: teamLabel(nearIds),
    farTeamLabel: teamLabel(farIds),
    players: playerStats,
    shotLog,
    currentRally,
    currentShot,
  }
}
