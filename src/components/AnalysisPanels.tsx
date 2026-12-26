import type {
  AnalysisTab,
  CourtFormat,
  HeatmapFilter,
  MatchSession,
  PlayerId,
  PointLossCause,
  Rally,
  Shot,
  ShotType,
} from '../types'
import { CAUSE_LABELS, PLAYER_LABELS, SHOT_COLORS, SHOT_LABELS } from '../types'
import { playerDistances } from '../lib/analysis'
import { generateTacticalReport } from '../lib/tactics'
import { activePlayers } from '../lib/court'

interface Props {
  tab: AnalysisTab
  session: MatchSession
  format: CourtFormat
  heatmapFilter: HeatmapFilter
  showHeatmap: boolean
  showMovement: boolean
  showCoverage: boolean
  selectedShotId?: string
  onTab: (tab: AnalysisTab) => void
  onHeatmap: (value: boolean) => void
  onMovement: (value: boolean) => void
  onCoverage: (value: boolean) => void
  onFilter: (filter: HeatmapFilter) => void
  onSelectShot: (shot: Shot) => void
  onSelectRally: (rally: Rally) => void
  onEditShot: (shotId: string, type: ShotType) => void
  onTagRally: (rallyId: string, winner: 'near' | 'far', cause: PointLossCause) => void
}

export function AnalysisPanels(props: Props) {
  const { tab, session } = props
  const report = generateTacticalReport(session)
  const distances = playerDistances(session)

  return (
    <section className="panels">
      <div className="tabs" role="tablist">
        <Tab id="trajectory" current={tab} onTab={props.onTab} label="球路軌跡" />
        <Tab id="movement" current={tab} onTab={props.onTab} label="站位移動" />
        <Tab id="rallies" current={tab} onTab={props.onTab} label="回合統計" />
        <Tab id="tactics" current={tab} onTab={props.onTab} label="戰術建議" />
      </div>

      {tab === 'trajectory' && (
        <div className="panel-body" data-testid="panel-trajectory">
          <div className="toolbar wrap">
            <label>
              <input
                type="checkbox"
                checked={props.showHeatmap}
                onChange={(e) => props.onHeatmap(e.target.checked)}
                data-testid="heatmap-toggle"
              />
              落點熱區圖
            </label>
            <select
              value={props.heatmapFilter.playerId ?? ''}
              onChange={(e) =>
                props.onFilter({
                  ...props.heatmapFilter,
                  playerId: (e.target.value || undefined) as PlayerId | undefined,
                })
              }
              data-testid="heatmap-player-filter"
            >
              <option value="">全部球員</option>
              {activePlayers(props.format).map((id) => (
                <option key={id} value={id}>
                  {PLAYER_LABELS[id]}
                </option>
              ))}
            </select>
            <select
              value={props.heatmapFilter.shotType ?? ''}
              onChange={(e) =>
                props.onFilter({
                  ...props.heatmapFilter,
                  shotType: (e.target.value || undefined) as ShotType | undefined,
                })
              }
              data-testid="heatmap-shot-filter"
            >
              <option value="">全部球種</option>
              {Object.entries(SHOT_LABELS).map(([id, label]) => (
                <option key={id} value={id}>
                  {label}
                </option>
              ))}
            </select>
            <select
              value={props.heatmapFilter.rallyId ?? ''}
              onChange={(e) =>
                props.onFilter({
                  ...props.heatmapFilter,
                  rallyId: e.target.value || undefined,
                })
              }
            >
              <option value="">全部回合</option>
              {session.rallies.map((rally) => (
                <option key={rally.id} value={rally.id}>
                  第 {rally.index} 回合
                </option>
              ))}
            </select>
          </div>
          <div className="legend">
            {Object.entries(SHOT_LABELS).map(([type, label]) => (
              <span key={type}>
                <i style={{ background: SHOT_COLORS[type as ShotType] }} />
                {label}
              </span>
            ))}
          </div>
          <ul className="shot-list">
            {session.shots.slice(-12).map((shot) => (
              <li key={shot.id}>
                <button type="button" onClick={() => props.onSelectShot(shot)}>
                  {shot.t.toFixed(1)}s · {PLAYER_LABELS[shot.playerId]} · {SHOT_LABELS[shot.type]}
                </button>
                <select
                  value={shot.type}
                  onChange={(e) => props.onEditShot(shot.id, e.target.value as ShotType)}
                  aria-label="修正球種"
                >
                  {Object.entries(SHOT_LABELS).map(([id, label]) => (
                    <option key={id} value={id}>
                      {label}
                    </option>
                  ))}
                </select>
              </li>
            ))}
          </ul>
        </div>
      )}

      {tab === 'movement' && (
        <div className="panel-body" data-testid="panel-movement">
          <div className="toolbar wrap">
            <label>
              <input
                type="checkbox"
                checked={props.showMovement}
                onChange={(e) => props.onMovement(e.target.checked)}
                data-testid="movement-toggle"
              />
              移動路線
            </label>
            <label>
              <input
                type="checkbox"
                checked={props.showCoverage}
                onChange={(e) => props.onCoverage(e.target.checked)}
                data-testid="coverage-toggle"
              />
              場地覆蓋熱區
            </label>
          </div>
          <div className="stat-grid">
            {activePlayers(props.format).map((id) => (
              <article key={id} className="stat-card">
                <h3>{PLAYER_LABELS[id]}</h3>
                <p>
                  移動距離{' '}
                  {session.tracks[id]?.samples?.length
                    ? `${(distances[id] ?? 0).toFixed(1)} m`
                    : '尚無追蹤'}
                </p>
                <p>
                  平均回中{' '}
                  {avgRecovery(session, id)}
                </p>
              </article>
            ))}
          </div>
          <ul className="recovery-list">
            {session.recoveries.slice(-8).map((event) => (
              <li key={`${event.shotId}-${event.playerId}`}>
                {PLAYER_LABELS[event.playerId]} ·{' '}
                {event.recovered && event.timeSec !== null
                  ? `回中 ${event.timeSec.toFixed(2)} 秒 / ${event.speedMps?.toFixed(2)} m/s`
                  : '回中不及'}
              </li>
            ))}
          </ul>
        </div>
      )}

      {tab === 'rallies' && (
        <div className="panel-body" data-testid="rally-log">
          <p className="scoreline">
            比分 近端 {session.score.near} : {session.score.far} 遠端
          </p>
          <ul className="rally-list">
            {session.rallies.map((rally) => (
              <li key={rally.id}>
                <button type="button" onClick={() => props.onSelectRally(rally)}>
                  第 {rally.index} 回合 · {rally.shotIds.length} 拍 ·{' '}
                  {rally.winner === 'near' ? '近端得分' : rally.winner === 'far' ? '遠端得分' : '進行中'} ·{' '}
                  {CAUSE_LABELS[rally.pointLossCause]}
                </button>
                <div className="rally-tag">
                  <button type="button" onClick={() => props.onTagRally(rally.id, 'near', 'winner')}>
                    近端得分
                  </button>
                  <button type="button" onClick={() => props.onTagRally(rally.id, 'far', 'late-recovery')}>
                    回中不及
                  </button>
                  <button type="button" onClick={() => props.onTagRally(rally.id, 'far', 'net-error')}>
                    下網
                  </button>
                  <button type="button" onClick={() => props.onTagRally(rally.id, 'far', 'out')}>
                    出界
                  </button>
                </div>
              </li>
            ))}
          </ul>
          <CauseBreakdown session={session} />
        </div>
      )}

      {tab === 'tactics' && (
        <div className="panel-body" data-testid="tactics-report">
          <p className="summary">{report.summary}</p>
          <ReportBlock title="優勢" items={report.strengths} />
          <ReportBlock title="弱點" items={report.weaknesses} />
          <ReportBlock title="脆弱區域" items={report.vulnerableZones} />
          <ReportBlock title="對手模式" items={report.opponentPatterns} />
          <ReportBlock title="戰術建議" items={report.recommendations} />
          <ReportBlock title="訓練課表" items={report.drills} />
        </div>
      )}
    </section>
  )
}

