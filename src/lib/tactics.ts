import type {
  CourtFormat,
  MatchSession,
  PlayerId,
  Point,
  Shot,
  ShotType,
  Side,
  TacticalReport,
} from '../types'
import { CAUSE_LABELS, SHOT_LABELS } from '../types'
import { COURT, landingZone, playableSidelines } from './court'

export interface LiveCueInput {
  lastShotType: ShotType
  recoveryTimeSec: number | null
  landingInBounds: boolean
  landingZone?: 'front' | 'mid' | 'rear'
  format: CourtFormat
}

export function generateTacticalReport(session: MatchSession): TacticalReport {
  const strengths: string[] = []
  const weaknesses: string[] = []
  const vulnerableZones: string[] = []
  const opponentPatterns: string[] = []
  const recommendations: string[] = []
  const drills: string[] = []

  const nearShots = session.shots.filter((s) => s.playerId.startsWith('near'))
  const farShots = session.shots.filter((s) => s.playerId.startsWith('far'))
  const nearSmashRate = rate(nearShots, 'smash')
  const farSmashRate = rate(farShots, 'smash')
  const nearNetRate = rate(nearShots, 'net') + rate(nearShots, 'drop')
  const outRate = session.shots.length
    ? session.shots.filter((s) => !s.inBounds).length / session.shots.length
    : 0

  if (nearSmashRate >= 0.18) {
    strengths.push(`近端殺球比例 ${(nearSmashRate * 100).toFixed(0)}%，具備下壓得分能力。`)
  }
  if (nearNetRate >= 0.22) {
    strengths.push('近端網前與切球銜接積極，能把回合帶向前場。')
  }
  if (nearShots.filter((s) => s.type === 'clear' && s.inBounds).length >= 3) {
    strengths.push('高遠球落點多能回到後場，具備拉開對手的能力。')
  }

  const causeCounts = countCauses(session)
  if ((causeCounts['net-error'] ?? 0) >= 2) {
    weaknesses.push(`下網失分 ${causeCounts['net-error']} 次，網前手感與過網高度不穩。`)
    recommendations.push('加強網前搓放與撲球後的拍面控制，先求過網再求角度。')
    drills.push('兩人網前對搓 3 分鐘，要求球過網後落在前發球線內。')
  }
  if ((causeCounts['late-recovery'] ?? 0) >= 1) {
    weaknesses.push(`出現回中不及失分 ${causeCounts['late-recovery']} 次，擊球後啟動偏慢。`)
    recommendations.push('每拍結束立刻用交叉步回到中心，避免停在角落看球。')
    drills.push('六點米字步結合回中：到位擊球後必須回到中心標記才算完成。')
  }
  if ((causeCounts.out ?? 0) >= 1 || outRate >= 0.12) {
    weaknesses.push('出界比例偏高，後場或邊線控制需要收斂。')
    recommendations.push('殺球與平抽先打在界內安全區，再逐步加大角度。')
  }
  if ((causeCounts['forced-lift'] ?? 0) >= 1) {
    weaknesses.push('多次被迫起球，前場被壓後只能被動挑後場。')
    recommendations.push('接殺與接吊時優先擋網或抽擋，減少無謂挑球。')
    drills.push('殺球—擋網連續練習，目標把球回到對方前場。')
  }
  if ((causeCounts['open-space'] ?? 0) >= 1) {
    weaknesses.push('站位空檔被對手直接得分，補位與溝通不足。')
    recommendations.push(
      session.format === 'doubles'
        ? '雙打失位後立刻改為左右或前後補位，並喊聲交接中路球。'
        : '單打擊球後優先封住直線空檔，再回中準備對角。',
    )
  }

  const farLandingsOnNear = farShots.map((s) => s.landing).filter((p) => p.y < COURT.netY)
  const cluster = densestCorner(farLandingsOnNear, session.format, 'near')
  if (cluster && cluster.count >= 3) {
    vulnerableZones.push(`近端${cluster.sideLabel}${cluster.depthLabel}為對手主要得分落點（${cluster.count} 球）。`)
    recommendations.push(`針對近端${cluster.sideLabel}${cluster.depthLabel}加強啟動與撲救，必要時預判對手習慣路線。`)
  }

  const nearLandingsOnFar = nearShots.map((s) => s.landing).filter((p) => p.y >= COURT.netY)
  const attackCluster = densestCorner(nearLandingsOnFar, session.format, 'far')
  if (attackCluster && attackCluster.count >= 3) {
    strengths.push(`近端攻擊集中在遠端${attackCluster.sideLabel}${attackCluster.depthLabel}，路線意圖清楚。`)
  }

  const farRecovery = averageRecovery(session, (id) => id.startsWith('far'))
  const nearRecovery = averageRecovery(session, (id) => id.startsWith('near'))
  if (farRecovery !== null && farRecovery >= 1.25) {
    opponentPatterns.push(`遠端平均回中 ${farRecovery.toFixed(2)} 秒，回位偏慢。`)
    recommendations.push('對手回中偏慢時，可連續壓後場兩角或殺上網，不給對方重整時間。')
    drills.push('兩點後場殺球接上網：對手回中不及時立刻跟進封網。')
  } else if (farRecovery !== null) {
    opponentPatterns.push(`遠端平均回中 ${farRecovery.toFixed(2)} 秒，回位節奏穩定。`)
  }

  if (nearRecovery !== null && nearRecovery >= 1.2) {
    weaknesses.push(`近端平均回中 ${nearRecovery.toFixed(2)} 秒，連續防守容易失位。`)
  }

  if (farSmashRate >= 0.2) {
    opponentPatterns.push(`遠端殺球比例 ${(farSmashRate * 100).toFixed(0)}%，習慣用下壓結束回合。`)
    recommendations.push('接殺準備要低重心，優先擋直線網前，避免再挑高球。')
  }

  const farRear = farShots.filter((s) => s.landing.y < 3.2).length
  if (farShots.length > 0 && farRear / farShots.length >= 0.35) {
    opponentPatterns.push('遠端偏好把球送到近端後場，企圖拉開前後距離。')
  }

  if (session.format === 'doubles') {
    const formationNote = doublesFormationInsight(session)
    if (formationNote) opponentPatterns.push(formationNote)
    drills.push('雙打輪轉：殺球方上網、同伴補後場，連續 10 球不漏中路。')
  } else {
    drills.push('單打四方球：前後左右到位後強制回中，維持 2 分鐘。')
  }

  if (strengths.length === 0) {
    strengths.push('已建立可追蹤的球路樣本，可持續累積後再比較優劣勢。')
  }
  if (recommendations.length === 0) {
    recommendations.push('維持回中節奏，並用高遠球與切球交替打亂對手站位。')
  }
  if (drills.length === 0) {
    drills.push('多球餵球：高遠、殺球、切球各 15 顆，記錄落點是否到位。')
  }

  const summary = buildSummary(session, strengths, weaknesses, causeCounts)
  return {
    summary,
    strengths: unique(strengths),
    weaknesses: unique(weaknesses),
    vulnerableZones: unique(vulnerableZones),
    opponentPatterns: unique(opponentPatterns),
    recommendations: unique(recommendations),
    drills: unique(drills),
  }
}

