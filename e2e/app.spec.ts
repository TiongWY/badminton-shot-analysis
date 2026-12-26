import { expect, test, type Page } from '@playwright/test'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const fixture = path.join(path.dirname(fileURLToPath(import.meta.url)), '../public/fixtures/sample-rally.webm')

async function collectErrors(page: Page): Promise<string[]> {
  const errors: string[] = []
  page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`))
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(`console: ${msg.text()}`)
  })
  return errors
}

test.describe('羽球球路即時分析', () => {
  test('loads demo mode and renders analysis modules', async ({ page }, testInfo) => {
    const errors = await collectErrors(page)
    await page.goto('/')
    await expect(page.getByTestId('app-root')).toBeVisible()
    await expect(page.getByRole('heading', { name: '羽球球路即時分析' })).toBeVisible()
    await expect(page.getByTestId('demo-feed')).toBeVisible()
    await expect(page.getByTestId('court-canvas')).toBeVisible()
    await expect(page.getByTestId('live-cue')).not.toBeEmpty()
    await expect(page.getByTestId('tracking-confidence')).toContainText('追蹤信心')
    await expect(page.getByTestId('heatmap-toggle')).toBeChecked()
    await expect(page.getByTestId('panel-trajectory')).toBeVisible()

    await page.getByTestId('tab-movement').click()
    await expect(page.getByTestId('panel-movement')).toBeVisible()
    await expect(page.getByTestId('panel-movement')).toContainText('移動距離')
    await expect(page.getByTestId('panel-movement')).toContainText('回中')

    await page.getByTestId('tab-rallies').click()
    await expect(page.getByTestId('rally-log')).toBeVisible()
    await expect(page.getByTestId('rally-log')).toContainText('回合')
    await expect(page.getByTestId('cause-breakdown')).toBeVisible()

    await page.getByTestId('tab-tactics').click()
    await expect(page.getByTestId('tactics-report')).toBeVisible()
    await expect(page.getByTestId('tactics-report')).toContainText('戰術建議')

    await page.screenshot({
      path: testInfo.outputPath(`demo-singles-${testInfo.project.name}.png`),
      fullPage: true,
    })
    expect(errors, errors.join('\n')).toEqual([])
  })

  test('switches singles and doubles court overlays', async ({ page }) => {
    const errors = await collectErrors(page)
    await page.goto('/')
    await page.getByTestId('format-doubles').click()
    await expect(page.getByText('2D 球場 · 雙打邊線')).toBeVisible()
    await expect(page.getByText('BWF 13.4m × 6.1m')).toBeVisible()
    await page.getByTestId('tab-movement').click()
    await expect(page.getByTestId('panel-movement')).toContainText('近端右')
    await expect(page.getByTestId('panel-movement')).toContainText('遠端右')

    await page.getByTestId('format-singles').click()
    await expect(page.getByText('2D 球場 · 單打邊線')).toBeVisible()
    await expect(page.getByText('BWF 13.4m × 5.18m')).toBeVisible()
    expect(errors, errors.join('\n')).toEqual([])
  })

  test('supports playback controls, heatmap filters, and calibration handles', async ({ page }) => {
    const errors = await collectErrors(page)
    await page.goto('/')
    await page.getByTestId('play-pause').click()
    await page.getByTestId('speed-025').click()
    await page.getByTestId('speed-05').click()
    await page.getByTestId('frame-next').click()
    await page.getByTestId('frame-prev').click()
    await page.getByTestId('timeline').fill('2')
    await page.getByTestId('heatmap-shot-filter').selectOption('smash')
    await expect(page.getByTestId('calibration-handle-0')).toHaveCount(0)
    await page.getByTestId('toggle-calibration').click()
    await expect(page.getByTestId('calibration-handle-0')).toBeVisible()
    await page.getByTestId('toggle-calibration').click()
    await expect(page.getByTestId('calibration-handle-0')).toHaveCount(0)
    await page.getByTestId('start-tag').click()
    await expect(page.getByTestId('shot-tagger')).toContainText('請點擊起點與落點')
    expect(errors, errors.join('\n')).toEqual([])
  })

  test('uploads a video and runs the canvas analysis flow', async ({ page }) => {
    const errors = await collectErrors(page)
    await page.goto('/')
    const fileChooserPromise = page.waitForEvent('filechooser')
    await page.getByTestId('mode-upload').click()
    const chooser = await fileChooserPromise
    await chooser.setFiles(fixture)
    await expect(page.getByTestId('upload-video')).toBeVisible()
    // Auto-calibration may succeed (handles hide) or fail (manual confirm).
    await page.waitForTimeout(1500)
    const waiting = page.getByTestId('court-wait-calibration')
    if ((await waiting.count()) > 0) {
      await expect(page.getByTestId('calibration-handle-0')).toBeVisible()
      await page.getByTestId('toggle-calibration').click()
    }
    await expect(waiting).toHaveCount(0)
    await expect(page.getByTestId('toggle-calibration')).toHaveText('四點校正')
    await expect(page.getByTestId('trajectory-view-rally')).toHaveClass(/active/)
    // Manual correction remains available after calibration.
    await page.getByTestId('toggle-calibration').click()
    await expect(page.getByTestId('calibration-handle-0')).toBeVisible()
    await page.getByTestId('toggle-calibration').click()
    await expect(page.getByTestId('calibration-handle-0')).toHaveCount(0)
    await page.getByTestId('play-pause').click()
    await page.waitForTimeout(800)
    await expect(page.getByTestId('tracking-confidence')).toBeVisible()
    await page.getByTestId('tab-tactics').click()
    await expect(page.getByTestId('tactics-report')).toBeVisible()
    expect(errors, errors.join('\n')).toEqual([])
  })

  test('supports trajectory view modes on the 2D court', async ({ page }) => {
    const errors = await collectErrors(page)
    await page.goto('/')
    await expect(page.getByTestId('trajectory-view-rally')).toHaveClass(/active/)
    await page.getByTestId('trajectory-view-shot').click()
    await expect(page.getByTestId('trajectory-view-shot')).toHaveClass(/active/)
    await page.getByTestId('trajectory-view-all').click()
    await expect(page.getByTestId('trajectory-view-all')).toHaveClass(/active/)
    expect(errors, errors.join('\n')).toEqual([])
  })

  test('camera mode surfaces permission or device fallback', async ({ page }) => {
    const errors = await collectErrors(page)
    await page.goto('/')
    await page.getByTestId('mode-camera').click()
    await expect(page.getByTestId('switch-camera')).toBeVisible()
    await expect(page.getByTestId('camera-video')).toBeVisible()
    const fallback = page.getByTestId('camera-error')
    if (await fallback.count()) {
      await expect(fallback).toContainText(/鏡頭|範例|影片/)
    }
    expect(errors.filter((e) => !/getUserMedia|Permission|NotAllowed|camera/i.test(e))).toEqual([])
  })

  test('camera mode auto-completes calibration from a green court stream', async ({ page }) => {
    const errors = await collectErrors(page)
    await page.addInitScript(() => {
      const canvas = document.createElement('canvas')
      canvas.width = 320
      canvas.height = 180
      const ctx = canvas.getContext('2d')
      if (ctx) {
        ctx.fillStyle = '#101820'
        ctx.fillRect(0, 0, 320, 180)
        ctx.fillStyle = '#1c7a3a'
        ctx.beginPath()
        ctx.moveTo(40, 160)
        ctx.lineTo(280, 160)
        ctx.lineTo(250, 30)
        ctx.lineTo(70, 30)
        ctx.closePath()
        ctx.fill()
      }
      const stream = canvas.captureStream(15)
      Object.defineProperty(navigator, 'mediaDevices', {
        configurable: true,
        value: {
          getUserMedia: async () => stream,
        },
      })
    })
    await page.goto('/')
    await page.getByTestId('mode-camera').click()
    await expect(page.getByTestId('camera-video')).toBeVisible()
    await expect(page.getByTestId('court-wait-calibration')).toHaveCount(0, { timeout: 8000 })
    await expect(page.getByTestId('toggle-calibration')).toHaveText('四點校正')
    await page.getByTestId('toggle-calibration').click()
    await expect(page.getByTestId('calibration-handle-0')).toBeVisible()
    await page.getByTestId('toggle-calibration').click()
    await expect(page.getByTestId('calibration-handle-0')).toHaveCount(0)
    expect(errors.filter((e) => !/getUserMedia|Permission|NotAllowed|camera/i.test(e))).toEqual([])
  })

  test('broadcast overlay shows Traditional Chinese HUD and toggles', async ({ page }, testInfo) => {
    const errors = await collectErrors(page)
    await page.goto('/')
    await page.getByTestId('play-pause').click()
    await page.getByTestId('format-doubles').click()
    await page.getByTestId('timeline').fill('3')

    const overlay = page.getByTestId('broadcast-overlay')
    await expect(overlay).toBeVisible()
    await expect(overlay).toContainText('回合時間')
    await expect(overlay).toContainText('回合數')
    await expect(overlay).toContainText('擊球球速')
    await expect(overlay).toContainText('擊球紀錄')
    await expect(overlay).toContainText('場地位置')
    await expect(page.getByTestId('broadcast-mini-court')).toBeVisible()
    await expect(page.getByTestId('broadcast-court-map')).toContainText('場地位置')
    await expect(page.getByTestId('broadcast-mini-court')).toBeInViewport()
    await expect(page.getByTestId('broadcast-players')).toContainText('近端左')
    await expect(page.getByTestId('broadcast-players')).toContainText('遠端右')
    await expect(page.getByTestId('broadcast-shot-speed')).toContainText('km/h')
    // Finished calibration: handles stay hidden so they cannot cover HUD text.
    await expect(page.getByTestId('calibration-handle-0')).toHaveCount(0)

    const courtMapBox = await page.getByTestId('broadcast-court-map').boundingBox()
    const stageBox = await page.getByTestId('video-stage').boundingBox()
    expect(courtMapBox).toBeTruthy()
    expect(stageBox).toBeTruthy()
    expect(courtMapBox!.y + courtMapBox!.height).toBeLessThanOrEqual(stageBox!.y + stageBox!.height + 1)

    await page.screenshot({
      path: testInfo.outputPath(`broadcast-overlay-${testInfo.project.name}.png`),
      fullPage: false,
    })
    await page.getByTestId('video-stage').screenshot({
      path: testInfo.outputPath(`broadcast-stage-${testInfo.project.name}.png`),
    })

    await page.getByTestId('toggle-broadcast').click()
    await expect(overlay).toHaveCount(0)
    await page.getByTestId('toggle-broadcast').click()
    await expect(page.getByTestId('broadcast-overlay')).toBeVisible()

    await page.getByTestId('timeline').fill('8')
    await expect(page.getByTestId('broadcast-rally-count')).not.toHaveText('—')
    expect(errors, errors.join('\n')).toEqual([])
  })
})
