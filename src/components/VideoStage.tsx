import {
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type RefObject,
} from 'react'
import type { Calibration, CourtFormat, MatchSession, Point } from '../types'
import { interpolateDemoFrame } from '../lib/demo/interpolate'
import { applyHomography, computeHomography } from '../lib/homography'
import { drawPerspectiveCourt, invertCalibration } from '../lib/draw'
import { doublesCourtCorners } from '../lib/court'
import { BroadcastOverlay } from './BroadcastOverlay'

interface Props {
  mode: 'demo' | 'camera' | 'upload'
  session: MatchSession
  time: number
  format: CourtFormat
  calibration: Calibration
  calibrating: boolean
  cameraVideoRef: RefObject<HTMLVideoElement | null>
  uploadVideoRef: RefObject<HTMLVideoElement | null>
  uploadUrl: string | null
  cameraError: string | null
  trackingConfidence: number
  showBroadcast: boolean
  durationSec?: number
  onCornersChange: (corners: Calibration['imageCorners']) => void
  onStageClick?: (image: Point, court: Point | null) => void
}

export function VideoStage({
  mode,
  session,
  time,
  format,
  calibration,
  calibrating,
  cameraVideoRef,
  uploadVideoRef,
  uploadUrl,
  cameraError,
  trackingConfidence,
  showBroadcast,
  durationSec,
  onCornersChange,
  onStageClick,
}: Props) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const overlayCanvasRef = useRef<HTMLCanvasElement | null>(null)
  const wrapRef = useRef<HTMLDivElement | null>(null)
  const [dragIndex, setDragIndex] = useState<number | null>(null)
  const [size, setSize] = useState({ w: 960, h: 540 })

  useEffect(() => {
    const wrap = wrapRef.current
    if (!wrap) return
    const update = () => {
      const w = wrap.clientWidth
      const h = Math.round((w * 9) / 16)
      setSize({ w, h })
    }
    update()
    const obs = new ResizeObserver(update)
    obs.observe(wrap)
    return () => obs.disconnect()
  }, [])

  useEffect(() => {
    if (mode !== 'demo') return
    const canvas = canvasRef.current
    if (!canvas) return
    const dpr = window.devicePixelRatio || 1
    canvas.width = Math.round(size.w * dpr)
    canvas.height = Math.round(size.h * dpr)
    canvas.style.width = `${size.w}px`
    canvas.style.height = `${size.h}px`
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    drawDemoFeed(ctx, size.w, size.h, session, time, format, calibration)
  }, [mode, session, time, format, calibration, size])

  useEffect(() => {
    if (mode === 'demo') return
    const canvas = overlayCanvasRef.current
    if (!canvas) return
    const dpr = window.devicePixelRatio || 1
    canvas.width = Math.round(size.w * dpr)
    canvas.height = Math.round(size.h * dpr)
    canvas.style.width = `${size.w}px`
    canvas.style.height = `${size.h}px`
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.clearRect(0, 0, size.w, size.h)
    try {
      const corners = toPixels(calibration.imageCorners, size.w, size.h)
      drawPerspectiveCourt(ctx, invertCalibration(corners), format)
    } catch {
      // Degenerate handles are ignored until the user drags them apart.
    }
  }, [mode, format, calibration, size])

  const pixelCorners = toPixels(calibration.imageCorners, size.w, size.h)

  const pointerToStage = (event: ReactPointerEvent<HTMLElement>) => {
    const wrap = wrapRef.current
    if (!wrap) return null
    const rect = wrap.getBoundingClientRect()
    return {
      x: ((event.clientX - rect.left) / rect.width) * size.w,
      y: ((event.clientY - rect.top) / rect.height) * size.h,
    }
  }

  const handlePointer = (event: ReactPointerEvent<HTMLDivElement>) => {
    const pt = pointerToStage(event)
    if (!pt) return
    if (dragIndex !== null) {
      const nextPx = pixelCorners.map((p, i) => (i === dragIndex ? pt : p)) as Calibration['imageCorners']
      onCornersChange(toNormalized(nextPx, size.w, size.h))
      return
    }
    if (!onStageClick) return
    let court: Point | null = null
    try {
      const H = computeHomography(pixelCorners, doublesCourtCorners())
      court = applyHomography(H, pt)
    } catch {
      court = null
    }
    onStageClick(pt, court)
  }

  return (
    <div className="video-stage" data-testid="video-stage" ref={wrapRef}>
      {mode === 'demo' && <canvas ref={canvasRef} className="feed-canvas" data-testid="demo-feed" />}
      {mode === 'camera' && (
        <video ref={cameraVideoRef} className="feed-video" playsInline muted autoPlay data-testid="camera-video" />
      )}
      {mode === 'upload' && (
        <video
          ref={uploadVideoRef}
          className="feed-video"
          src={uploadUrl ?? undefined}
          playsInline
          data-testid="upload-video"
        />
      )}
      {mode === 'camera' && cameraError && (
        <div className="stage-fallback" data-testid="camera-error">
          <p>{cameraError}</p>
        </div>
      )}
      {mode !== 'demo' && <canvas ref={overlayCanvasRef} className="feed-canvas court-overlay" />}
      {mode === 'upload' && !uploadUrl && (
        <div className="stage-fallback">
          <p>請上傳 MP4 / WebM / MOV 比賽或訓練影片，系統會在瀏覽器內進行追蹤。</p>
        </div>
      )}
      <div
        className="stage-overlay"
        onPointerDown={handlePointer}
        onPointerMove={(e) => {
          if (dragIndex !== null) handlePointer(e)
        }}
        onPointerUp={() => setDragIndex(null)}
      >
        {calibrating &&
          pixelCorners.map((corner, index) => (
            <button
              key={index}
              type="button"
              className="calib-handle active"
              data-testid={`calibration-handle-${index}`}
              style={{
                left: `${(corner.x / size.w) * 100}%`,
                top: `${(corner.y / size.h) * 100}%`,
              }}
              onPointerDown={(e) => {
                e.stopPropagation()
                setDragIndex(index)
              }}
              aria-label={`校正點 ${index + 1}`}
            />
          ))}
      </div>
      <BroadcastOverlay
        session={session}
        time={time}
        visible={showBroadcast}
        durationSec={durationSec}
      />
      <div
        className={`confidence-chip ${showBroadcast ? 'with-broadcast' : ''}`}
        data-testid="tracking-confidence"
      >
        追蹤信心 {(trackingConfidence * 100).toFixed(0)}%
      </div>
    </div>
  )
}

