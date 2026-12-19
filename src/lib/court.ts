import type {
  CourtFormat,
  CourtZone,
  DoublesFormation,
  PlayerId,
  Point,
  Side,
} from '../types'

export const COURT = {
  length: 13.4,
  doublesWidth: 6.1,
  singlesWidth: 5.18,
  netY: 6.7,
  shortServiceFromNet: 1.98,
  doublesLongServiceFromBack: 0.76,
  singlesSidelineInset: (6.1 - 5.18) / 2,
} as const

export function courtWidth(format: CourtFormat): number {
  return format === 'singles' ? COURT.singlesWidth : COURT.doublesWidth
}

export function playableSidelines(format: CourtFormat): { left: number; right: number } {
  if (format === 'doubles') return { left: 0, right: COURT.doublesWidth }
  return {
    left: COURT.singlesSidelineInset,
    right: COURT.doublesWidth - COURT.singlesSidelineInset,
  }
}

export function isInBounds(p: Point, format: CourtFormat, margin = 0): boolean {
  const { left, right } = playableSidelines(format)
  return (
    p.x >= left - margin &&
    p.x <= right + margin &&
    p.y >= 0 - margin &&
    p.y <= COURT.length + margin
  )
}

export function sideOf(p: Point): Side {
  return p.y < COURT.netY ? 'near' : 'far'
}

export function opponentSide(side: Side): Side {
  return side === 'near' ? 'far' : 'near'
}

export function landingZone(p: Point, half: Side): CourtZone {
  const distFromNet = half === 'near' ? COURT.netY - p.y : p.y - COURT.netY
  if (distFromNet <= COURT.shortServiceFromNet) return 'front'
  if (distFromNet <= 4.4) return 'mid'
  return 'rear'
}

export function defaultBasePosition(
  playerId: PlayerId,
  format: CourtFormat,
  formation: DoublesFormation = 'front-back',
): Point {
  const near = playerId.startsWith('near')
  const left = playerId.endsWith('left')
  const { left: sl, right: sr } = playableSidelines(format)
  const midX = (sl + sr) / 2

  if (format === 'singles') {
    return { x: midX, y: near ? COURT.netY / 2 : COURT.netY + COURT.netY / 2 }
  }

  if (formation === 'side-by-side') {
    const x = left ? sl + (sr - sl) * 0.28 : sl + (sr - sl) * 0.72
    const y = near ? 3.55 : 9.85
    return { x, y }
  }

  const front = (near && left) || (!near && left)
  if (front) {
    return { x: midX, y: near ? 5.15 : 8.25 }
  }
  return { x: midX, y: near ? 2.35 : 11.05 }
}

export function doublesCourtCorners(): [Point, Point, Point, Point] {
  return [
    { x: 0, y: COURT.length },
    { x: COURT.doublesWidth, y: COURT.length },
    { x: COURT.doublesWidth, y: 0 },
    { x: 0, y: 0 },
  ]
}

export function activePlayers(format: CourtFormat): PlayerId[] {
  return format === 'singles'
    ? ['near-left', 'far-left']
    : ['near-left', 'near-right', 'far-left', 'far-right']
}

export function distance(a: Point, b: Point): number {
  const dx = a.x - b.x
  const dy = a.y - b.y
  return Math.hypot(dx, dy)
}

export function clampToCourt(p: Point): Point {
  return {
    x: Math.min(COURT.doublesWidth, Math.max(0, p.x)),
    y: Math.min(COURT.length, Math.max(0, p.y)),
  }
}
