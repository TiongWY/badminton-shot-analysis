import type { Point, TimedPoint } from '../types'
import { distance } from './court'

export interface RecoveryResult {
  recovered: boolean
  timeSec: number | null
  speedMps: number | null
  distanceM: number
}

export function pathDistance(points: Point[]): number {
  let total = 0
  for (let i = 1; i < points.length; i += 1) {
    total += distance(points[i - 1]!, points[i]!)
  }
  return total
}

export function recoveryToBase(
  samples: TimedPoint[],
  shotTime: number,
  base: Point,
  thresholdM = 0.8,
  endTime = Number.POSITIVE_INFINITY,
): RecoveryResult {
  const after = collapseByTime(
    samples
      .filter((s) => s.t + 1e-9 >= shotTime && s.t <= endTime + 1e-9)
      .sort((a, b) => a.t - b.t),
  )
  if (after.length === 0) {
    return { recovered: false, timeSec: null, speedMps: null, distanceM: 0 }
  }

  const start = after[0]!
  if (distance(start, base) <= thresholdM) {
    return { recovered: true, timeSec: 0, speedMps: 0, distanceM: 0 }
  }

  const path: Point[] = [start]
  for (let i = 1; i < after.length; i += 1) {
    const sample = after[i]!
    path.push(sample)
    if (distance(sample, base) <= thresholdM) {
      const timeSec = sample.t - shotTime
      const distanceM = pathDistance(path)
      return {
        recovered: true,
        timeSec,
        speedMps: timeSec > 0 ? distanceM / timeSec : 0,
        distanceM,
      }
    }
  }

  return {
    recovered: false,
    timeSec: null,
    speedMps: null,
    distanceM: pathDistance(path),
  }
}

export function coverageDistance(samples: TimedPoint[]): number {
  return pathDistance(samples)
}

function collapseByTime(samples: TimedPoint[]): TimedPoint[] {
  const collapsed: TimedPoint[] = []
  for (const sample of samples) {
    const last = collapsed[collapsed.length - 1]
    if (last && Math.abs(last.t - sample.t) < 1e-9) {
      collapsed[collapsed.length - 1] = sample
    } else {
      collapsed.push(sample)
    }
  }
  return collapsed
}
