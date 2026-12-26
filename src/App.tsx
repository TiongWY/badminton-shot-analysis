import { useEffect, useRef, useState } from 'react'
import { AnalysisPanels } from './components/AnalysisPanels'
import { CourtBoard } from './components/CourtBoard'
import { VideoStage } from './components/VideoStage'
import { defaultNormalizedCorners, isUsableCalibration } from './lib/calibration'
import { useCamera } from './hooks/useCamera'
import { emptyLiveRally, mergePlayerTrackUpdates, useTrackingLoop } from './hooks/useTrackingLoop'
import { applyManualShot, recomputeRecoveries } from './lib/analysis'
import { isInBounds } from './lib/court'
import { demoDuration, generateDemoMatch } from './lib/demo/generateDemoMatch'
import { downloadText, sessionToCsv, sessionToJson } from './lib/exportMatch'
import { createId } from './lib/ids'
import { deleteSession, listSessions, loadSession, saveSession } from './lib/persistence'
import { classifyShot } from './lib/shotClassification'
import { liveTacticalCue } from './lib/tactics'
import { filterShotsWithinDuration, TRAJECTORY_VIEW_LABELS, type TrajectoryViewMode } from './lib/trajectoryView'
import { estimateCourtCornersFromVideo } from './lib/tracking/autoCourt'
import type {
  AnalysisTab,
  Calibration,
  CourtFormat,
  HeatmapFilter,
  InputMode,
  MatchSession,
  PlayerId,
  Point,
  PointLossCause,
  Rally,
  Shot,
  ShotType,
} from './types'
import { CAUSE_LABELS, PLAYER_LABELS, SHOT_LABELS } from './types'
import './App.css'

const FRAME = 1 / 30