export function liveTacticalCue(input: LiveCueInput): string {
  if (!input.landingInBounds) {
    return '剛才落點出界：下一拍先求過網與界內，再追求角度。'
  }
  if (input.recoveryTimeSec !== null && input.recoveryTimeSec >= 1.25) {
    return '回中偏慢：立刻回到中心，提防對手突擊空檔。'
  }
  if (input.lastShotType === 'lift') {
    return '被動起球後對手可能下壓，準備接殺並降低重心。'
  }
  if (input.lastShotType === 'smash' && (input.recoveryTimeSec === null || input.recoveryTimeSec < 1)) {
    return '殺球後回中及時，可準備封網或再壓後場。'
  }
  if (input.lastShotType === 'clear' && input.landingZone === 'rear') {
    return '高遠球到位，對手被壓在後場，可準備下一拍突擊。'
  }
  if (input.lastShotType === 'drop' || input.lastShotType === 'net') {
    return '前場球已製造壓力，注意對手挑球後的後場啟動。'
  }
  if (input.format === 'doubles' && input.lastShotType === 'drive') {
    return '平抽進行中：保持左右站位，中路球先喊再打。'
  }
  return `${SHOT_LABELS[input.lastShotType]}完成，保持回中並觀察對手站位。`
}

function rate(shots: Shot[], type: ShotType): number {
  if (shots.length === 0) return 0
  return shots.filter((s) => s.type === type).length / shots.length
}

