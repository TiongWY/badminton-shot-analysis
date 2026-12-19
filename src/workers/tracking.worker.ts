/// <reference lib="webworker" />
import { createTrackerState, trackFrame } from '../lib/tracking/blobTracker'

const state = createTrackerState()

export interface TrackRequest {
  id: number
  width: number
  height: number
  buffer: ArrayBuffer
}

export interface TrackResponse {
  id: number
  shuttle: { x: number; y: number } | null
  players: Array<{ x: number; y: number; area: number }>
  confidence: number
}

self.onmessage = (event: MessageEvent<TrackRequest>) => {
  const { id, width, height, buffer } = event.data
  const rgba = new Uint8ClampedArray(buffer)
  const result = trackFrame(state, rgba, width, height)
  const response: TrackResponse = {
    id,
    shuttle: result.shuttle ? { x: result.shuttle.x, y: result.shuttle.y } : null,
    players: result.players.map((p) => ({ x: p.x, y: p.y, area: p.area })),
    confidence: result.confidence,
  }
  self.postMessage(response)
}