function drawDemoFeed(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  session: MatchSession,
  time: number,
  format: CourtFormat,
  calibration: Calibration,
): void {
  const g = ctx.createLinearGradient(0, 0, 0, height)
  g.addColorStop(0, '#102033')
  g.addColorStop(1, '#0b1a14')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, width, height)

  const corners = toPixels(calibration.imageCorners, width, height)
  let inverse
  try {
    inverse = invertCalibration(corners)
  } catch {
    return
  }

  ctx.beginPath()
  corners.forEach((c, i) => {
    if (i === 0) ctx.moveTo(c.x, c.y)
    else ctx.lineTo(c.x, c.y)
  })
  ctx.closePath()
  ctx.fillStyle = '#1b6b3c'
  ctx.fill()
  drawPerspectiveCourt(ctx, inverse, format)

  const frame = interpolateDemoFrame(session, time)
  for (const player of frame.players) {
    const img = applyHomography(inverse, player.court)
    ctx.fillStyle = player.id.startsWith('near') ? '#4fd1c5' : '#f6ad55'
    ctx.beginPath()
    ctx.ellipse(img.x, img.y, 10, 16, 0, 0, Math.PI * 2)
    ctx.fill()
  }
  if (frame.shuttle) {
    const img = applyHomography(inverse, frame.shuttle)
    const lift = frame.shuttleHeight * 18
    ctx.fillStyle = '#ffffff'
    ctx.beginPath()
    ctx.arc(img.x, img.y - lift, 5, 0, Math.PI * 2)
    ctx.fill()
  }
}

function toPixels(corners: Calibration['imageCorners'], width: number, height: number): Calibration['imageCorners'] {
  return corners.map((c) => ({ x: c.x * width, y: c.y * height })) as Calibration['imageCorners']
}

function toNormalized(corners: Calibration['imageCorners'], width: number, height: number): Calibration['imageCorners'] {
  return corners.map((c) => ({ x: c.x / width, y: c.y / height })) as Calibration['imageCorners']
}