export default function App() {
  const [format, setFormat] = useState<CourtFormat>('singles')
  const [mode, setMode] = useState<InputMode>('demo')
  const [session, setSession] = useState<MatchSession>(() => generateDemoMatch('singles'))
  const [time, setTime] = useState(0)
  const [playing, setPlaying] = useState(true)
  const [speed, setSpeed] = useState(1)
  const [tab, setTab] = useState<AnalysisTab>('trajectory')
  const [showHeatmap, setShowHeatmap] = useState(true)
  const [showMovement, setShowMovement] = useState(true)
  const [showCoverage, setShowCoverage] = useState(false)
  const [heatmapFilter, setHeatmapFilter] = useState<HeatmapFilter>({})
  const [calibrating, setCalibrating] = useState(false)
  const [calibrated, setCalibrated] = useState(true)
  const [showBroadcast, setShowBroadcast] = useState(true)
  const [trajectoryView, setTrajectoryView] = useState<TrajectoryViewMode>('rally')
  const [highlightShotId, setHighlightShotId] = useState<string | undefined>()
  const [tagging, setTagging] = useState(false)
  const [tagPoints, setTagPoints] = useState<Point[]>([])
  const [tagType, setTagType] = useState<ShotType>('clear')
  const [tagPlayer, setTagPlayer] = useState<PlayerId>('near-left')
  const [tagCause, setTagCause] = useState<PointLossCause>('unknown')
  const [uploadUrl, setUploadUrl] = useState<string | null>(null)
  const [saved, setSaved] = useState<Array<Pick<MatchSession, 'id' | 'name' | 'format' | 'createdAt'>>>([])
  const [status, setStatus] = useState('已載入內建範例球局，可直接檢視全部分析模組。')
  const uploadVideoRef = useRef<HTMLVideoElement | null>(null)
  const uploadInputRef = useRef<HTMLInputElement | null>(null)
  const camera = useCamera(mode === 'camera')
  const [uploadDuration, setUploadDuration] = useState(30)
  const [uploadSize, setUploadSize] = useState({ width: 1280, height: 720 })
  const [mediaSource, setMediaSource] = useState<HTMLVideoElement | null>(null)

  const duration = mode === 'demo' ? demoDuration(session) : uploadDuration
  const trackingReady = mode === 'demo' || calibrated

  useEffect(() => {
    void listSessions().then(setSaved).catch(() => undefined)
  }, [])

  useEffect(() => {
    if (mode !== 'demo' || !playing) return
    let raf = 0
    let last = performance.now()
    const tick = (now: number) => {
      const dt = ((now - last) / 1000) * speed
      last = now
      setTime((prev) => {
        const next = prev + dt
        return next >= duration ? 0 : next
      })
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [mode, playing, speed, duration])

  useEffect(() => {
    const video = uploadVideoRef.current
    if (!video || mode !== 'upload') return
    video.playbackRate = speed
    if (playing) void video.play().catch(() => undefined)
    else video.pause()
  }, [mode, playing, speed, uploadUrl])

  useEffect(() => {
    const video = uploadVideoRef.current
    if (!video || mode !== 'upload') return
    const onTime = () => setTime(video.currentTime)
    const onMeta = () => {
      setUploadDuration(Number.isFinite(video.duration) ? video.duration : 30)
      setUploadSize({ width: video.videoWidth || 1280, height: video.videoHeight || 720 })
      setMediaSource(video)
    }
    let calibStarted = false
    const onSeekedForCalib = () => {
      applyAutoCalibration(estimateCourtCornersFromVideo(video), 'upload')
      video.removeEventListener('seeked', onSeekedForCalib)
      // Return to the start after sampling a mid-clip frame.
      try {
        video.currentTime = 0
        setTime(0)
      } catch {
        // Ignore seek errors on unfinished media.
      }
    }
    const onMetaCalib = () => {
      onMeta()
      if (calibStarted) return
      calibStarted = true
      // Sample a mid-clip frame so title cards are less likely to poison auto-calibration.
      const target = Number.isFinite(video.duration) && video.duration > 4 ? Math.min(8, video.duration * 0.35) : 0.2
      video.addEventListener('seeked', onSeekedForCalib)
      try {
        video.currentTime = target
      } catch {
        applyAutoCalibration(estimateCourtCornersFromVideo(video), 'upload')
      }
    }
    video.addEventListener('timeupdate', onTime)
    video.addEventListener('loadedmetadata', onMetaCalib)
    if (video.readyState >= 1) onMetaCalib()
    return () => {
      video.removeEventListener('timeupdate', onTime)
      video.removeEventListener('loadedmetadata', onMetaCalib)
      video.removeEventListener('seeked', onSeekedForCalib)
    }
  }, [mode, uploadUrl])

  useEffect(() => {
    if (mode === 'camera') setMediaSource(camera.videoRef.current)
    else if (mode !== 'upload') setMediaSource(null)
  }, [mode, camera.stream, camera.videoRef])

  // Live camera: attempt automatic court calibration once frames are available.
  useEffect(() => {
    if (mode !== 'camera' || !camera.stream || calibrated) return
    const video = camera.videoRef.current
    if (!video) return

    let cancelled = false
    let attempts = 0
    const maxAttempts = 20

    const tryCalibrate = () => {
      if (cancelled) return
      if (video.videoWidth < 8 || video.readyState < 2) {
        attempts += 1
        if (attempts < maxAttempts) window.setTimeout(tryCalibrate, 150)
        else applyAutoCalibration(null, 'camera')
        return
      }
      const corners = estimateCourtCornersFromVideo(video)
      if (corners) {
        applyAutoCalibration(corners, 'camera')
        return
      }
      attempts += 1
      if (attempts < maxAttempts) window.setTimeout(tryCalibrate, 200)
      else applyAutoCalibration(null, 'camera')
    }

    const timer = window.setTimeout(tryCalibrate, 250)
    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [mode, camera.stream, calibrated, camera.videoRef])

  const tracking = useTrackingLoop({
    enabled: mode !== 'demo' && playing && trackingReady,
    source: mediaSource,
    sourceWidth: mode === 'camera' ? camera.width || 1280 : uploadSize.width,
    sourceHeight: mode === 'camera' ? camera.height || 720 : uploadSize.height,
    calibration: session.calibration,
    format,
    mediaTime: time,
    durationSec: duration,
    calibrated: trackingReady,
  })

  useEffect(() => {
    if (mode === 'demo' || tracking.autoShots.length === 0) return
    setSession((prev) => {
      const incoming = filterShotsWithinDuration(tracking.autoShots, duration).filter((shot) => {
        const known = prev.shots.some(
          (s) => Math.abs(s.t - shot.t) < 0.12 && Math.hypot(s.landing.x - shot.landing.x, s.landing.y - shot.landing.y) < 0.45,
        )
        return !known
      })
      if (incoming.length === 0) return prev

      const shots = filterShotsWithinDuration([...prev.shots, ...incoming], duration).sort((a, b) => a.t - b.t)
      const rallyMap = new Map(prev.rallies.map((r) => [r.id, { ...r, shotIds: [...r.shotIds] }]))
      for (const shot of incoming) {
        const existing = rallyMap.get(shot.rallyId)
        if (existing) {
          if (!existing.shotIds.includes(shot.id)) existing.shotIds.push(shot.id)
          existing.endT = Math.max(existing.endT, shot.t)
          existing.startT = Math.min(existing.startT, shot.t)
        } else {
          const index = rallyMap.size + 1
          rallyMap.set(shot.rallyId, {
            id: shot.rallyId,
            index,
            shotIds: [shot.id],
            winner: null,
            pointLossCause: 'unknown',
            startT: shot.t,
            endT: shot.t,
          })
        }
      }
      const rallies = [...rallyMap.values()].sort((a, b) => a.startT - b.startT)
      const next = { ...prev, shots, rallies }
      return { ...next, recoveries: recomputeRecoveries(next) }
    })
  }, [mode, tracking.autoShots, duration])

  useEffect(() => {
    if (mode === 'demo' || tracking.playerUpdates.length === 0) return
    setSession((prev) => ({
      ...prev,
      tracks: mergePlayerTrackUpdates(prev.tracks, tracking.playerUpdates),
    }))
  }, [mode, tracking.playerUpdates])

  useEffect(() => {
    if (mode === 'demo') return
    setSession((prev) => {
      const filtered = filterShotsWithinDuration(prev.shots, duration)
      if (filtered.length === prev.shots.length) return prev
      const next = { ...prev, shots: filtered }
      return { ...next, recoveries: recomputeRecoveries(next) }
    })
  }, [mode, duration])

  const displayShots = filterShotsWithinDuration(session.shots, duration)
  const lastShot = [...displayShots].reverse().find((s) => s.t <= time + 0.05) ?? displayShots[displayShots.length - 1]
  const lastRecovery = session.recoveries.find((r) => r.shotId === lastShot?.id)
  const liveCue = !trackingReady
    ? '正在自動估測場地，或請拖曳四角後按「完成校正」才會開始追蹤與繪製球路。'
    : lastShot
      ? liveTacticalCue({
          lastShotType: lastShot.type,
          recoveryTimeSec: lastRecovery?.timeSec ?? (lastRecovery && !lastRecovery.recovered ? 1.8 : 0.7),
          landingInBounds: lastShot.inBounds,
          format,
        })
      : '等待第一拍開始；場地已校正後即可分析。'

  const confidence =
    mode === 'demo'
      ? session.shots.reduce((s, shot) => s + shot.confidence, 0) / Math.max(1, session.shots.length)
      : tracking.snapshot.shuttleConfidence

  const switchFormat = (next: CourtFormat) => {
    setFormat(next)
    if (mode === 'demo') {
      const demo = generateDemoMatch(next)
      setSession(demo)
      setTime(0)
      setHighlightShotId(undefined)
      setStatus(`已切換為${next === 'singles' ? '單打' : '雙打'}範例球局。`)
    } else {
      setSession((prev) => ({ ...prev, format: next }))
    }
  }

  const freshLiveSession = (next: InputMode): MatchSession => ({
    id: createId('session'),
    name: next === 'camera' ? '即時鏡頭分析' : '上傳影片分析',
    createdAt: Date.now(),
    format,
    mode: next,
    calibration: { imageCorners: defaultNormalizedCorners() },
    shots: [],
    rallies: [emptyLiveRally(1)],
    tracks: {},
    recoveries: [],
    score: { near: 0, far: 0 },
  })

  const switchMode = (next: InputMode) => {
    setMode(next)
    setPlaying(next === 'demo')
    setTime(0)
    setHighlightShotId(undefined)
    if (next === 'demo') {
      setCalibrating(false)
      setCalibrated(true)
      const demo = generateDemoMatch(format)
      setSession(demo)
      setStatus('已載入內建範例球局。')
    } else {
      setCalibrating(true)
      setCalibrated(false)
      setShowMovement(false)
      setShowHeatmap(false)
      setTrajectoryView('rally')
      setSession(freshLiveSession(next))
      setStatus(
        next === 'camera'
          ? '請允許鏡頭權限，系統會自動估測場地；失敗時請拖曳四角後按「完成校正」。'
          : '請選擇影片，系統會自動估測場地；失敗時請拖曳四角後按「完成校正」。',
      )
    }
  }

  const openUploadPicker = () => {
    if (mode !== 'upload') switchMode('upload')
    // Defer so the input is mounted after mode switch.
    requestAnimationFrame(() => uploadInputRef.current?.click())
  }

  /** Apply auto court corners. On success, calibration finishes immediately. */
  const applyAutoCalibration = (
    corners: Calibration['imageCorners'] | null,
    source: 'upload' | 'camera',
  ): boolean => {
    if (!corners || !isUsableCalibration(corners)) {
      setCalibrating(true)
      setCalibrated(false)
      setStatus(
        source === 'camera'
          ? '無法自動偵測場地線，請手動拖曳四角對齊球場後按「完成校正」。'
          : '無法自動偵測場地線，請手動拖曳四角對齊球場後按「完成校正」。',
      )
      return false
    }
    setSession((prev) => ({ ...prev, calibration: { imageCorners: corners } }))
    setCalibrating(false)
    setCalibrated(true)
    setStatus(
      source === 'camera'
        ? '已自動完成場地校正，可直接開始追蹤。若四角未對齊可再按「四點校正」微調。'
        : '已自動完成場地校正，可直接播放開始追蹤。若四角未對齊可再按「四點校正」微調。',
    )
    return true
  }

  const onUpload = (file: File | undefined) => {
    if (!file) return
    if (uploadUrl) URL.revokeObjectURL(uploadUrl)
    const url = URL.createObjectURL(file)
    setUploadUrl(url)
    setMode('upload')
    setPlaying(false)
    setCalibrating(true)
    setCalibrated(false)
    setShowMovement(false)
    setShowHeatmap(false)
    setTrajectoryView('rally')
    setSession(freshLiveSession('upload'))
    setTime(0)
    setStatus(`已載入影片：${file.name}。正在自動估測場地四角…`)
  }

  const finishOrToggleCalibration = () => {
    if (calibrating) {
      if (!isUsableCalibration(session.calibration.imageCorners)) {
        setStatus('校正四角距離過近或無效，請再對齊球場四角。')
        return
      }
      setCalibrating(false)
      setCalibrated(true)
      setStatus('場地校正完成，可播放開始追蹤。2D 球場預設只顯示目前回合。')
      return
    }
    // Re-open handles for manual fine-tuning without clearing calibrated state.
    setCalibrating(true)
    setStatus('調整四角對齊球場後，請再按「完成校正」。')
  }

  const commitTag = () => {
    if (tagPoints.length < 2) return
    if (!trackingReady) {
      setStatus('請先完成場地校正再手動標記。')
      return
    }
    const origin = tagPoints[0]!
    const landing = tagPoints[1]!
    const classified = classifyShot({
      origin,
      landing,
      speedMps: 30,
      durationSec: 0.7,
      peakHeight: 0.5,
      hitterSide: tagPlayer.startsWith('near') ? 'near' : 'far',
      format,
    })
    const rallyId = session.rallies[session.rallies.length - 1]?.id ?? 'manual-rally'
    const shot: Shot = {
      id: createId('manual'),
      rallyId,
      t: Math.min(time, duration),
      playerId: tagPlayer,
      type: tagType || classified.type,
      origin,
      landing,
      trajectory: [origin, landing].map((p, i) => ({ ...p, t: time + i * 0.4 })),
      speedMps: 30,
      confidence: 1,
      source: 'manual',
      inBounds: isInBounds(landing, format),
      edited: true,
    }
    setSession((prev) => {
      const next = applyManualShot(prev, shot)
      const rallies = next.rallies.map((rally, idx) =>
        idx === next.rallies.length - 1
          ? {
              ...rally,
              shotIds: [...rally.shotIds, shot.id],
              pointLossCause: tagCause,
              endT: time,
            }
          : rally,
      )
      return { ...next, rallies }
    })
    setTagPoints([])
    setTagging(false)
    setStatus('已加入手動標記球路。')
  }

  const persist = async () => {
    await saveSession(session)
    setSaved(await listSessions())
    setStatus('球局已儲存在本機。')
  }

  return (
    <div className="app" data-testid="app-root">
      <header className="topbar">
        <div>
          <p className="eyebrow">羽球戰術實驗室</p>
          <h1>羽球球路即時分析</h1>
        </div>
        <div className="top-actions">
          <div className="seg" role="group" aria-label="賽制">
            <button type="button" className={format === 'singles' ? 'active' : ''} data-testid="format-singles" onClick={() => switchFormat('singles')}>
              單打
            </button>
            <button type="button" className={format === 'doubles' ? 'active' : ''} data-testid="format-doubles" onClick={() => switchFormat('doubles')}>
              雙打
            </button>
          </div>
          <div className="seg" role="group" aria-label="輸入模式">
            <button type="button" className={mode === 'demo' ? 'active' : ''} data-testid="mode-demo" onClick={() => switchMode('demo')}>
              內建範例
            </button>
            <button type="button" className={mode === 'camera' ? 'active' : ''} data-testid="mode-camera" onClick={() => switchMode('camera')}>
              即時鏡頭
            </button>
            <button type="button" className={mode === 'upload' ? 'active' : ''} data-testid="mode-upload" onClick={openUploadPicker}>
              上傳影片
            </button>
          </div>
        </div>
      </header>

      <input
        ref={uploadInputRef}
        data-testid="upload-input"
        className="sr-only-file"
        type="file"
        accept="video/mp4,video/webm,video/quicktime,.mov,.mp4,.webm"
        onChange={(e) => {
          onUpload(e.target.files?.[0])
          e.target.value = ''
        }}
      />

      <div className="cue-banner" data-testid="live-cue">
        {liveCue}
      </div>
      <p className="status-line">{status}</p>

      <main className="layout">
        <section className="stage-col">
          <VideoStage
            mode={mode}
            session={{ ...session, shots: displayShots }}
            time={time}
            format={format}
            calibration={session.calibration}
            calibrating={calibrating}
            cameraVideoRef={camera.videoRef}
            uploadVideoRef={uploadVideoRef}
            uploadUrl={uploadUrl}
            cameraError={camera.error}
            trackingConfidence={confidence}
            showBroadcast={showBroadcast}
            durationSec={duration}
            onCornersChange={(corners) =>
              setSession((prev) => ({ ...prev, calibration: { imageCorners: corners } }))
            }
            onStageClick={(_image, court) => {
              if (!tagging || !court) return
              setTagPoints((prev) => (prev.length >= 2 ? [court] : [...prev, court]))
            }}
          />

          <div className="controls">
            <button type="button" data-testid="play-pause" onClick={() => setPlaying((v) => !v)}>
              {playing ? '暫停' : '開始'}
            </button>
            <button
              type="button"
              className={showBroadcast ? 'active' : ''}
              data-testid="toggle-broadcast"
              onClick={() => setShowBroadcast((v) => !v)}
            >
              {showBroadcast ? '隱藏轉播疊圖' : '顯示轉播疊圖'}
            </button>
            <button type="button" data-testid="speed-025" onClick={() => setSpeed(0.25)}>
              0.25x
            </button>
            <button type="button" data-testid="speed-05" onClick={() => setSpeed(0.5)}>
              0.5x
            </button>
            <button type="button" data-testid="speed-1" onClick={() => setSpeed(1)}>
              1x
            </button>
            <button
              type="button"
              data-testid="frame-prev"
              onClick={() => stepFrame(-1, mode, uploadVideoRef.current, setTime, duration)}
            >
              上一幀
            </button>
            <button
              type="button"
              data-testid="frame-next"
              onClick={() => stepFrame(1, mode, uploadVideoRef.current, setTime, duration)}
            >
              下一幀
            </button>
            <button type="button" data-testid="toggle-calibration" onClick={finishOrToggleCalibration}>
              {calibrating ? '完成校正' : '四點校正'}
            </button>
            {mode === 'camera' && (
              <>
                <button type="button" data-testid="switch-camera" onClick={camera.switchCamera}>
                  切換鏡頭
                </button>
                <button
                  type="button"
                  data-testid="record-toggle"
                  onClick={() => (camera.recording ? camera.stopRecording() : camera.startRecording())}
                >
                  {camera.recording ? '停止錄影' : '開始錄影'}
                </button>
                <span className="meta" data-testid="camera-meta">
                  {camera.fps || tracking.snapshot.fps} FPS · {camera.width}×{camera.height}
                </span>
              </>
            )}
            {mode === 'upload' && (
              <button type="button" className="file-btn" data-testid="choose-video" onClick={() => uploadInputRef.current?.click()}>
                選擇影片
              </button>
            )}
          </div>

          <div className="timeline">
            <input
              data-testid="timeline"
              type="range"
              min={0}
              max={duration}
              step={0.01}
              value={Math.min(time, duration)}
              onChange={(e) => {
                const next = Number(e.target.value)
                setTime(next)
                if (uploadVideoRef.current && mode === 'upload') uploadVideoRef.current.currentTime = next
              }}
            />
            <div className="markers">
              {session.rallies.map((rally) => (
                <button
                  key={rally.id}
                  type="button"
                  className="marker rally"
                  style={{ left: `${(rally.startT / Math.max(duration, 0.1)) * 100}%` }}
                  onClick={() => setTime(rally.startT)}
                  title={`第 ${rally.index} 回合`}
                />
              ))}
              {displayShots.map((shot) => (
                <span
                  key={shot.id}
                  className="marker shot"
                  style={{ left: `${(shot.t / Math.max(duration, 0.1)) * 100}%` }}
                />
              ))}
            </div>
            <p className="meta">
              {time.toFixed(2)}s / {duration.toFixed(2)}s · {speed}x
              {!trackingReady ? ' · 等待場地校正' : ''}
            </p>
          </div>

          <div className="tagger" data-testid="shot-tagger">
            <button type="button" data-testid="start-tag" onClick={() => { setTagging(true); setTagPoints([]) }}>
              手動標記球路
            </button>
            <span>{tagging ? `請點擊起點與落點（${tagPoints.length}/2）` : '自動追蹤不穩時可手動補正'}</span>
            <select value={tagPlayer} onChange={(e) => setTagPlayer(e.target.value as PlayerId)}>
              {(format === 'singles' ? (['near-left', 'far-left'] as PlayerId[]) : (['near-left', 'near-right', 'far-left', 'far-right'] as PlayerId[])).map((id) => (
                <option key={id} value={id}>
                  {PLAYER_LABELS[id]}
                </option>
              ))}
            </select>
            <select value={tagType} onChange={(e) => setTagType(e.target.value as ShotType)} data-testid="tag-shot-type">
              {Object.entries(SHOT_LABELS).map(([id, label]) => (
                <option key={id} value={id}>
                  {label}
                </option>
              ))}
            </select>
            <select value={tagCause} onChange={(e) => setTagCause(e.target.value as PointLossCause)}>
              {Object.entries(CAUSE_LABELS).map(([id, label]) => (
                <option key={id} value={id}>
                  {label}
                </option>
              ))}
            </select>
            <button type="button" data-testid="commit-tag" onClick={commitTag} disabled={tagPoints.length < 2}>
              確認標記
            </button>
          </div>
        </section>

        <section className="court-col">
          <div className="court-head">
            <h2>2D 球場 · {format === 'singles' ? '單打邊線' : '雙打邊線'}</h2>
            <p>BWF 13.4m × {format === 'singles' ? '5.18m' : '6.1m'}</p>
          </div>
          <div className="seg trajectory-view" role="group" aria-label="軌跡顯示範圍">
            {(Object.keys(TRAJECTORY_VIEW_LABELS) as TrajectoryViewMode[]).map((id) => (
              <button
                key={id}
                type="button"
                className={trajectoryView === id ? 'active' : ''}
                data-testid={`trajectory-view-${id}`}
                onClick={() => setTrajectoryView(id)}
              >
                {TRAJECTORY_VIEW_LABELS[id]}
              </button>
            ))}
          </div>
          {!trackingReady && (
            <p className="court-wait" data-testid="court-wait-calibration">
              完成場地校正後才會繪製分析球路。
            </p>
          )}
          <CourtBoard
            session={{ ...session, shots: displayShots }}
            time={time}
            format={format}
            showHeatmap={showHeatmap}
            heatmapFilter={heatmapFilter}
            showMovement={showMovement}
            showCoverage={showCoverage}
            highlightShotId={highlightShotId}
            liveShuttle={mode === 'demo' || !trackingReady ? null : tracking.snapshot.shuttle}
            tagging={tagging}
            tagPoints={tagPoints}
            showTrajectories={trackingReady}
            trajectoryView={trajectoryView}
            durationSec={duration}
            onCourtClick={(court) => {
              if (!tagging) return
              setTagPoints((prev) => (prev.length >= 2 ? [court] : [...prev, court]))
            }}
          />
          <div className="session-tools">
            <button type="button" data-testid="save-session" onClick={() => void persist()}>
              儲存球局
            </button>
            <button
              type="button"
              data-testid="export-json"
              onClick={() => downloadText(`${session.name}.json`, sessionToJson(session), 'application/json')}
            >
              匯出 JSON
            </button>
            <button
              type="button"
              data-testid="export-csv"
              onClick={() => downloadText(`${session.name}.csv`, sessionToCsv(session), 'text/csv')}
            >
              匯出 CSV
            </button>
          </div>
          {saved.length > 0 && (
            <ul className="saved-list" data-testid="saved-sessions">
              {saved.map((item) => (
                <li key={item.id}>
                  <button
                    type="button"
                    onClick={() => {
                      void loadSession(item.id).then((loaded) => {
                        if (!loaded) return
                        setSession(loaded)
                        setFormat(loaded.format)
                        setMode(loaded.mode)
                        setCalibrated(loaded.mode === 'demo')
                        setCalibrating(loaded.mode !== 'demo')
                        setStatus(`已載入儲存球局：${loaded.name}`)
                      })
                    }}
                  >
                    {item.name}
                  </button>
                  <button type="button" onClick={() => void deleteSession(item.id).then(() => listSessions().then(setSaved))}>
                    刪除
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      </main>

      <AnalysisPanels
        tab={tab}
        session={{ ...session, shots: displayShots }}
        format={format}
        heatmapFilter={heatmapFilter}
        showHeatmap={showHeatmap}
        showMovement={showMovement}
        showCoverage={showCoverage}
        selectedShotId={highlightShotId}
        onTab={setTab}
        onHeatmap={setShowHeatmap}
        onMovement={setShowMovement}
        onCoverage={setShowCoverage}
        onFilter={setHeatmapFilter}
        onSelectShot={(shot) => {
          setHighlightShotId(shot.id)
          setTime(shot.t)
        }}
        onSelectRally={(rally: Rally) => setTime(rally.startT)}
        onEditShot={(shotId, type) =>
          setSession((prev) => ({
            ...prev,
            shots: prev.shots.map((shot) => (shot.id === shotId ? { ...shot, type, edited: true } : shot)),
          }))
        }
        onTagRally={(rallyId, winner, cause) =>
          setSession((prev) => ({
            ...prev,
            rallies: prev.rallies.map((rally) =>
              rally.id === rallyId ? { ...rally, winner, pointLossCause: cause } : rally,
            ),
          }))
        }
      />
    </div>
  )
}

function stepFrame(
  dir: number,
  mode: InputMode,
  video: HTMLVideoElement | null,
  setTime: (fn: (t: number) => number) => void,
  duration: number,
): void {
  setTime((prev) => {
    const next = Math.min(duration, Math.max(0, prev + dir * FRAME))
    if (mode === 'upload' && video) video.currentTime = next
    return next
  })
}
