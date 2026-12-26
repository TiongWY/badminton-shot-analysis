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
  missStreak: number
}

export interface TrackFrameOptions {
  /** Optional polygon (image pixels) limiting shuttle search to the court. */
  courtMask?: Array<{ x: number; y: number }> | null
}

export function createTrackerState(): TrackerState {
  return { prevGray: null, lastShuttle: null, lastPlayers: [], missStreak: 0 }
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
  options: TrackFrameOptions = {},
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

  const blobs = extractBlobs(motion, gray, width, height, 22)
  blobs.sort((a, b) => b.area - a.area)

  const players = blobs.filter((b) => b.area >= 32 && b.area <= 220).slice(0, 4)
  const playerZones = players.map((p) => ({ x: p.x, y: p.y, r: Math.sqrt(p.area) * 1.8 }))

  const shuttleCandidates = blobs
    .filter((b) => b.area >= 2 && b.area <= 20 && b.brightness >= 145)
    .filter((b) => !options.courtMask || pointInPolygon(b, options.courtMask))
    .filter((b) => !playerZones.some((z) => Math.hypot(b.x - z.x, b.y - z.y) < z.r * 0.85))
    .map((b) => {
      const prev = state.lastShuttle
      const speed = prev ? Math.hypot(b.x - prev.x, b.y - prev.y) : 0
      const continuity =
        prev != null
          ? Math.max(0, 1 - Math.hypot(b.x - (prev.x + prev.vx), b.y - (prev.y + prev.vy)) / 28)
          : 0.15
      const score = speed * 1.4 + b.brightness / 50 + continuity * 8 - b.area * 0.08
      return {
        blob: {
          ...b,
          vx: prev ? b.x - prev.x : 0,
          vy: prev ? b.y - prev.y : 0,
        },
        speed,
        score,
      }
    })
    .filter((c) => {
      // Prefer a moving shuttle; allow a stationary bright speck only briefly after a hit.
      if (state.lastShuttle) return c.speed >= 0.9 || c.blob.brightness >= 190
      return c.speed >= 1.8 || c.blob.brightness >= 200
    })
    .sort((a, b) => b.score - a.score)

  const shuttle = shuttleCandidates[0]?.blob ?? null
  if (shuttle) {
    state.lastShuttle = shuttle
    state.missStreak = 0
  } else {
    state.missStreak += 1
    if (state.missStreak > 8) state.lastShuttle = null
  }
  state.lastPlayers = players

  const best = shuttleCandidates[0]
  const confidence = shuttle
    ? Math.min(
        0.95,
        0.28 + shuttle.brightness / 450 + Math.min(0.35, (best?.speed ?? 0) / 35) + Math.min(0.2, (best?.score ?? 0) / 40),
      )
    : 0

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

function pointInPolygon(point: { x: number; y: number }, polygon: Array<{ x: number; y: number }>): boolean {
  let inside = false
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i, i += 1) {
    const pi = polygon[i]!
    const pj = polygon[j]!
    const intersect =
      pi.y > point.y !== pj.y > point.y &&
      point.x < ((pj.x - pi.x) * (point.y - pi.y)) / (pj.y - pi.y + 1e-9) + pi.x
    if (intersect) inside = !inside
  }
  return inside
}
