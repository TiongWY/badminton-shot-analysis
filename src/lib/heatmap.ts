import type { CourtFormat, HeatmapFilter, Point, Shot } from '../types'
import { COURT, playableSidelines } from './court'

export function filterLandings(shots: Shot[], filter: HeatmapFilter): Point[] {
  return shots
    .filter((shot) => (filter.playerId ? shot.playerId === filter.playerId : true))
    .filter((shot) => (filter.shotType ? shot.type === filter.shotType : true))
    .filter((shot) => (filter.rallyId ? shot.rallyId === filter.rallyId : true))
    .map((shot) => shot.landing)
}

export function binHeatmap(
  points: Point[],
  cols: number,
  rows: number,
  format: CourtFormat,
): number[][] {
  const grid = Array.from({ length: rows }, () => Array.from({ length: cols }, () => 0))
  const { left, right } = playableSidelines(format)
  const width = right - left

  for (const p of points) {
    const nx = (p.x - left) / width
    const ny = p.y / COURT.length
    if (nx < 0 || nx > 1 || ny < 0 || ny > 1) continue
    const c = Math.min(cols - 1, Math.max(0, Math.floor(nx * cols)))
    const r = Math.min(rows - 1, Math.max(0, Math.floor(ny * rows)))
    grid[r]![c]! += 1
  }
  return grid
}

export function gaussianHeatmap(
  points: Point[],
  cols: number,
  rows: number,
  format: CourtFormat,
  sigma = 0.85,
): number[][] {
  const grid = Array.from({ length: rows }, () => Array.from({ length: cols }, () => 0))
  const { left, right } = playableSidelines(format)
  const width = right - left

  for (const p of points) {
    const cx = ((p.x - left) / width) * cols
    const cy = (p.y / COURT.length) * rows
    const radius = Math.ceil(sigma * 3)
    const minC = Math.max(0, Math.floor(cx - radius))
    const maxC = Math.min(cols - 1, Math.ceil(cx + radius))
    const minR = Math.max(0, Math.floor(cy - radius))
    const maxR = Math.min(rows - 1, Math.ceil(cy + radius))
    for (let r = minR; r <= maxR; r += 1) {
      for (let c = minC; c <= maxC; c += 1) {
        const dx = c + 0.5 - cx
        const dy = r + 0.5 - cy
        grid[r]![c]! += Math.exp(-(dx * dx + dy * dy) / (2 * sigma * sigma))
      }
    }
  }
  return grid
}

export function maxBin(grid: number[][]): { row: number; col: number; value: number } {
  let best = { row: 0, col: 0, value: Number.NEGATIVE_INFINITY }
  for (let r = 0; r < grid.length; r += 1) {
    const row = grid[r]!
    for (let c = 0; c < row.length; c += 1) {
      const value = row[c]!
      if (value > best.value) best = { row: r, col: c, value }
    }
  }
  return best
}

export function coverageHeatmap(
  samples: Point[],
  cols: number,
  rows: number,
  format: CourtFormat,
): number[][] {
  return gaussianHeatmap(samples, cols, rows, format, 1.05)
}
