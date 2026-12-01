import type { Analysis, Condition, OrgAsset, Reading } from '../types'
import { assessSignal, DAY, DEVIATION_SHIFT, seriesOf } from './signal'

const plural = (n: number, one: string) => `${n} ${n === 1 ? one : `${one}s`}`
const fmt = (n: number) => (Math.abs(n) >= 100 ? String(Math.round(n)) : String(Math.round(n * 100) / 100))

/**
 * Deterministic rules today. This async signature is the seam where an ML/AI service can replace the implementation.
 *
 * Each signal is read from its own series (see signal.ts): outside its range or not, for how many readings in a row,
 * how far it has moved from its baseline in either direction, and whether a sustained rate of change would reach a
 * limit within a few scheduled intervals. The asset's condition then follows from explicit rules over those facts,
 * not from a sum of points, so it does not depend on how many signals an asset happens to have configured.
 *
 *   Critical                   a severe excursion that has lasted two or more readings
 *   High risk                  a severe or persistent excursion with a second signal also flagged
 *   Maintenance recommended    an excursion that has lasted two or more readings
 *   Investigation recommended  an excursion on the latest reading, or two signals drifting
 *   Monitor                    one signal drifting, projected toward a limit, or just back inside its range
 *   Normal                     nothing flagged
 *
 * High and Critical criticality escalate Monitor to Investigation and an unconfirmed severe excursion to High risk;
 * criticality never adds a persistence claim the readings do not support.
 */
export async function analyzeAsset(asset: OrgAsset, readings: Reading[], now = Date.now()): Promise<Analysis> {
  const rs = readings.filter(r => r.assetId === asset.id).sort((a, b) => a.at - b.at), last = rs[rs.length - 1]
  const sufficiency = rs.length < 3 ? 'Insufficient history' : rs.length < 8 ? 'Limited history' : 'Established baseline'
  if (!last) return { status: 'Normal', riskLevel: 'Low', findings: ['No readings recorded yet.'], supportingSignals: [], recommendedAction: 'Record the first reading to establish a starting point.', nextReadingDue: asset.createdAt, dataSufficiency: sufficiency, analyzedAt: now }
  const interval = Math.max(1, asset.intervalDays), findings: string[] = [], flagged: string[] = []
  let outsideN = 0, driftN = 0, severe = false, persistent = false, severePersistent = false
  for (const sg of asset.signals) {
    const pts = seriesOf(rs, sg.name); if (!pts.length) continue
    const a = assessSignal(sg, pts, interval), u = sg.unit ? ` ${sg.unit}` : '', notes: string[] = []
    if (a.outside) {
      outsideN++
      const sev = a.severe, per = a.consecutiveOutside >= 2
      severe ||= sev; persistent ||= per; severePersistent ||= sev && per
      notes.push(`${sg.name} ${fmt(a.latest!)}${u} is ${a.outside} its expected range (${sg.lo}–${sg.hi}${u}).`)
      if (per) { const days = Math.floor((a.at! - a.outsideSince!) / DAY); notes.push(`${sg.name} has been outside its expected range for ${plural(a.consecutiveOutside, 'reading')}${days >= 1 ? ` over ${plural(days, 'day')}` : ''}.`) }
    } else {
      const shifted = a.shift !== undefined && Math.abs(a.shift) >= DEVIATION_SHIFT
      if (shifted) notes.push(`${sg.name} has ${a.shift! > 0 ? 'increased' : 'decreased'} ${Math.round(Math.abs(a.changePct!))}% compared with its recent baseline.`)
      if (a.projection) notes.push(`At the recent rate of change, ${sg.name} could reach the ${a.projection.limit} end of its expected range in about ${Math.max(1, Math.round(a.projection.days))} day(s). This is a simple trend projection, not a validated prediction.`)
      if (a.recovered) notes.push(`${sg.name} is back within its expected range after ${plural(a.recoveredFrom, 'recent reading')} outside it.`)
      if (shifted || a.projection || a.recovered) driftN++
    }
    if (!notes.length) continue
    // A signal missing from the latest reading is still assessed from its own last value, and says so.
    if (a.at! < last.at) notes.push(`${sg.name} was not recorded in the latest reading; its value from ${plural(Math.max(1, Math.round((last.at - a.at!) / DAY)), 'day')} earlier is used.`)
    findings.push(...notes); flagged.push(sg.name)
  }
  const flaggedN = outsideN + driftN
  let status: Condition = !flaggedN ? 'Normal' : severePersistent ? 'Critical' : flaggedN >= 2 && (severe || persistent) ? 'High risk' : persistent ? 'Maintenance recommended' : outsideN || driftN >= 2 ? 'Investigation recommended' : 'Monitor'
  if (asset.criticality === 'High' || asset.criticality === 'Critical') {
    if (status === 'Monitor') status = 'Investigation recommended'
    else if (status === 'Investigation recommended' && severe) status = 'High risk'
  }
  const action: Record<Condition, string> = {
    Normal: 'No action needed. Equipment is operating within its expected pattern.',
    Monitor: 'Keep the current schedule and watch whether this change continues.',
    'Investigation recommended': 'Review recent readings and inspect the equipment. Observed behavior differs from its expected pattern.',
    'Maintenance recommended': 'Readings have stayed outside the expected range. Maintenance may be required; consider scheduling an inspection.',
    'High risk': 'Several indicators have changed. Elevated risk: arrange an engineering review soon.',
    Critical: 'Readings indicate a potentially severe condition. Immediate engineering review is recommended.',
  }
  const days = status === 'Normal' ? asset.intervalDays : status === 'Monitor' ? Math.max(1, Math.ceil(asset.intervalDays / 2)) : 1
  const riskLevel = status === 'Critical' || status === 'High risk' ? 'High' : status === 'Normal' || status === 'Monitor' ? 'Low' : 'Elevated'
  return { status, riskLevel, findings: findings.length ? findings : ['All recorded signals are within their expected ranges.'], supportingSignals: flagged, recommendedAction: action[status], nextReadingDue: now + days * DAY, dataSufficiency: sufficiency, analyzedAt: now }
}
