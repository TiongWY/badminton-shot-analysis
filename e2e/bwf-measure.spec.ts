import { expect, test, type Page } from '@playwright/test'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import fs from 'node:fs'

const uploads = '/home/ubuntu/.cursor/projects/agent-repos-badminton-shot-analysis/uploads'
const artifacts = '/opt/cursor/artifacts'

function resolveClip(id: string, legacyName: string, freshName: string): string {
  const fresh = path.join(uploads, freshName)
  const legacy = path.join(uploads, legacyName)
  if (fs.existsSync(fresh)) return fresh
  return legacy
}

const clips = [
  {
    id: 'sRgBbJ2I4eg',
    file: resolveClip('sRgBbJ2I4eg', 'sRgBbJ2I4eg_9c2e.mp4', 'sRgBbJ2I4eg_64e7.mp4'),
    format: 'doubles' as const,
    expectedDuration: 62.5,
  },
  {
    id: '3SW8ODk4O3c',
    file: resolveClip('3SW8ODk4O3c', '3SW8ODk4O3c_2b76.mp4', '3SW8ODk4O3c_41ba.mp4'),
    format: 'doubles' as const,
    expectedDuration: 48.1,
  },
  {
    id: 'MbY6M9sZSnI',
    file: resolveClip('MbY6M9sZSnI', 'MbY6M9sZSnI_4926.mp4', 'MbY6M9sZSnI_6a83.mp4'),
    format: 'singles' as const,
    expectedDuration: 41.3,
  },
]

async function uploadAndAutoCalibrate(page: Page, file: string, format: 'singles' | 'doubles') {
  await page.goto('/')
  if (format === 'doubles') await page.getByTestId('format-doubles').click()
  else await page.getByTestId('format-singles').click()

  const chooserPromise = page.waitForEvent('filechooser')
  await page.getByTestId('mode-upload').click()
  const chooser = await chooserPromise
  await chooser.setFiles(file)

  await expect(page.getByTestId('upload-video')).toBeVisible()
  // Successful auto-calibration finishes without pressing 「完成校正」.
  await expect(page.getByTestId('court-wait-calibration')).toHaveCount(0, { timeout: 8000 })
  await expect(page.getByTestId('toggle-calibration')).toHaveText('四點校正')
  await expect(page.getByTestId('calibration-handle-0')).toHaveCount(0)
}

async function playThrough(page: Page, durationSec: number) {
  await page.getByTestId('speed-1').click()
  await page.getByTestId('play-pause').click()
  // Cap wait so CI stays bounded; sample near end.
  const waitMs = Math.min(Math.ceil(durationSec * 1000) + 1500, 75_000)
  await page.waitForTimeout(waitMs)
  // Jump near the end to force final HUD state.
  const nearEnd = Math.max(0, durationSec - 1.5)
  await page.getByTestId('timeline').fill(String(nearEnd))
  await page.waitForTimeout(600)
}

async function collectMetrics(page: Page) {
  return page.evaluate(() => {
    const durationText = document.querySelector('.timeline .meta')?.textContent ?? ''
    const durationMatch = durationText.match(/([\d.]+)s\s*\/\s*([\d.]+)s/)
    const time = durationMatch ? Number(durationMatch[1]) : null
    const duration = durationMatch ? Number(durationMatch[2]) : null
    const confidenceText = document.querySelector('[data-testid="tracking-confidence"]')?.textContent ?? ''
    const confidenceMatch = confidenceText.match(/([\d.]+)%/)
    const confidence = confidenceMatch ? Number(confidenceMatch[1]) : null
    const rallyCountText = document.querySelector('[data-testid="broadcast-rally-count"]')?.textContent?.trim() ?? ''
    const rallyCount = rallyCountText === '—' || rallyCountText === '' ? null : Number(rallyCountText)
    const shotTimes = Array.from(document.querySelectorAll('.shot-list li button')).map((el) => {
      const m = el.textContent?.match(/([\d.]+)s/)
      return m ? Number(m[1]) : null
    })
    const distances = Array.from(document.querySelectorAll('[data-testid^="broadcast-distance-"]')).map(
      (el) => el.textContent?.trim() ?? '',
    )
    const blankDashDistances = distances.filter((d) => d === '—').length
    const noTrackDistances = distances.filter((d) => d.includes('尚無追蹤')).length
    const numericDistances = distances.filter((d) => /\d/.test(d)).length
    return {
      time,
      duration,
      confidence,
      rallyCount,
      shotTimes: shotTimes.filter((t): t is number => t != null),
      distances,
      blankDashDistances,
      noTrackDistances,
      numericDistances,
      trajectoryViewRallyActive: !!document.querySelector('[data-testid="trajectory-view-rally"].active'),
    }
  })
}

