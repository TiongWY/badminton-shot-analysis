import type { MatchSession } from '../types'
import { CAUSE_LABELS, PLAYER_LABELS, SHOT_LABELS } from '../types'

export function sessionToJson(session: MatchSession): string {
  return JSON.stringify(session, null, 2)
}

export function sessionToCsv(session: MatchSession): string {
  const header = [
    'rally',
    'shot_id',
    'time_s',
    'player',
    'shot_type',
    'origin_x_m',
    'origin_y_m',
    'landing_x_m',
    'landing_y_m',
    'speed_mps',
    'in_bounds',
    'confidence',
    'source',
    'winner',
    'point_loss_cause',
  ]
  const rallyById = new Map(session.rallies.map((r) => [r.id, r]))
  const rows = session.shots.map((shot) => {
    const rally = rallyById.get(shot.rallyId)
    return [
      rally?.index ?? '',
      shot.id,
      shot.t.toFixed(3),
      PLAYER_LABELS[shot.playerId],
      SHOT_LABELS[shot.type],
      shot.origin.x.toFixed(3),
      shot.origin.y.toFixed(3),
      shot.landing.x.toFixed(3),
      shot.landing.y.toFixed(3),
      shot.speedMps.toFixed(2),
      shot.inBounds ? '1' : '0',
      shot.confidence.toFixed(3),
      shot.source,
      rally?.winner ?? '',
      rally ? CAUSE_LABELS[rally.pointLossCause] : '',
    ].join(',')
  })
  return [header.join(','), ...rows].join('\n')
}

export function downloadText(filename: string, content: string, mime: string): void {
  const blob = new Blob([content], { type: mime })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  URL.revokeObjectURL(url)
}