function Tab({
  id,
  current,
  onTab,
  label,
}: {
  id: AnalysisTab
  current: AnalysisTab
  onTab: (tab: AnalysisTab) => void
  label: string
}) {
  return (
    <button
      type="button"
      role="tab"
      className={current === id ? 'active' : ''}
      data-testid={`tab-${id}`}
      onClick={() => onTab(id)}
    >
      {label}
    </button>
  )
}

function ReportBlock({ title, items }: { title: string; items: string[] }) {
  if (items.length === 0) return null
  return (
    <div className="report-block">
      <h3>{title}</h3>
      <ul>
        {items.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ul>
    </div>
  )
}

function CauseBreakdown({ session }: { session: MatchSession }) {
  const counts: Record<string, number> = {}
  for (const rally of session.rallies) {
    counts[rally.pointLossCause] = (counts[rally.pointLossCause] ?? 0) + 1
  }
  return (
    <div className="cause-breakdown" data-testid="cause-breakdown">
      <h3>失分原因</h3>
      <ul>
        {Object.entries(counts).map(([cause, count]) => (
          <li key={cause}>
            {CAUSE_LABELS[cause as PointLossCause]}：{count}
          </li>
        ))}
      </ul>
    </div>
  )
}

function avgRecovery(session: MatchSession, playerId: PlayerId): string {
  const times = session.recoveries
    .filter((r) => r.playerId === playerId && r.timeSec !== null)
    .map((r) => r.timeSec!)
  if (times.length === 0) return '—'
  return `${(times.reduce((a, b) => a + b, 0) / times.length).toFixed(2)} 秒`
}