test.describe('BWF clip measurement', () => {
  test.describe.configure({ mode: 'serial', timeout: 180_000 })

  test.beforeEach(() => {
    test.skip(!clips.every((c) => fs.existsSync(c.file)), 'BWF upload fixtures are not present on this machine')
  })

  test('upload controls open file picker in one step', async ({ page }, testInfo) => {
    fs.mkdirSync(artifacts, { recursive: true })
    await page.goto('/')
    await page.locator('.top-actions').screenshot({
      path: path.join(artifacts, `upload-controls-demo-${testInfo.project.name}.png`),
    })
    const chooserPromise = page.waitForEvent('filechooser')
    await page.getByTestId('mode-upload').click()
    const chooser = await chooserPromise
    expect(chooser).toBeTruthy()
    await chooser.setFiles(clips[0]!.file)
    await expect(page.getByTestId('choose-video')).toBeVisible()
    await page.locator('.top-actions').screenshot({
      path: path.join(artifacts, `upload-controls-upload-mode-${testInfo.project.name}.png`),
    })
    await page.locator('.controls').screenshot({
      path: path.join(artifacts, `upload-choose-video-${testInfo.project.name}.png`),
    })
  })

  for (const clip of clips) {
    test(`measures ${clip.id}`, async ({ page }, testInfo) => {
      test.skip(testInfo.project.name !== 'desktop', 'Run full clip measurement on desktop only')
      fs.mkdirSync(artifacts, { recursive: true })
      // Copy user before screenshot once.
      const beforeSrc =
        '/home/ubuntu/.cursor/projects/agent-repos-badminton-shot-analysis/assets/3ccd8a88098dec1e07c7aff763fb4580d52c62c0d238a67662a43a03575830a5.png'
      if (fs.existsSync(beforeSrc) && clip.id === 'sRgBbJ2I4eg') {
        fs.copyFileSync(beforeSrc, path.join(artifacts, 'court-before-user-scribble.png'))
      }

      await uploadAndAutoCalibrate(page, clip.file, clip.format)
      await page.getByTestId('video-stage').screenshot({
        path: path.join(artifacts, `auto-calibrated-stage-${clip.id}.png`),
      })
      await page.locator('.court-col').screenshot({
        path: path.join(artifacts, `auto-calibrated-court-panel-${clip.id}.png`),
      })
      // Manual correction still available after auto-complete.
      await page.getByTestId('toggle-calibration').click()
      await expect(page.getByTestId('calibration-handle-0')).toBeVisible()
      await page.getByTestId('video-stage').screenshot({
        path: path.join(artifacts, `manual-adjust-after-auto-${clip.id}.png`),
      })
      await page.getByTestId('toggle-calibration').click()
      await expect(page.getByTestId('calibration-handle-0')).toHaveCount(0)
      await page.getByTestId('court-canvas').screenshot({
        path: path.join(artifacts, `court-after-calibrated-empty-${clip.id}.png`),
      })

      await playThrough(page, clip.expectedDuration)
      const metrics = await collectMetrics(page)

      await expect(page.getByTestId('trajectory-view-rally')).toHaveClass(/active/)
      await page.getByTestId('court-canvas').screenshot({
        path: path.join(artifacts, `court-after-default-rally-${clip.id}.png`),
      })
      await page.locator('.court-col').screenshot({
        path: path.join(artifacts, `court-panel-default-rally-${clip.id}.png`),
      })
      await page.getByTestId('trajectory-view-all').click()
      await page.waitForTimeout(200)
      await page.getByTestId('court-canvas').screenshot({
        path: path.join(artifacts, `court-after-all-view-${clip.id}.png`),
      })
      await page.getByTestId('trajectory-view-rally').click()
      await page.screenshot({
        path: path.join(artifacts, `full-after-${clip.id}-${testInfo.project.name}.png`),
        fullPage: true,
      })

      const outPath = path.join(artifacts, `metrics-${clip.id}.json`)
      fs.writeFileSync(outPath, JSON.stringify({ clip, metrics }, null, 2))

      expect(metrics.duration).not.toBeNull()
      expect(metrics.duration!).toBeGreaterThan(clip.expectedDuration - 2)
      expect(metrics.duration!).toBeLessThan(clip.expectedDuration + 2)
      expect(metrics.trajectoryViewRallyActive).toBe(true)
      expect(metrics.blankDashDistances).toBe(0)
      for (const t of metrics.shotTimes) {
        expect(t).toBeLessThanOrEqual((metrics.duration ?? clip.expectedDuration) + 0.2)
      }
      // False detections previously produced 500–800 “rally” shots on these clips.
      expect(metrics.rallyCount ?? 0).toBeLessThan(80)
    })
  }
})
