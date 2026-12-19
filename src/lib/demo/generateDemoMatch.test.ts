import { describe, expect, it } from 'vitest'
import { generateDemoMatch } from './generateDemoMatch'
import { sessionToCsv, sessionToJson } from '../exportMatch'
import { generateTacticalReport } from '../tactics'

describe('generateDemoMatch', () => {
  it('builds a singles session with rallies, shots, and recoveries', () => {
    const session = generateDemoMatch('singles', 7)
    expect(session.format).toBe('singles')
    expect(session.shots.length).toBeGreaterThan(20)
    expect(session.rallies.length).toBeGreaterThanOrEqual(8)
    expect(session.tracks['near-left']?.samples.length).toBeGreaterThan(10)
    expect(session.tracks['far-left']?.samples.length).toBeGreaterThan(10)
    expect(session.recoveries.length).toBe(session.shots.length)
    const nearTimes = session.recoveries
      .filter((event) => event.playerId === 'near-left' && event.timeSec !== null)
      .map((event) => event.timeSec!)
    const avg = nearTimes.reduce((a, b) => a + b, 0) / Math.max(1, nearTimes.length)
    expect(avg).toBeGreaterThan(0.4)
    expect(nearTimes.every((time) => time < 2.2)).toBe(true)
    const report = generateTacticalReport(session)
    expect(report.recommendations.length).toBeGreaterThan(0)
  })

  it('builds a doubles session with four player tracks', () => {
    const session = generateDemoMatch('doubles', 9)
    expect(session.tracks['near-right']).toBeDefined()
    expect(session.tracks['far-right']).toBeDefined()
    expect(session.shots.some((s) => s.playerId === 'near-right' || s.playerId === 'far-right')).toBe(true)
  })
})

describe('exportMatch', () => {
  it('serializes JSON and CSV with Traditional Chinese labels', () => {
    const session = generateDemoMatch('singles', 3)
    const json = sessionToJson(session)
    const csv = sessionToCsv(session)
    expect(json).toContain('內建範例')
    expect(csv.split('\n')[0]).toContain('shot_type')
    expect(csv).toMatch(/高遠球|殺球|切球|網前球|平抽球|挑球/)
  })
})
