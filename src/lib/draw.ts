import type { CourtFormat, PlayerId, Point, Shot } from '../types'
import { SHOT_COLORS } from '../types'
import { COURT, playableSidelines } from './court'
import { courtToCanvas } from './demo/interpolate'
import {
  applyHomography,
  computeHomography,
  invertHomography,
  type Mat3,
} from './homography'

export function calibrationHomography(corners: [Point, Point, Point, Point]): Mat3 {
  return computeHomography(corners, [
    { x: 0, y: COURT.length },
    { x: COURT.doublesWidth, y: COURT.length },
    { x: COURT.doublesWidth, y: 0 },
    { x: 0, y: 0 },
  ])
}

export function invertCalibration(corners: [Point, Point, Point, Point]): Mat3 {
  return invertHomography(calibrationHomography(corners))
}

export function drawTopDownCourt(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  format: CourtFormat,
): void {
  ctx.clearRect(0, 0, width, height)
  ctx.fillStyle = '#0f3d28'
  ctx.fillRect(0, 0, width, height)

  const tl = courtToCanvas({ x: 0, y: 0 }, width, height)
  const br = courtToCanvas({ x: COURT.doublesWidth, y: COURT.length }, width, height)
  ctx.fillStyle = '#1b6b3c'
  ctx.fillRect(tl.x, tl.y, br.x - tl.x, br.y - tl.y)

  ctx.strokeStyle = '#f4f7f2'
  ctx.lineWidth = 2
  strokeCourtLine(ctx, width, height, { x: 0, y: 0 }, { x: COURT.doublesWidth, y: 0 })
  strokeCourtLine(ctx, width, height, { x: 0, y: COURT.length }, { x: COURT.doublesWidth, y: COURT.length })
  strokeCourtLine(ctx, width, height, { x: 0, y: 0 }, { x: 0, y: COURT.length })
  strokeCourtLine(ctx, width, height, { x: COURT.doublesWidth, y: 0 }, { x: COURT.doublesWidth, y: COURT.length })

  const singles = playableSidelines('singles')
  ctx.strokeStyle = format === 'singles' ? '#f7e27a' : 'rgba(244,247,242,0.55)'
  strokeCourtLine(ctx, width, height, { x: singles.left, y: 0 }, { x: singles.left, y: COURT.length })
  strokeCourtLine(ctx, width, height, { x: singles.right, y: 0 }, { x: singles.right, y: COURT.length })

  ctx.strokeStyle = '#f4f7f2'
  const shortNear = COURT.netY - COURT.shortServiceFromNet
  const shortFar = COURT.netY + COURT.shortServiceFromNet
  strokeCourtLine(ctx, width, height, { x: 0, y: shortNear }, { x: COURT.doublesWidth, y: shortNear })
  strokeCourtLine(ctx, width, height, { x: 0, y: shortFar }, { x: COURT.doublesWidth, y: shortFar })
  const longNear = COURT.doublesLongServiceFromBack
  const longFar = COURT.length - COURT.doublesLongServiceFromBack
  strokeCourtLine(ctx, width, height, { x: 0, y: longNear }, { x: COURT.doublesWidth, y: longNear })
  strokeCourtLine(ctx, width, height, { x: 0, y: longFar }, { x: COURT.doublesWidth, y: longFar })
  strokeCourtLine(ctx, width, height, { x: COURT.doublesWidth / 2, y: 0 }, { x: COURT.doublesWidth / 2, y: shortNear })
  strokeCourtLine(ctx, width, height, { x: COURT.doublesWidth / 2, y: shortFar }, { x: COURT.doublesWidth / 2, y: COURT.length })

  ctx.strokeStyle = '#dbe7ff'
  ctx.lineWidth = 3
  strokeCourtLine(ctx, width, height, { x: 0, y: COURT.netY }, { x: COURT.doublesWidth, y: COURT.netY })

  if (format === 'singles') {
    ctx.fillStyle = 'rgba(8, 16, 28, 0.28)'
    const left = courtToCanvas({ x: 0, y: 0 }, width, height)
    const inner = courtToCanvas({ x: singles.left, y: COURT.length }, width, height)
    ctx.fillRect(left.x, left.y, inner.x - left.x, inner.y - left.y)
    const rightInner = courtToCanvas({ x: singles.right, y: 0 }, width, height)
    const right = courtToCanvas({ x: COURT.doublesWidth, y: COURT.length }, width, height)
    ctx.fillRect(rightInner.x, rightInner.y, right.x - rightInner.x, right.y - rightInner.y)
  }
}

