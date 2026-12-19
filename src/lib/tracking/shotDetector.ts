import type { CourtFormat, PlayerId, Point, Shot, ShotType, Side } from '../../types'
import { classifyShot } from '../shotClassification'
import { COURT, distance, isInBounds, sideOf } from '../court'
import { createId } from '../ids'

export interface ShuttleSample {
  t: number
  court: Point
  confidence: number
}

export function detectShotsFromTrack(
  samples: ShuttleSample[],
  format: CourtFormat,
  rallyId: string,
): Shot[] {
  if (samples.length < 6) return []
  const shots: Shot[] = []
  let start = 0

  for (let i = 2; i < samples.length - 2; i += 1) {
    const prev = samples[i - 1]!
    const cur = samples[i]!
    const next = samples[i + 1]!
    const v1 = { x: cur.court.x - prev.court.x, y: cur.court.y - prev.court.y }
    const v2 = { x: next.court.x - cur.court.x, y: next.court.y - cur.court.y }
    const speed1 = Math.hypot(v1.x, v1.y) / Math.max(1e-3, cur.t - prev.t)
    const speed2 = Math.hypot(v2.x, v2.y) / Math.max(1e-3, next.t - cur.t)
    const dirChange = v1.x * v2.x + v1.y * v2.y < 0
    const slowed = speed2 < speed1 * 0.55
    if (!(dirChange || slowed) || i - start < 4) continue

    const segment = samples.slice(start, i + 1)
    const origin = segment[0]!.court
    const landing = segment[segment.length - 1]!.court
    if (distance(origin, landing) < 1.1) {
      start = i
      continue
    }
    const duration = Math.max(0.12, segment[segment.length - 1]!.t - segment[0]!.t)
    const speedMps = distance(origin, landing) / duration
    const hitterSide: Side = sideOf(origin)
    const classified = classifyShot({
      origin,
      landing,
      speedMps,
      durationSec: duration,
      peakHeight: 0.45,
      hitterSide,
      format,
    })
    const playerId = nearestPlayerId(origin, hitterSide, format)
    shots.push({
      id: createId('auto'),
      rallyId,
      t: segment[0]!.t,
      playerId,
      type: classified.type,
      origin,
      landing,
      trajectory: segment.map((s) => ({ t: s.t, x: s.court.x, y: s.court.y })),
      speedMps,
      confidence: Math.min(classified.confidence, average(segment.map((s) => s.confidence))),
      source: 'auto',
      inBounds: isInBounds(landing, format),
    })
    start = i
  }
  return shots
}

function nearestPlayerId(origin: Point, side: Side, format: CourtFormat): PlayerId {
  if (format === 'singles') return side === 'near' ? 'near-left' : 'far-left'
  const left = origin.x < COURT.doublesWidth / 2
  if (side === 'near') return left ? 'near-left' : 'near-right'
  return left ? 'far-left' : 'far-right'
}

function average(values: number[]): number {
  if (values.length === 0) return 0
  return values.reduce((a, b) => a + b, 0) / values.length
}

export function inferShotTypeOrKeep(shot: Shot, format: CourtFormat): ShotType {
  return classifyShot({
    origin: shot.origin,
    landing: shot.landing,
    speedMps: shot.speedMps,
    durationSec: 0.6,
    peakHeight: 0.5,
    hitterSide: shot.playerId.startsWith('near') ? 'near' : 'far',
    format,
  }).type
}
