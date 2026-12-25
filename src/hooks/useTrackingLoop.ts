import { useEffect, useRef, useState } from 'react'
import type { Calibration, CourtFormat, PlayerId, Point, Rally, TimedPoint, TrackingSnapshot } from '../types'
import { applyHomography, computeHomography } from '../lib/homography'
import { doublesCourtCorners, activePlayers, isInBounds } from '../lib/court'
import type { TrackRequest, TrackResponse } from '../workers/tracking.worker'
import { detectShotsFromTrack, type ShuttleSample } from '../lib/tracking/shotDetector'
import type { Shot } from '../types'
import { filterShotsWithinDuration } from '../lib/trajectoryView'

const PROC_W = 160
const PROC_H = 90
const RALLY_GAP_SEC = 2.4
const MAX_PLAYER_STEP_M = 1.35

export interface PlayerTrackUpdate {
  playerId: PlayerId
  sample: TimedPoint
}

export function useTrackingLoop(options: {
  enabled: boolean
  source: CanvasImageSource | null
  sourceWidth: number
  sourceHeight: number
  calibration: Calibration
  format: CourtFormat
  /** Media timeline clock in seconds (video.currentTime / demo clock). */
  mediaTime: number
  /** Clip duration; used to reject impossible shot timestamps. */
  durationSec: number
  /** When false, samples and auto-shots are not produced. */
  calibrated: boolean
}) {
  const [snapshot, setSnapshot] = useState<TrackingSnapshot>({
    shuttle: null,
    shuttleConfidence: 0,
    players: [],
    fps: 0,
  })
  const [autoShots, setAutoShots] = useState<Shot[]>([])
  const [playerUpdates, setPlayerUpdates] = useState<PlayerTrackUpdate[]>([])
  const [rallyId, setRallyId] = useState('live-rally-1')
  const samplesRef = useRef<ShuttleSample[]>([])
  const workerRef = useRef<Worker | null>(null)
  const reqId = useRef(0)
  const lastTs = useRef(0)
  const frames = useRef(0)
  const fpsRef = useRef(0)
  const lastShuttleMediaT = useRef<number | null>(null)
  const lastCommittedShotT = useRef(-1)
  const rallyIndex = useRef(1)
  const mediaTimeRef = useRef(options.mediaTime)
  const lastPlayerCourt = useRef<Partial<Record<PlayerId, Point>>>({})

  useEffect(() => {
    mediaTimeRef.current = options.mediaTime
  }, [options.mediaTime])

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
    samplesRef.current = []
    setAutoShots([])
    setPlayerUpdates([])
    lastShuttleMediaT.current = null
    lastCommittedShotT.current = -1
    lastPlayerCourt.current = {}
    rallyIndex.current = 1
    setRallyId('live-rally-1')
  }, [options.calibrated, options.format, options.calibration])

  useEffect(() => {
    if (!options.enabled || !options.source || options.sourceWidth < 8 || !options.calibrated) return
    let raf = 0
    let alive = true
    const canvas = document.createElement('canvas')
    canvas.width = PROC_W
    canvas.height = PROC_H
    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    if (!ctx) return

    let homography: ReturnType<typeof computeHomography>
    let courtMask: Array<{ x: number; y: number }>
    try {
      const pixelCorners = options.calibration.imageCorners.map((c) => ({
        x: c.x * options.sourceWidth,
        y: c.y * options.sourceHeight,
      })) as typeof options.calibration.imageCorners
      homography = computeHomography(pixelCorners, doublesCourtCorners())
      // Expand the image-space search region upward so aerial shuttle pixels
      // above the painted court floor are still considered.
      const floor = options.calibration.imageCorners.map((c) => ({
        x: c.x * PROC_W,
        y: c.y * PROC_H,
      }))
      const minY = Math.min(...floor.map((p) => p.y))
      const maxY = Math.max(...floor.map((p) => p.y))
      const lift = Math.max(8, (maxY - minY) * 0.35)
      courtMask = [
        { x: Math.max(0, floor[0]!.x - 6), y: Math.min(PROC_H - 1, floor[0]!.y + 4) },
        { x: Math.min(PROC_W - 1, floor[1]!.x + 6), y: Math.min(PROC_H - 1, floor[1]!.y + 4) },
        { x: Math.min(PROC_W - 1, floor[2]!.x + 10), y: Math.max(0, floor[2]!.y - lift) },
        { x: Math.max(0, floor[3]!.x - 10), y: Math.max(0, floor[3]!.y - lift) },
      ]
    } catch {
      return
    }

    const onMessage = (event: MessageEvent<TrackResponse>) => {
      if (!alive) return
      const { shuttle, players, confidence, isPlay } = event.data
      const mediaT = mediaTimeRef.current
      const scaleX = options.sourceWidth / PROC_W
      const scaleY = options.sourceHeight / PROC_H
      let shuttleCourt = null as TrackingSnapshot['shuttle']

      if (!isPlay) {
        samplesRef.current = []
        setSnapshot((prev) => ({
          ...prev,
          shuttle: null,
          shuttleConfidence: 0,
          players: [],
          fps: fpsRef.current,
        }))
        return
      }

      if (shuttle) {
        const image = { x: shuttle.x * scaleX, y: shuttle.y * scaleY }
        try {
          shuttleCourt = applyHomography(homography, image)
        } catch {
          shuttleCourt = null
        }
        if (shuttleCourt && isInBounds(shuttleCourt, options.format, 1.0) && confidence >= 0.3) {
          const last = lastShuttleMediaT.current
          if (last != null && mediaT - last > RALLY_GAP_SEC) {
            rallyIndex.current += 1
            setRallyId(`live-rally-${rallyIndex.current}`)
            samplesRef.current = []
            lastCommittedShotT.current = -1
          }
          lastShuttleMediaT.current = mediaT
          const prevSample = samplesRef.current[samplesRef.current.length - 1]
          // Avoid stuffing near-duplicate samples that inflate false shot segments.
          if (!prevSample || mediaT - prevSample.t >= 0.04) {
            samplesRef.current.push({
              t: mediaT,
              court: shuttleCourt,
              confidence,
            })
            if (samplesRef.current.length > 120) samplesRef.current.shift()
          }
        } else {
          shuttleCourt = null
        }
      }

      const ids = activePlayers(options.format)
      const mappedPlayers = players.slice(0, ids.length).map((p, i) => {
        const image = { x: p.x * scaleX, y: p.y * scaleY }
        let court: Point | null = null
        try {
          court = applyHomography(homography, image)
        } catch {
          court = null
        }
        return {
          id: ids[i] as PlayerId,
          image,
          court,
          confidence: Math.min(0.9, 0.4 + p.area / 80),
        }
      })

      const trackBatch: PlayerTrackUpdate[] = []
      for (const player of mappedPlayers) {
        if (!player.court || !isInBounds(player.court, options.format, 0.9)) continue
        const prev = lastPlayerCourt.current[player.id]
        if (prev) {
          const step = Math.hypot(player.court.x - prev.x, player.court.y - prev.y)
          if (step > MAX_PLAYER_STEP_M) continue
          if (step < 0.05) continue
        }
        lastPlayerCourt.current[player.id] = player.court
        trackBatch.push({
          playerId: player.id,
          sample: { t: mediaT, x: player.court.x, y: player.court.y },
        })
      }
      if (trackBatch.length > 0) setPlayerUpdates(trackBatch)

      frames.current += 1
      const now = performance.now()
      if (now - lastTs.current >= 500) {
        fpsRef.current = Math.round((frames.current * 1000) / (now - lastTs.current))
        frames.current = 0
        lastTs.current = now
      }

      setSnapshot({
        shuttle: shuttleCourt,
        shuttleConfidence: confidence,
        players: mappedPlayers.map(({ id, image, confidence: c }) => ({
          id,
          image,
          confidence: c,
        })),
        fps: fpsRef.current,
      })

      if (samplesRef.current.length > 20 && samplesRef.current.length % 15 === 0) {
        const fresh = samplesRef.current.filter((s) => s.t > lastCommittedShotT.current + 0.05)
        const detected = filterShotsWithinDuration(
          detectShotsFromTrack(fresh, options.format, `live-rally-${rallyIndex.current}`),
          options.durationSec,
        )
        if (detected.length > 0) {
          const newest = detected[detected.length - 1]!
          lastCommittedShotT.current = Math.max(lastCommittedShotT.current, newest.t)
          setAutoShots(detected)
        }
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
          courtMask,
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
    options.calibrated,
    options.durationSec,
  ])

  return { snapshot, autoShots, playerUpdates, samplesRef, rallyId }
}

export function emptyLiveRally(index = 1): Rally {
  return {
    id: `live-rally-${index}`,
    index,
    shotIds: [],
    winner: null,
    pointLossCause: 'unknown',
    startT: 0,
    endT: 0,
  }
}

export function mergePlayerTrackUpdates(
  tracks: Partial<Record<PlayerId, { playerId: PlayerId; samples: TimedPoint[] }>>,
  updates: PlayerTrackUpdate[],
  maxSamples = 240,
): Partial<Record<PlayerId, { playerId: PlayerId; samples: TimedPoint[] }>> {
  if (updates.length === 0) return tracks
  const next = { ...tracks }
  for (const update of updates) {
    const existing = next[update.playerId]?.samples ?? []
    const last = existing[existing.length - 1]
    if (last && Math.abs(last.t - update.sample.t) < 0.08) {
      const samples = existing.slice(0, -1).concat(update.sample)
      next[update.playerId] = { playerId: update.playerId, samples: samples.slice(-maxSamples) }
    } else {
      const samples = existing.concat(update.sample).slice(-maxSamples)
      next[update.playerId] = { playerId: update.playerId, samples }
    }
  }
  return next
}
