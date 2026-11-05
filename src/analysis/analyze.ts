import type { Analysis, Condition, OrgAsset, Reading } from '../types'
const DAY = 864e5
/** Deterministic rules today. This async signature is the seam where an ML/AI service can replace the implementation. */
export async function analyzeAsset(asset: OrgAsset, readings: Reading[], now = Date.now()): Promise<Analysis> {
  const rs = readings.filter(r => r.assetId === asset.id).sort((a, b) => a.at - b.at), last = rs[rs.length - 1]
  const sufficiency = rs.length < 3 ? 'Insufficient history' : rs.length < 8 ? 'Limited history' : 'Established baseline'
  if (!last) return { status: 'Normal', riskLevel: 'Low', findings: ['No readings recorded yet.'], supportingSignals: [], recommendedAction: 'Record the first reading to establish a starting point.', nextReadingDue: asset.createdAt, dataSufficiency: sufficiency, analyzedAt: now }
  const prev = rs.slice(-4, -1), findings: string[] = [], flagged: string[] = []
  let score = 0, persistent = false
  for (const sg of asset.signals) {
    const v = last.values[sg.name]; if (v == null) continue
    const band = sg.hi - sg.lo || 1, over = v > sg.hi ? (v - sg.hi) / band : v < sg.lo ? (sg.lo - v) / band : 0
    let hit = false
    if (over > 0) {
      score += over > 0.5 ? 3 : 2; hit = true
      findings.push(`${sg.name} ${v} ${sg.unit} is ${v > sg.hi ? 'above' : 'below'} its expected range (${sg.lo}–${sg.hi} ${sg.unit}).`)
      const p = prev[prev.length - 1]?.values[sg.name]; if (p != null && (p > sg.hi || p < sg.lo)) persistent = true
    }
    const hist = prev.map(r => r.values[sg.name]).filter((x): x is number => x != null)
    if (hist.length >= 2) { const m = hist.reduce((a, b) => a + b, 0) / hist.length, ch = m ? (v - m) / Math.abs(m) : 0; if (ch > 0.08) { score += 1; hit = true; findings.push(`${sg.name} has increased ${Math.round(ch * 100)}% compared with recent readings.`) } }
    if (over === 0 && !hit && hist.length >= 2) {
      const first = rs.slice(-4)[0], span = (last.at - first.at) / DAY, f0 = first.values[sg.name], slope = f0 != null && span > 0 ? (v - f0) / span : 0
      if (span >= 0.5 && slope > 0 && (sg.hi - v) / slope <= 14) { score += 1; hit = true; findings.push(`At the recent rate of change, ${sg.name} could reach the upper end of its expected range in about ${Math.max(1, Math.round((sg.hi - v) / slope))} day(s). This is a simple trend projection, not a validated prediction.`) }
    }
    if (hit) flagged.push(sg.name)
  }
  if (score > 0 && (asset.criticality === 'High' || asset.criticality === 'Critical')) score += 1
  const status: Condition = score >= 7 ? 'Critical' : score >= 5 ? 'High risk' : persistent && score >= 3 ? 'Maintenance recommended' : score >= 2 ? 'Investigation recommended' : score >= 1 ? 'Monitor' : 'Normal'
  const action: Record<Condition, string> = {
    Normal: 'No action needed. Equipment is operating within its expected pattern.',
    Monitor: 'Keep the current schedule and watch whether this change continues.',
    'Investigation recommended': 'Review recent readings and inspect the equipment. Observed behavior differs from its expected pattern.',
    'Maintenance recommended': 'Readings have stayed outside the expected range. Maintenance may be required; consider scheduling an inspection.',
    'High risk': 'Several indicators have changed. Elevated risk: arrange an engineering review soon.',
    Critical: 'Readings indicate a potentially severe condition. Immediate engineering review is recommended.',
  }
  const days = status === 'Normal' ? asset.intervalDays : status === 'Monitor' ? Math.max(1, Math.ceil(asset.intervalDays / 2)) : 1
  return { status, riskLevel: score >= 5 ? 'High' : score >= 2 ? 'Elevated' : 'Low', findings: findings.length ? findings : ['All submitted readings are within their expected ranges.'], supportingSignals: flagged, recommendedAction: action[status], nextReadingDue: now + days * DAY, dataSufficiency: sufficiency, analyzedAt: now }
}