export function drawTrajectories(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  shots: Shot[],
  highlightId?: string,
): void {
  for (const shot of shots) {
    const color = SHOT_COLORS[shot.type]
    ctx.strokeStyle = color
    ctx.globalAlpha = highlightId && shot.id !== highlightId ? 0.28 : 0.9
    ctx.lineWidth = highlightId === shot.id ? 3 : 1.8
    ctx.beginPath()
    // Draw a clean origin→landing stroke. Dense noisy sample polylines make the
    // 2D court unreadable even with only a handful of detected shots.
    const origin = courtToCanvas(shot.origin, width, height)
    const land = courtToCanvas(shot.landing, width, height)
    ctx.moveTo(origin.x, origin.y)
    ctx.lineTo(land.x, land.y)
    ctx.stroke()
    ctx.fillStyle = color
    ctx.beginPath()
    ctx.arc(land.x, land.y, 3.2, 0, Math.PI * 2)
    ctx.fill()
    ctx.beginPath()
    ctx.arc(origin.x, origin.y, 2.4, 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.globalAlpha = 1
}

export function drawHeatmapOverlay(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  grid: number[][],
): void {
  const rows = grid.length
  const cols = grid[0]?.length ?? 0
  if (rows === 0 || cols === 0) return
  let max = 0.0001
  for (const row of grid) for (const v of row) max = Math.max(max, v)
  const tl = courtToCanvas({ x: 0, y: 0 }, width, height)
  const br = courtToCanvas({ x: COURT.doublesWidth, y: COURT.length }, width, height)
  const cw = (br.x - tl.x) / cols
  const ch = (br.y - tl.y) / rows
  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      const v = grid[r]![c]! / max
      if (v <= 0.04) continue
      ctx.fillStyle = heatColor(v)
      ctx.fillRect(tl.x + c * cw, tl.y + r * ch, cw + 0.5, ch + 0.5)
    }
  }
}

export function drawPlayers(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  players: Array<{ id: PlayerId; court: Point }>,
): void {
  for (const player of players) {
    const c = courtToCanvas(player.court, width, height)
    ctx.fillStyle = player.id.startsWith('near') ? '#4fd1c5' : '#f6ad55'
    ctx.beginPath()
    ctx.arc(c.x, c.y, 7, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = '#081018'
    ctx.font = '10px sans-serif'
    ctx.textAlign = 'center'
    ctx.fillText(player.id.startsWith('near') ? '近' : '遠', c.x, c.y + 3)
  }
}

export function drawMovementTrails(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  tracks: Array<{ id: PlayerId; samples: Point[] }>,
): void {
  for (const track of tracks) {
    ctx.strokeStyle = track.id.startsWith('near') ? 'rgba(79,209,197,0.7)' : 'rgba(246,173,85,0.7)'
    ctx.lineWidth = 1.5
    ctx.beginPath()
    track.samples.forEach((p, i) => {
      const c = courtToCanvas(p, width, height)
      if (i === 0) ctx.moveTo(c.x, c.y)
      else ctx.lineTo(c.x, c.y)
    })
    ctx.stroke()
  }
}

export function drawPerspectiveCourt(
  ctx: CanvasRenderingContext2D,
  inverse: Mat3,
  format: CourtFormat,
): void {
  const map = (p: Point) => applyHomography(inverse, p)
  const line = (a: Point, b: Point, color = '#f4f7f2', width = 2) => {
    const pa = map(a)
    const pb = map(b)
    ctx.strokeStyle = color
    ctx.lineWidth = width
    ctx.beginPath()
    ctx.moveTo(pa.x, pa.y)
    ctx.lineTo(pb.x, pb.y)
    ctx.stroke()
  }
  line({ x: 0, y: 0 }, { x: COURT.doublesWidth, y: 0 })
  line({ x: 0, y: COURT.length }, { x: COURT.doublesWidth, y: COURT.length })
  line({ x: 0, y: 0 }, { x: 0, y: COURT.length })
  line({ x: COURT.doublesWidth, y: 0 }, { x: COURT.doublesWidth, y: COURT.length })
  const singles = playableSidelines('singles')
  const sideColor = format === 'singles' ? '#f7e27a' : 'rgba(244,247,242,0.6)'
  line({ x: singles.left, y: 0 }, { x: singles.left, y: COURT.length }, sideColor)
  line({ x: singles.right, y: 0 }, { x: singles.right, y: COURT.length }, sideColor)
  line({ x: 0, y: COURT.netY }, { x: COURT.doublesWidth, y: COURT.netY }, '#dbe7ff', 3)
}

function strokeCourtLine(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  a: Point,
  b: Point,
): void {
  const pa = courtToCanvas(a, width, height)
  const pb = courtToCanvas(b, width, height)
  ctx.beginPath()
  ctx.moveTo(pa.x, pa.y)
  ctx.lineTo(pb.x, pb.y)
  ctx.stroke()
}

function heatColor(v: number): string {
  const r = Math.round(40 + 215 * v)
  const g = Math.round(180 - 120 * v)
  const b = Math.round(70 - 40 * v)
  return `rgba(${r},${g},${b},${0.18 + v * 0.55})`
}
