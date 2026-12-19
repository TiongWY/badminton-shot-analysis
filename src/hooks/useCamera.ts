import { useCallback, useEffect, useRef, useState } from 'react'

export type FacingMode = 'environment' | 'user'

export interface CameraState {
  stream: MediaStream | null
  error: string | null
  facingMode: FacingMode
  fps: number
  width: number
  height: number
  recording: boolean
}

export function useCamera(enabled: boolean) {
  const videoRef = useRef<HTMLVideoElement | null>(null)
  const recorderRef = useRef<MediaRecorder | null>(null)
  const chunksRef = useRef<Blob[]>([])
  const [facingMode, setFacingMode] = useState<FacingMode>('environment')
  const [stream, setStream] = useState<MediaStream | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [fps, setFps] = useState(0)
  const [size, setSize] = useState({ width: 0, height: 0 })
  const [recording, setRecording] = useState(false)
  const [recordedUrl, setRecordedUrl] = useState<string | null>(null)

  const stopStream = useCallback(() => {
    stream?.getTracks().forEach((track) => track.stop())
    setStream(null)
  }, [stream])

  useEffect(() => {
    if (!enabled) {
      stopStream()
      return
    }
    let cancelled = false
    let local: MediaStream | null = null

    async function start() {
      setError(null)
      if (!navigator.mediaDevices?.getUserMedia) {
        setError('此瀏覽器不支援鏡頭存取，請改用上傳影片或內建範例。')
        return
      }
      try {
        local = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: {
            facingMode: { ideal: facingMode },
            width: { ideal: 1280 },
            height: { ideal: 720 },
            frameRate: { ideal: 30 },
          },
        })
        if (cancelled) {
          local.getTracks().forEach((t) => t.stop())
          return
        }
        setStream(local)
        const track = local.getVideoTracks()[0]
        const settings = track?.getSettings()
        setSize({ width: settings?.width ?? 0, height: settings?.height ?? 0 })
        setFps(Math.round(settings?.frameRate ?? 0))
      } catch (err) {
        const name = err instanceof DOMException ? err.name : ''
        if (name === 'NotAllowedError') {
          setError('鏡頭權限被拒絕。請允許相機後重試，或改用上傳影片／內建範例。')
        } else if (name === 'NotFoundError') {
          setError('找不到可用鏡頭。請改用上傳影片或內建範例球局。')
        } else {
          setError('無法啟動鏡頭。請改用上傳影片或內建範例。')
        }
      }
    }

    void start()
    return () => {
      cancelled = true
      local?.getTracks().forEach((t) => t.stop())
    }
    // stopStream is intentionally omitted to avoid restart loops
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, facingMode])

  useEffect(() => {
    const video = videoRef.current
    if (!video) return
    video.srcObject = stream
    if (stream) void video.play().catch(() => undefined)
  }, [stream])

  const switchCamera = useCallback(() => {
    setFacingMode((prev) => (prev === 'environment' ? 'user' : 'environment'))
  }, [])

  const startRecording = useCallback(() => {
    if (!stream) return
    chunksRef.current = []
    const mime = MediaRecorder.isTypeSupported('video/webm;codecs=vp9')
      ? 'video/webm;codecs=vp9'
      : 'video/webm'
    const recorder = new MediaRecorder(stream, { mimeType: mime })
    recorder.ondataavailable = (e) => {
      if (e.data.size > 0) chunksRef.current.push(e.data)
    }
    recorder.onstop = () => {
      const blob = new Blob(chunksRef.current, { type: 'video/webm' })
      setRecordedUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev)
        return URL.createObjectURL(blob)
      })
    }
    recorder.start()
    recorderRef.current = recorder
    setRecording(true)
  }, [stream])

  const stopRecording = useCallback(() => {
    recorderRef.current?.stop()
    recorderRef.current = null
    setRecording(false)
  }, [])

  return {
    videoRef,
    stream,
    error,
    facingMode,
    fps,
    width: size.width,
    height: size.height,
    recording,
    recordedUrl,
    switchCamera,
    startRecording,
    stopRecording,
  }
}
