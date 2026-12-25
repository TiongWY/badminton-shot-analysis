/**
 * Heuristics to tell badminton play frames apart from title cards,
 * end-card graphics, and other non-court overlays common in BWF broadcasts.
 */

export interface PlaySceneAssessment {
  isPlay: boolean
  greenRatio: number
  motionRatio: number
  reason: 'play' | 'low-green' | 'static-graphic' | 'first-frame'
}

const COURT_GREEN_MIN = 0.08
const STATIC_MOTION_MAX = 0.004
const GRAPHIC_GREEN_MAX = 0.04

/** True when a pixel looks like outdoor/indoor court green rather than HUD graphics. */
export function isCourtGreenPixel(r: number, g: number, b: number): boolean {
  return g > 55 && g > r * 1.15 && g > b * 1.1 && g - Math.max(r, b) > 12
}

/**
 * Assess whether the current RGBA frame looks like on-court play.
 * `prevGray` may be null on the first frame.
 */
export function assessPlayScene(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  prevGray: Uint8ClampedArray | null,
): PlaySceneAssessment {
  const total = width * height
  if (total === 0) {
    return { isPlay: false, greenRatio: 0, motionRatio: 0, reason: 'low-green' }
  }

  let green = 0
  let motion = 0
  for (let i = 0, p = 0; i < total; i += 1, p += 4) {
    const r = rgba[p]!
    const g = rgba[p + 1]!
    const b = rgba[p + 2]!
    if (isCourtGreenPixel(r, g, b)) green += 1
    if (prevGray) {
      const gray = (r * 0.299 + g * 0.587 + b * 0.114) | 0
      if (Math.abs(gray - prevGray[i]!) > 22) motion += 1
    }
  }

  const greenRatio = green / total
  const motionRatio = prevGray ? motion / total : 0

  if (!prevGray) {
    return {
      isPlay: greenRatio >= COURT_GREEN_MIN,
      greenRatio,
      motionRatio,
      reason: greenRatio >= COURT_GREEN_MIN ? 'first-frame' : 'low-green',
    }
  }

  if (greenRatio < GRAPHIC_GREEN_MAX) {
    return { isPlay: false, greenRatio, motionRatio, reason: 'low-green' }
  }

  if (greenRatio < COURT_GREEN_MIN && motionRatio < STATIC_MOTION_MAX) {
    return { isPlay: false, greenRatio, motionRatio, reason: 'static-graphic' }
  }

  if (greenRatio < COURT_GREEN_MIN * 0.6) {
    return { isPlay: false, greenRatio, motionRatio, reason: 'low-green' }
  }

  return { isPlay: true, greenRatio, motionRatio, reason: 'play' }
}
