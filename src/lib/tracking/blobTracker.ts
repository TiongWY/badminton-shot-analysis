export interface Blob {
  x: number
  y: number
  area: number
  brightness: number
  vx: number
  vy: number
}

export interface TrackerState {
  prevGray: Uint8ClampedArray | null
  lastShuttle: Blob | null
  lastPlayers: Blob[]
}

export function createTrackerState(): TrackerState {
  return { prevGray: null, lastShuttle: null, lastPlayers: [] }
}

export function toGrayscale(data: Uint8ClampedArray, width: number, height: number): Uint8ClampedArray {
  const gray = new Uint8ClampedArray(width * height)
  for (let i = 0, p = 0; i < gray.length; i += 1, p += 4) {
    gray[i] = (data[p]! * 0.299 + data[p + 1]! * 0.587 + data[p + 2]! * 0.114) | 0
  }
  return gray
}

export function trackFrame(
  state: TrackerState,
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
): { shuttle: Blob | null; players: Blob[]; confidence: number } {
  const gray = toGrayscale(rgba, width, height)
  if (!state.prevGray) {
    state.prevGray = gray
    return { shuttle: null, players: [], confidence: 0 }
  }

  const motion = new Uint8ClampedArray(width * height)
  for (let i = 0; i < gray.length; i += 1) {
    motion[i] = Math.abs(gray[i]! - state.prevGray[i]!)
  }
  state.prevGray = gray

  const blobs = extractBlobs(motion, gray, width, height, 18)
  blobs.sort((a, b) => b.area - a.area)

  const players = blobs.filter((b) => b.area >= 28).slice(0, 4)
  const shuttleCandidates = blobs
    .filter((b) => b.area >= 2 && b.area <= 26 && b.brightness >= 140)
    .map((b) => {
      const prev = state.lastShuttle
      const speed = prev ? Math.hypot(b.x - prev.x, b.y - prev.y) : 0
      return { blob: { ...b, vx: prev ? b.x - prev.x : 0, vy: prev ? b.y - prev.y : 0 }, speed }
    })
    .sort((a, b) => b.speed + b.blob.brightness / 40 - (a.speed + a.blob.brightness / 40))

  const shuttle = shuttleCandidates[0]?.blob ?? null
  state.lastShuttle = shuttle
  state.lastPlayers = players

  const confidence = shuttle
    ? Math.min(0.95, 0.35 + shuttle.brightness / 400 + Math.min(0.3, (shuttleCandidates[0]?.speed ?? 0) / 40))
    : players.length > 0
      ? 0.28
      : 0.08

  return { shuttle, players, confidence }
}

function extractBlobs(
  motion: Uint8ClampedArray,
  gray: Uint8ClampedArray,
  width: number,
  height: number,
  threshold: number,
): Blob[] {
  const visited = new Uint8Array(width * height)
  const blobs: Blob[] = []

  for (let y = 1; y < height - 1; y += 1) {
    for (let x = 1; x < width - 1; x += 1) {
      const idx = y * width + x
      if (visited[idx] || motion[idx]! < threshold) continue
      let area = 0
      let sx = 0
      let sy = 0
      let bright = 0
      const stack = [idx]
      visited[idx] = 1
      while (stack.length > 0) {
        const cur = stack.pop()!
        const cx = cur % width
        const cy = (cur / width) | 0
        area += 1
        sx += cx
        sy += cy
        bright += gray[cur]!
        for (let oy = -1; oy <= 1; oy += 1) {
          for (let ox = -1; ox <= 1; ox += 1) {
            if (ox === 0 && oy === 0) continue
            const nx = cx + ox
            const ny = cy + oy
            if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue
            const nidx = ny * width + nx
            if (visited[nidx] || motion[nidx]! < threshold) continue
            visited[nidx] = 1
            stack.push(nidx)
          }
        }
        if (area > 220) break
      }
      if (area >= 2) {
        blobs.push({
          x: sx / area,
          y: sy / area,
          area,
          brightness: bright / area,
          vx: 0,
          vy: 0,
        })
      }
    }
  }
  return blobs
}
