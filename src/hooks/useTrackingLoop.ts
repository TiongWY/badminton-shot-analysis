import { useEffect, useRef, useState } from 'react'
import type { Calibration, CourtFormat, PlayerId, TrackingSnapshot } from '../types'
import { applyHomography, computeHomography } from '../lib/homography'
import { doublesCourtCorners, activePlayers } from '../lib/court'
import type { TrackRequest, TrackResponse } from '../workers/tracking.worker'
import { detectShotsFromTrack, type ShuttleSample } from '../lib/tracking/shotDetector'
import type { Shot } from '../types'

const PROC_W = 160
const PROC_H = 90

export function useTrackingLoop(options: {
  enabled: boolean
  source: CanvasImageSource | null
  sourceWidth: number
  sourceHeight: number
  calibration: Calibration
  format: CourtFormat
  rallyId: string
}) {
  const [snapshot, setSnapshot] = useState<TrackingSnapshot>({
    shuttle: null,
    shuttleConfidence: 0,
    players: [],
    fps: 0,
  })
  const [autoShots, setAutoShots] = useState<Shot[]>([])
  const samplesRef = useRef<ShuttleSample[]>([])
  const workerRef = useRef<Worker | null>(null)
  const reqId = useRef(0)
  const lastTs = useRef(0)
  const frames = useRef(0)
  const fpsRef = useRef(0)

  useEffect(() => {
    const worker = new Worker(new URL('../workers/tracking.worker.ts', import.meta.url), {
      type: 'module',
    })
    workerRef.current = worker
    return () => {
      worker.terminate()
      workerRef.current = null
    }
  }, [])

  useEffect(() => {
    if (!options.enabled || !options.source || options.sourceWidth < 8) return
    let raf = 0
    let alive = true
    const canvas = document.createElement('canvas')
    canvas.width = PROC_W
    canvas.height = PROC_H
    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    if (!ctx) return

      const pixelCorners = options.calibration.imageCorners.map((c) => ({
        x: c.x * options.sourceWidth,
        y: c.y * options.sourceHeight,
      })) as typeof options.calibration.imageCorners
      const homography = computeHomography(pixelCorners, doublesCourtCorners())

    const onMessage = (event: MessageEvent<TrackResponse>) => {
      if (!alive) return
      const { shuttle, players, confidence } = event.data
      const scaleX = options.sourceWidth / PROC_W
      const scaleY = options.sourceHeight / PROC_H
      let shuttleCourt = null as TrackingSnapshot['shuttle']
      if (shuttle) {
        const image = { x: shuttle.x * scaleX, y: shuttle.y * scaleY }
        try {
          shuttleCourt = applyHomography(homography, image)
        } catch {
          shuttleCourt = null
        }
        if (shuttleCourt) {
          samplesRef.current.push({
            t: performance.now() / 1000,
            court: shuttleCourt,
            confidence,
          })
          if (samplesRef.current.length > 240) samplesRef.current.shift()
        }
      }

      const ids = activePlayers(options.format)
      const mappedPlayers = players.slice(0, ids.length).map((p, i) => ({
        id: ids[i] as PlayerId,
        image: { x: p.x * scaleX, y: p.y * scaleY },
        confidence: Math.min(0.9, 0.4 + p.area / 80),
      }))

      frames.current += 1
      const now = performance.now()
      if (now - lastTs.current >= 500) {
        fpsRef.current = Math.round((frames.current * 1000) / (now - lastTs.current))
        frames.current = 0
        lastTs.current = now
      }
      const fps = fpsRef.current

      setSnapshot({
        shuttle: shuttleCourt,
        shuttleConfidence: confidence,
        players: mappedPlayers,
        fps,
      })

      if (samplesRef.current.length > 18 && samplesRef.current.length % 12 === 0) {
        setAutoShots(detectShotsFromTrack(samplesRef.current, options.format, options.rallyId))
      }
    }

    workerRef.current?.addEventListener('message', onMessage)

    const tick = () => {
      if (!alive || !options.source) return
      try {
        ctx.drawImage(options.source, 0, 0, PROC_W, PROC_H)
        const image = ctx.getImageData(0, 0, PROC_W, PROC_H)
        const buffer = image.data.buffer.slice(0)
        const payload: TrackRequest = {
          id: ++reqId.current,
          width: PROC_W,
          height: PROC_H,
          buffer,
        }
        workerRef.current?.postMessage(payload, [buffer])
      } catch {
        // Source may not be ready yet.
      }
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)

    return () => {
      alive = false
      cancelAnimationFrame(raf)
      workerRef.current?.removeEventListener('message', onMessage)
    }
  }, [
    options.enabled,
    options.source,
    options.sourceWidth,
    options.sourceHeight,
    options.calibration,
    options.format,
    options.rallyId,
  ])

  return { snapshot, autoShots, samplesRef }
}
