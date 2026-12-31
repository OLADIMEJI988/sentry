// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it } from 'vitest'
import { analyzeAsset } from './analysis/analyze'
import { contextFromInsight, observe } from './analysis/checks'
import { buildInsights } from './analysis/insights'
import { AssetInsights } from './components/AssetContext'
import type { OrgAsset, Reading } from './types'

// A range breach and a movement against the baseline can point in opposite directions.
const DAY = 864e5, NOW = Date.UTC(2026, 10, 3, 12)
afterEach(cleanup)

async function insight(values: number[]) {
  const asset: OrgAsset = { id: 'P-1', name: 'Pump', type: 'Pump', manufacturer: '', model: '', serial: '', location: '', system: '', criticality: 'Medium', lifecycle: 'Active', intervalDays: 1, createdAt: 0, signals: [{ name: 'Flow', unit: 'L/min', lo: 200, hi: 600 }] }
  const readings: Reading[] = values.map((v, k) => ({ id: `r${k}`, assetId: 'P-1', at: NOW - (values.length - 1 - k) * DAY, values: { Flow: v } }))
  const ins = buildInsights({ assets: [asset], readings, analyses: { 'P-1': await analyzeAsset(asset, readings, NOW) }, investigations: [], maintenance: [] }, NOW)
  return { ins, i: ins.byAsset.get('P-1')! }
}

describe('investigation check wording', () => {
  it.each([
    [[700, 700, 700, 700, 700, 650], 'Flow is 650 L/min, above its expected range (200–600 L/min) and 7% below its baseline'],
    [[100, 100, 100, 100, 100, 150], 'Flow is 150 L/min, below its expected range (200–600 L/min) and 50% above its baseline'],
  ])('states range and baseline directions separately for %j', async (values, text) => {
    const { i } = await insight(values)
    expect(observe(contextFromInsight(i, [], [], NOW).signals[0])).toBe(text)
  })
})

describe('"What\'s changed" timeline wording', () => {
  const show = async (values: number[]) => {
    const { i, ins } = await insight(values)
    render(<MemoryRouter><AssetInsights i={i} ins={ins} maintenance={[]} /></MemoryRouter>)
  }

  it.each([
    [[700, 700, 700, 700, 700, 650], 'above'],
    [[100, 100, 100, 100, 100, 150], 'below'],
    [[650, 650, 650, 650, 650, 650], 'above'], // out of range but has not moved at all
  ])('does not claim a baseline direction that the readings %j do not show', async (values, side) => {
    await show(values)
    expect(screen.getByText(`Flow was ${side} its expected range from this point.`)).toBeTruthy()
    expect(screen.queryByText(/relative to its baseline/)).toBeNull()
  })

  it('keeps the baseline sentence when its direction agrees with the range breach', async () => {
    await show([650, 650, 650, 650, 650, 700])
    expect(screen.getByText('Flow began increasing relative to its baseline.')).toBeTruthy()
  })
})
