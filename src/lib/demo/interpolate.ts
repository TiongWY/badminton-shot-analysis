import type { MatchSession, PlayerId, Point, Shot, TimedPoint } from '../../types'
import { COURT, defaultBasePosition } from '../court'

export interface DemoFrame {
  shuttle: Point | null
  shuttleHeight: number
  players: Array<{ id: PlayerId; court: Point }>
  activeShot: Shot | null
  rallyIndex: number
}

export function interpolateDemoFrame(session: MatchSession, t: number): DemoFrame {
  const activeShot =
    session.shots.find((shot, i) => {
      const next = session.shots[i + 1]
      const end = next ? next.t : shot.t + 1.2
      return t >= shot.t && t <= end
    }) ?? null

  const shuttleState = shuttleAt(activeShot, t)
  const players = (Object.keys(session.tracks) as PlayerId[]).map((id) => ({
    id,
    court: playerAt(session, id, t),
  }))
  const rally = session.rallies.find((r) => t >= r.startT && t <= r.endT + 0.4)

  return {
    shuttle: shuttleState?.point ?? null,
    shuttleHeight: shuttleState?.height ?? 0,
    players,
    activeShot,
    rallyIndex: rally?.index ?? 0,
  }
}

function shuttleAt(shot: Shot | null, t: number): { point: Point; height: number } | null {
  if (!shot || shot.trajectory.length === 0) return null
  const traj = shot.trajectory
  if (t <= traj[0]!.t) return { point: traj[0]!, height: 0.2 }
  const last = traj[traj.length - 1]!
  if (t >= last.t) return { point: last, height: 0.05 }
  for (let i = 1; i < traj.length; i += 1) {
    const a = traj[i - 1]!
    const b = traj[i]!
    if (t >= a.t && t <= b.t) {
      const u = (t - a.t) / Math.max(1e-6, b.t - a.t)
      const peak = shot.type === 'clear' || shot.type === 'lift' ? 1 : shot.type === 'drop' ? 0.55 : 0.28
      return {
        point: { x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u },
        height: Math.sin(Math.PI * ((t - shot.t) / Math.max(0.2, last.t - shot.t))) * peak,
      }
    }
  }
  return { point: last, height: 0.05 }
}

function playerAt(session: MatchSession, id: PlayerId, t: number): Point {
  const samples = session.tracks[id]?.samples ?? []
  if (samples.length === 0) return defaultBasePosition(id, session.format)
  if (t <= samples[0]!.t) return samples[0]!
  const last = samples[samples.length - 1]!
  if (t >= last.t) return last
  for (let i = 1; i < samples.length; i += 1) {
    const a = samples[i - 1]!
    const b = samples[i]!
    if (t >= a.t && t <= b.t) {
      const u = (t - a.t) / Math.max(1e-6, b.t - a.t)
      return { x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u }
    }
  }
  return last
}

export function nearestSample(samples: TimedPoint[], t: number): TimedPoint | null {
  if (samples.length === 0) return null
  return samples.reduce((best, s) => (Math.abs(s.t - t) < Math.abs(best.t - t) ? s : best))
}

export function courtToCanvas(
  p: Point,
  width: number,
  height: number,
  pad = 18,
): Point {
  const innerW = width - pad * 2
  const innerH = height - pad * 2
  return {
    x: pad + (p.x / COURT.doublesWidth) * innerW,
    y: pad + (p.y / COURT.length) * innerH,
  }
}