function countCauses(session: MatchSession): Partial<Record<string, number>> {
  const counts: Partial<Record<string, number>> = {}
  for (const rally of session.rallies) {
    if (!rally.winner) continue
    const loser: Side = rally.winner === 'near' ? 'far' : 'near'
    if (loser !== 'near') continue
    counts[rally.pointLossCause] = (counts[rally.pointLossCause] ?? 0) + 1
  }
  return counts
}

function averageRecovery(
  session: MatchSession,
  pred: (id: PlayerId) => boolean,
): number | null {
  const times = session.recoveries
    .filter((r) => pred(r.playerId) && r.recovered && r.timeSec !== null)
    .map((r) => r.timeSec!) 
  if (times.length === 0) {
    const failed = session.recoveries.filter((r) => pred(r.playerId) && !r.recovered)
    return failed.length > 0 ? 1.8 : null
  }
  return times.reduce((a, b) => a + b, 0) / times.length
}

function densestCorner(
  points: Point[],
  format: CourtFormat,
  half: Side,
): { count: number; sideLabel: string; depthLabel: string } | null {
  if (points.length === 0) return null
  const { left, right } = playableSidelines(format)
  const midX = (left + right) / 2
  const buckets = {
    leftFront: 0,
    rightFront: 0,
    leftRear: 0,
    rightRear: 0,
  }
  for (const p of points) {
    const zone = landingZone(p, half)
    const leftSide = p.x < midX
    if (zone === 'front') {
      if (leftSide) buckets.leftFront += 1
      else buckets.rightFront += 1
    } else {
      if (leftSide) buckets.leftRear += 1
      else buckets.rightRear += 1
    }
  }
  const entries: Array<[keyof typeof buckets, number]> = [
    ['leftFront', buckets.leftFront],
    ['rightFront', buckets.rightFront],
    ['leftRear', buckets.leftRear],
    ['rightRear', buckets.rightRear],
  ]
  entries.sort((a, b) => b[1] - a[1])
  const [key, count] = entries[0]!
  const sideLabel = key.startsWith('left') ? '左側' : '右側'
  const depthLabel = key.endsWith('Front') ? '前場' : '後場'
  return { count, sideLabel, depthLabel }
}

function doublesFormationInsight(session: MatchSession): string | null {
  const nearLeft = session.tracks['near-left']?.samples ?? []
  const nearRight = session.tracks['near-right']?.samples ?? []
  if (nearLeft.length < 4 || nearRight.length < 4) return null
  let sideBySide = 0
  const n = Math.min(nearLeft.length, nearRight.length)
  for (let i = 0; i < n; i += 1) {
    if (Math.abs(nearLeft[i]!.y - nearRight[i]!.y) < 1.1) sideBySide += 1
  }
  if (sideBySide / n >= 0.55) {
    return '近端多數時間採左右平行站位，適合防守平抽，但殺上網銜接要更快。'
  }
  return '近端多數時間採前後站位，適合進攻，失分後要迅速回到前後分工。'
}

function buildSummary(
  session: MatchSession,
  strengths: string[],
  weaknesses: string[],
  causeCounts: Partial<Record<string, number>>,
): string {
  const rallyCount = session.rallies.length
  const shotCount = session.shots.length
  const topCause = Object.entries(causeCounts).sort((a, b) => (b[1] ?? 0) - (a[1] ?? 0))[0]
  const causeText = topCause
    ? `近端主要失分原因為${CAUSE_LABELS[topCause[0] as keyof typeof CAUSE_LABELS] ?? topCause[0]}。`
    : '目前失分樣本仍少，建議持續標記回合結果。'
  return `本場${session.format === 'singles' ? '單打' : '雙打'}共 ${rallyCount} 回合、${shotCount} 拍。${causeText}${
    weaknesses[0] ? ` ${weaknesses[0]}` : ` ${strengths[0] ?? ''}`
  }`
}

function unique(items: string[]): string[] {
  return [...new Set(items)]
}
