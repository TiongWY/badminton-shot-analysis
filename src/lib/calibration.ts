import type { Calibration } from '../types'

export function defaultNormalizedCorners(): Calibration['imageCorners'] {
  return [
    { x: 0.12, y: 0.9 },
    { x: 0.88, y: 0.9 },
    { x: 0.946, y: 0.16 },
    { x: 0.054, y: 0.16 },
  ]
}
