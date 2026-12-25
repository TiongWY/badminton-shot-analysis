import type { CourtFormat, PlayerId, Point, Shot, ShotType, Side } from '../../types'
import { classifyShot } from '../shotClassification'
import { COURT, distance, isInBounds, sideOf } from '../court'
import { createId } from '../ids'

export interface ShuttleSample {
  t: number
  court: Point
  confidence: number
}

const MIN_TRAVEL_M = 1.8
const MIN_SEGMENT_SAMPLES = 5
const MIN_AVG_CONFIDENCE = 0.34
const MIN_SPEED_MPS = 5
const MAX_SPEED_MPS = 105

export function detectShotsFromTrack(
  samples: ShuttleSample[],
  format: CourtFormat,
  rallyId: string,
): Shot[] {
  const usable = samples.filter(
    (s) =>
      Number.isFinite(s.t) &&
      s.t >= 0 &&
      s.confidence >= 0.25 &&
      isInBounds(s.court, format, 0.85),
  )
  if (usable.length < 6) return []
  const shots: Shot[] = []
  let start = 0

  for (let i = 2; i < usable.length - 2; i += 1) {
    const prev = usable[i - 1]!
    const cur = usable[i]!
    const next = usable[i + 1]!
    const dt1 = Math.max(1e-3, cur.t - prev.t)
    const dt2 = Math.max(1e-3, next.t - cur.t)
    // Skip pathological timestamp jumps (e.g. seeks).
    if (dt1 > 1.2 || dt2 > 1.2) {
      start = i
      continue
    }
    const v1 = { x: cur.court.x - prev.court.x, y: cur.court.y - prev.court.y }
    const v2 = { x: next.court.x - cur.court.x, y: next.court.y - cur.court.y }
    const speed1 = Math.hypot(v1.x, v1.y) / dt1
    const speed2 = Math.hypot(v2.x, v2.y) / dt2
    const dirChange = v1.x * v2.x + v1.y * v2.y < 0
    const slowed = speed2 < speed1 * 0.5
    if (!(dirChange || slowed) || i - start < MIN_SEGMENT_SAMPLES) continue

    const segment = usable.slice(start, i + 1)
    const origin = segment[0]!.court
    const landing = segment[segment.length - 1]!.court
    if (distance(origin, landing) < MIN_TRAVEL_M) {
      start = i
      continue
    }
    const duration = Math.max(0.12, segment[segment.length - 1]!.t - segment[0]!.t)
    if (duration > 2.8) {
      start = i
      continue
    }
    const speedMps = distance(origin, landing) / duration
    if (speedMps < MIN_SPEED_MPS || speedMps > MAX_SPEED_MPS) {
      start = i
      continue
    }
    const avgConfidence = average(segment.map((s) => s.confidence))
    if (avgConfidence < MIN_AVG_CONFIDENCE) {
      start = i
      continue
    }
    // Origin and landing should sit on opposite halves for most legitimate exchanges.
    const crossedNet = sideOf(origin) !== sideOf(landing) || distance(origin, landing) > 3.2
    if (!crossedNet) {
      start = i
      continue
    }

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
      confidence: Math.min(classified.confidence, avgConfidence),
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
