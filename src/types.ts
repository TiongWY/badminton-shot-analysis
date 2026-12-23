export type CourtFormat = 'singles' | 'doubles'
export type InputMode = 'demo' | 'camera' | 'upload'
export type Side = 'near' | 'far'
export type PlayerId = 'near-left' | 'near-right' | 'far-left' | 'far-right'
export type DoublesFormation = 'front-back' | 'side-by-side'
export type ShotType = 'clear' | 'smash' | 'drop' | 'net' | 'drive' | 'lift'
export type ShotSource = 'auto' | 'manual' | 'demo'
export type PointLossCause =
  | 'out'
  | 'net-error'
  | 'late-recovery'
  | 'forced-lift'
  | 'open-space'
  | 'winner'
  | 'unknown'
export type CourtZone = 'front' | 'mid' | 'rear'
export type AnalysisTab = 'trajectory' | 'movement' | 'rallies' | 'tactics'

export interface Point {
  x: number
  y: number
}

export interface TimedPoint extends Point {
  t: number
}

export interface Calibration {
  imageCorners: [Point, Point, Point, Point]
}

export interface Shot {
  id: string
  rallyId: string
  t: number
  playerId: PlayerId
  type: ShotType
  origin: Point
  landing: Point
  trajectory: TimedPoint[]
  speedMps: number
  confidence: number
  source: ShotSource
  inBounds: boolean
  edited?: boolean
}

export interface Rally {
  id: string
  index: number
  shotIds: string[]
  winner: Side | null
  pointLossCause: PointLossCause
  startT: number
  endT: number
}

export interface RecoveryEvent {
  playerId: PlayerId
  shotId: string
  recovered: boolean
  timeSec: number | null
  speedMps: number | null
  distanceM: number
}

export interface PlayerTrack {
  playerId: PlayerId
  samples: TimedPoint[]
}

export interface MatchSession {
  id: string
  name: string
  createdAt: number
  format: CourtFormat
  mode: InputMode
  calibration: Calibration
  shots: Shot[]
  rallies: Rally[]
  tracks: Partial<Record<PlayerId, PlayerTrack>>
  recoveries: RecoveryEvent[]
  score: { near: number; far: number }
}

export interface TrackingSnapshot {
  shuttle: Point | null
  shuttleConfidence: number
  players: Array<{ id: PlayerId; image: Point; confidence: number }>
  fps: number
}

export interface TacticalReport {
  summary: string
  strengths: string[]
  weaknesses: string[]
  vulnerableZones: string[]
  opponentPatterns: string[]
  recommendations: string[]
  drills: string[]
}

export interface HeatmapFilter {
  playerId?: PlayerId
  shotType?: ShotType
  rallyId?: string
}

export const SHOT_LABELS: Record<ShotType, string> = {
  clear: '高遠球',
  smash: '殺球',
  drop: '切球',
  net: '網前球',
  drive: '平抽球',
  lift: '挑球',
}

export const CAUSE_LABELS: Record<PointLossCause, string> = {
  out: '出界',
  'net-error': '下網',
  'late-recovery': '回中不及',
  'forced-lift': '被動起球',
  'open-space': '站位空檔',
  winner: '致勝球',
  unknown: '未標記',
}

export const PLAYER_LABELS: Record<PlayerId, string> = {
  'near-left': '近端左',
  'near-right': '近端右',
  'far-left': '遠端左',
  'far-right': '遠端右',
}

/** Distinct broadcast HUD colours (near-left, near-right, far-left, far-right). */
export const PLAYER_COLORS: Record<PlayerId, string> = {
  'near-left': '#5dade2',
  'near-right': '#58d68d',
  'far-left': '#e67e22',
  'far-right': '#af7ac5',
}

export const SHOT_COLORS: Record<ShotType, string> = {
  clear: '#5dade2',
  smash: '#e74c3c',
  drop: '#f4d03f',
  net: '#58d68d',
  drive: '#af7ac5',
  lift: '#e67e22',
}
