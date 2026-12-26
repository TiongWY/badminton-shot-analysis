/// <reference lib="webworker" />
import { createTrackerState, trackFrame, toGrayscale } from '../lib/tracking/blobTracker'
import { assessPlayScene } from '../lib/tracking/playScene'

const state = createTrackerState()

export interface TrackRequest {
  id: number
  width: number
  height: number
  buffer: ArrayBuffer
  /** Court polygon in processing-resolution pixels (optional). */
  courtMask?: Array<{ x: number; y: number }> | null
}

export interface TrackResponse {
  id: number
  shuttle: { x: number; y: number } | null
  players: Array<{ x: number; y: number; area: number }>
  confidence: number
  isPlay: boolean
  greenRatio: number
}

self.onmessage = (event: MessageEvent<TrackRequest>) => {
  const { id, width, height, buffer, courtMask } = event.data
  const rgba = new Uint8ClampedArray(buffer)
  const scene = assessPlayScene(rgba, width, height, state.prevGray)

  if (!scene.isPlay) {
    // Keep grayscale history so the next play frame has a valid motion baseline.
    state.prevGray = toGrayscale(rgba, width, height)
    state.lastShuttle = null
    const response: TrackResponse = {
      id,
      shuttle: null,
      players: [],
      confidence: 0,
      isPlay: false,
      greenRatio: scene.greenRatio,
    }
    self.postMessage(response)
    return
  }

  const result = trackFrame(state, rgba, width, height, { courtMask: courtMask ?? null })
  const response: TrackResponse = {
    id,
    shuttle: result.shuttle ? { x: result.shuttle.x, y: result.shuttle.y } : null,
    players: result.players.map((p) => ({ x: p.x, y: p.y, area: p.area })),
    confidence: result.confidence,
    isPlay: true,
    greenRatio: scene.greenRatio,
  }
  self.postMessage(response)
}
