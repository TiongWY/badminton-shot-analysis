import type { CourtFormat, CourtZone, Point, ShotType, Side } from '../types'
import { COURT, distance, landingZone, sideOf } from './court'

export interface ShotFeatures {
  origin: Point
  landing: Point
  speedMps: number
  durationSec: number
  peakHeight: number
  hitterSide: Side
  format: CourtFormat
}

export interface Classification {
  type: ShotType
  confidence: number
}

export function classifyShot(features: ShotFeatures): Classification {
  const targetHalf: Side = features.hitterSide === 'near' ? 'far' : 'near'
  const originZone = landingZone(features.origin, features.hitterSide)
  const landZone = landingZone(features.landing, targetHalf)
  const travel = distance(features.origin, features.landing)
  const netDistOrigin = Math.abs(features.origin.y - COURT.netY)
  const netDistLand = Math.abs(features.landing.y - COURT.netY)
  const crossedNet = sideOf(features.origin) !== sideOf(features.landing)
  const flat = features.peakHeight < 0.34
  const high = features.peakHeight >= 0.75
  const fast = features.speedMps >= 55 || (features.durationSec <= 0.38 && travel >= 5.5)

  if (!crossedNet && netDistOrigin < 2.4 && netDistLand < 2.4) {
    return { type: 'net', confidence: 0.62 }
  }

  if (netDistOrigin <= 2.15 && netDistLand <= 2.2 && features.speedMps < 28) {
    return { type: 'net', confidence: 0.84 }
  }

  if (originZone === 'front' && landZone === 'rear' && high) {
    return { type: 'lift', confidence: 0.86 }
  }

  if (originZone === 'front' && landZone !== 'front' && features.peakHeight >= 0.6) {
    return { type: 'lift', confidence: 0.74 }
  }

  if (fast && features.peakHeight <= 0.5 && landZone !== 'front') {
    return { type: 'smash', confidence: 0.88 }
  }

  if (flat && features.speedMps >= 38 && originZone !== 'rear' && landZone !== 'rear') {
    return { type: 'drive', confidence: 0.8 }
  }

  if (flat && features.speedMps >= 40 && features.durationSec < 0.45) {
    return { type: 'drive', confidence: 0.72 }
  }

  if ((originZone === 'rear' || originZone === 'mid') && landZone === 'front' && !fast) {
    return { type: 'drop', confidence: 0.83 }
  }

  if (landZone === 'rear' && high && features.speedMps < 50) {
    return { type: 'clear', confidence: 0.85 }
  }

  if (landZone === 'rear') {
    return { type: high ? 'clear' : 'lift', confidence: 0.64 }
  }

  if (landZone === 'front') {
    return { type: originZone === 'front' ? 'net' : 'drop', confidence: 0.66 }
  }

  return { type: flat ? 'drive' : 'clear', confidence: 0.55 }
}

export function estimatePeakHeight(trajectory: Point[], origin: Point, landing: Point): number {
  if (trajectory.length < 3) {
    const travel = distance(origin, landing)
    return travel > 8 ? 0.8 : 0.4
  }
  let maxDev = 0
  const baseline = distance(origin, landing) || 1
  for (const p of trajectory) {
    const t = projectionT(origin, landing, p)
    const proj = {
      x: origin.x + (landing.x - origin.x) * t,
      y: origin.y + (landing.y - origin.y) * t,
    }
    maxDev = Math.max(maxDev, distance(p, proj))
  }
  return Math.min(1, maxDev / Math.max(1.2, baseline * 0.25))
}

function projectionT(a: Point, b: Point, p: Point): number {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const len2 = dx * dx + dy * dy
  if (len2 < 1e-9) return 0
  return Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2))
}

export function zoneLabel(zone: CourtZone): string {
  if (zone === 'front') return '前場'
  if (zone === 'mid') return '中場'
  return '後場'
}
