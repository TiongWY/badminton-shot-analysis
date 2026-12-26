import type { MatchSession, Shot } from '../types'

/** How many trajectories to draw on the top-down 2D court. */
export type TrajectoryViewMode = 'shot' | 'rally' | 'all'

export const TRAJECTORY_VIEW_LABELS: Record<TrajectoryViewMode, string> = {
  shot: '目前球路',
  rally: '目前回合',
  all: '全部球路',
}

/**
 * Keep only shots whose timestamp falls inside the media duration.
 * Allows a tiny epsilon for frame rounding.
 */
export function filterShotsWithinDuration(shots: Shot[], durationSec: number, epsilon = 0.05): Shot[] {
  if (!Number.isFinite(durationSec) || durationSec <= 0) {
    return shots.filter((s) => Number.isFinite(s.t) && s.t >= 0)
  }
  return shots.filter((s) => Number.isFinite(s.t) && s.t >= 0 && s.t <= durationSec + epsilon)
}

/**
 * Select shots for the 2D court overlay.
 * Default mode is the active rally so dense auto-tracks stay readable.
 */
export function selectShotsForTrajectoryView(
  session: MatchSession,
  time: number,
  mode: TrajectoryViewMode,
  options?: { durationSec?: number; highlightShotId?: string },
): Shot[] {
  const duration = options?.durationSec
  const pool =
    duration != null ? filterShotsWithinDuration(session.shots, duration) : session.shots.filter((s) => s.t >= 0)

  const upTo = pool.filter((s) => s.t <= time + 0.05).sort((a, b) => a.t - b.t)

  if (mode === 'all') return upTo

  if (mode === 'shot') {
    if (options?.highlightShotId) {
      const highlighted = pool.find((s) => s.id === options.highlightShotId)
      if (highlighted) return [highlighted]
    }
    const current = [...upTo].reverse()[0]
    return current ? [current] : []
  }

  // rally (default)
  const currentRally =
    session.rallies.find((r) => time >= r.startT && time <= r.endT + 0.45) ??
    [...session.rallies].reverse().find((r) => time >= r.startT) ??
    null

  if (!currentRally) return upTo.slice(-6)

  // Keep the rally view readable even if auto-detect over-produces.
  return upTo.filter((s) => s.rallyId === currentRally.id).slice(-12)
}
