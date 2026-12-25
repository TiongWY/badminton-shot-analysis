import type { MatchSession, PlayerId, Point } from '../types'
import { PLAYER_COLORS, SHOT_LABELS } from '../types'
import { COURT } from '../lib/court'
import {
  buildBroadcastFrame,
  formatDistanceM,
  formatRallyClock,
  formatSpeedKmh,
} from '../lib/broadcast'

interface Props {
  session: MatchSession
  time: number
  visible: boolean
  durationSec?: number
}

export function BroadcastOverlay({ session, time, visible, durationSec }: Props) {
  if (!visible) return null

  const frame = buildBroadcastFrame(session, time, { durationSec })
  const shotTypeLabel = frame.shotType ? SHOT_LABELS[frame.shotType] : '—'

  return (
    <div className="broadcast-overlay" data-testid="broadcast-overlay" aria-hidden={!visible}>
      <div className="broadcast-top" data-testid="broadcast-top">
        <div className="broadcast-stat">
          <span className="broadcast-stat-label">RALLY TIME 回合時間</span>
          <span className="broadcast-stat-value" data-testid="broadcast-rally-time">
            {formatRallyClock(frame.rallyTimeSec)}
          </span>
        </div>
        <div className="broadcast-stat">
          <span className="broadcast-stat-label">RALLY COUNT 回合數</span>
          <span className="broadcast-stat-value" data-testid="broadcast-rally-count">
            {frame.rallyCount == null ? '—' : frame.rallyCount}
          </span>
        </div>
        <div className="broadcast-stat">
          <span className="broadcast-stat-label">SHOT SPEED 擊球球速</span>
          <span className="broadcast-stat-value" data-testid="broadcast-shot-speed">
            {frame.shotSpeedKmh == null ? '— km/h' : `${formatSpeedKmh(frame.shotSpeedKmh)} km/h`}
          </span>
        </div>
        <div className="broadcast-stat broadcast-shot-type">
          <span className="broadcast-stat-label">SHOT TYPE 球種</span>
          <span className="broadcast-stat-value" data-testid="broadcast-shot-type">
            {shotTypeLabel}
          </span>
        </div>
        <div className="broadcast-teams" data-testid="broadcast-teams">
          <span className="broadcast-team near">
            {frame.players
              .filter((p) => p.id.startsWith('near'))
              .map((p) => (
                <span key={p.id} className="broadcast-team-chip">
                  <i style={{ background: PLAYER_COLORS[p.id] }} />
                  {p.label}
                </span>
              ))}
          </span>
          <span className="broadcast-vs">VS</span>
          <span className="broadcast-team far">
            {frame.players
              .filter((p) => p.id.startsWith('far'))
              .map((p) => (
                <span key={p.id} className="broadcast-team-chip">
                  <i style={{ background: PLAYER_COLORS[p.id] }} />
                  {p.label}
                </span>
              ))}
          </span>
        </div>
      </div>

      <div className="broadcast-bottom">
        <section className="broadcast-panel broadcast-players" data-testid="broadcast-players">
          <header>球員移動</header>
          <ul>
            {frame.players.map((player) => (
              <li key={player.id}>
                <span className="broadcast-player-name" style={{ color: PLAYER_COLORS[player.id] }}>
                  <i style={{ background: PLAYER_COLORS[player.id] }} />
                  {player.label}
                </span>
                <span className="broadcast-player-distance" data-testid={`broadcast-distance-${player.id}`}>
                  {formatDistanceM(player.distanceM)}
                </span>
              </li>
            ))}
          </ul>
        </section>

        <section className="broadcast-panel broadcast-shot-log" data-testid="broadcast-shot-log">
          <header>擊球紀錄</header>
          {frame.shotLog.length === 0 ? (
            <p className="broadcast-empty">尚無擊球</p>
          ) : (
            <ul>
              {frame.shotLog.map((entry) => (
                <li key={entry.id} data-testid="broadcast-shot-log-entry">
                  <span style={{ color: PLAYER_COLORS[entry.playerId] }}>{entry.playerLabel}</span>
                  <span>{SHOT_LABELS[entry.type]}</span>
                  <span>{entry.speedKmh == null ? '—' : formatSpeedKmh(entry.speedKmh)}</span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="broadcast-panel broadcast-court-map" data-testid="broadcast-court-map">
          <header>場地位置</header>
          <MiniCourtMap players={frame.players.map((p) => ({ id: p.id, court: p.court }))} />
        </section>
      </div>
    </div>
  )
}

function MiniCourtMap({ players }: { players: Array<{ id: PlayerId; court: Point | null }> }) {
  const pad = 8
  const w = 160
  const h = 220
  const innerW = w - pad * 2
  const innerH = h - pad * 2
  const toSvg = (p: Point) => ({
    x: pad + (p.x / COURT.doublesWidth) * innerW,
    y: pad + (p.y / COURT.length) * innerH,
  })
  const tl = toSvg({ x: 0, y: 0 })
  const br = toSvg({ x: COURT.doublesWidth, y: COURT.length })
  const netY = toSvg({ x: 0, y: COURT.netY }).y

  return (
    <svg
      className="broadcast-mini-court"
      viewBox={`0 0 ${w} ${h}`}
      role="img"
      aria-label="場地位置圖"
      data-testid="broadcast-mini-court"
    >
      <rect x={0} y={0} width={w} height={h} rx={6} fill="rgba(8,20,36,0.55)" />
      <rect
        x={tl.x}
        y={tl.y}
        width={br.x - tl.x}
        height={br.y - tl.y}
        fill="#14532d"
        stroke="#9ec5ff"
        strokeWidth={1.2}
      />
      <line x1={tl.x} y1={netY} x2={br.x} y2={netY} stroke="#dbe7ff" strokeWidth={1.6} />
      <line
        x1={(tl.x + br.x) / 2}
        y1={tl.y}
        x2={(tl.x + br.x) / 2}
        y2={br.y}
        stroke="rgba(158,197,255,0.45)"
        strokeWidth={1}
      />
      {players.map((player) => {
        if (!player.court) return null
        const c = toSvg(player.court)
        const color = PLAYER_COLORS[player.id]
        return (
          <g key={player.id}>
            <circle cx={c.x} cy={c.y} r={5.5} fill={color} stroke="#081018" strokeWidth={1} />
            <text x={c.x + 7} y={c.y + 3} fill="#e8eef7" fontSize={8}>
              {player.id.endsWith('left') ? (player.id.startsWith('near') ? '近左' : '遠左') : player.id.startsWith('near') ? '近右' : '遠右'}
            </text>
          </g>
        )
      })}
    </svg>
  )
}
