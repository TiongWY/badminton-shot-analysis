import { useEffect, useRef } from 'react'
import type { CourtFormat, HeatmapFilter, MatchSession, PlayerId, Point } from '../types'
import { interpolateDemoFrame } from '../lib/demo/interpolate'
import {
  drawHeatmapOverlay,
  drawMovementTrails,
  drawPlayers,
  drawTopDownCourt,
  drawTrajectories,
} from '../lib/draw'
import { filterLandings, gaussianHeatmap, coverageHeatmap } from '../lib/heatmap'
import { courtToCanvas } from '../lib/demo/interpolate'

interface Props {
  session: MatchSession
  time: number
  format: CourtFormat
  showHeatmap: boolean
  heatmapFilter: HeatmapFilter
  showMovement: boolean
  showCoverage: boolean
  highlightShotId?: string
  livePlayers?: Array<{ id: PlayerId; court: Point }>
  liveShuttle?: Point | null
  tagging: boolean
  tagPoints: Point[]
  onCourtClick?: (court: Point) => void
}

export function CourtBoard({
  session,
  time,
  format,
  showHeatmap,
  heatmapFilter,
  showMovement,
  showCoverage,
  highlightShotId,
  livePlayers,
  liveShuttle,
  tagging,
  tagPoints,
  onCourtClick,
}: Props) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const rect = canvas.getBoundingClientRect()
    const width = Math.max(rect.width, 240)
    const height = Math.max(rect.height, Math.round(width * 1.15))
    const dpr = window.devicePixelRatio || 1
    canvas.width = Math.round(width * dpr)
    canvas.height = Math.round(height * dpr)
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)

    drawTopDownCourt(ctx, width, height, format)

    if (showCoverage) {
      const samples = Object.values(session.tracks).flatMap((t) => t?.samples ?? [])
      drawHeatmapOverlay(ctx, width, height, coverageHeatmap(samples, 12, 22, format))
    }
    if (showHeatmap) {
      const landings = filterLandings(session.shots, heatmapFilter)
      drawHeatmapOverlay(ctx, width, height, gaussianHeatmap(landings, 12, 22, format))
    }
    if (showMovement) {
      drawMovementTrails(
        ctx,
        width,
        height,
        (Object.keys(session.tracks) as PlayerId[]).map((id) => ({
          id,
          samples: session.tracks[id]?.samples ?? [],
        })),
      )
    }

    const visibleShots = highlightShotId
      ? session.shots
      : session.shots.filter((s) => s.t <= time + 0.05)
    drawTrajectories(ctx, width, height, visibleShots.length ? visibleShots : session.shots, highlightShotId)

    const frame = interpolateDemoFrame(session, time)
    const players = livePlayers && livePlayers.length > 0 ? livePlayers : frame.players
    drawPlayers(ctx, width, height, players)

    const shuttle = liveShuttle ?? frame.shuttle
    if (shuttle) {
      const c = courtToCanvas(shuttle, width, height)
      ctx.fillStyle = '#ffffff'
      ctx.beginPath()
      ctx.arc(c.x, c.y, 4.5, 0, Math.PI * 2)
      ctx.fill()
    }

    tagPoints.forEach((p, i) => {
      const c = courtToCanvas(p, width, height)
      ctx.fillStyle = i === 0 ? '#f7e27a' : '#ff6b6b'
      ctx.beginPath()
      ctx.arc(c.x, c.y, 6, 0, Math.PI * 2)
      ctx.fill()
    })
  }, [
    session,
    time,
    format,
    showHeatmap,
    heatmapFilter,
    showMovement,
    showCoverage,
    highlightShotId,
    livePlayers,
    liveShuttle,
    tagPoints,
  ])

  return (
    <canvas
      ref={canvasRef}
      data-testid="court-canvas"
      className={`court-canvas ${tagging ? 'tagging' : ''}`}
      onClick={(event) => {
        if (!onCourtClick) return
        const canvas = canvasRef.current
        if (!canvas) return
        const rect = canvas.getBoundingClientRect()
        const x = event.clientX - rect.left
        const y = event.clientY - rect.top
        const pad = 18
        const innerW = rect.width - pad * 2
        const innerH = rect.height - pad * 2
        onCourtClick({
          x: ((x - pad) / innerW) * 6.1,
          y: ((y - pad) / innerH) * 13.4,
        })
      }}
    />
  )
}

