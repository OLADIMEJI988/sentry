import { NOW } from './telemetry'
import { assets } from './assets'
export interface MaintenanceEvent { id: string; assetId: string; t: number; title: string; description: string; team: string }
const day = 86400e3
const ev = (assetId: string, ago: number, title: string, description: string, team: string): MaintenanceEvent => ({ id: `${assetId}-${ago}`, assetId, t: NOW - ago * day, title, description, team })
const base: MaintenanceEvent[] = [
  ev('P-204', 58, 'Lubrication', 'Scheduled bearing lubrication; no abnormal findings recorded.', 'Maintenance Team A'),
  ev('P-204', 41, 'Bearing replacement', 'Drive-end bearing replaced during planned outage. Post-install vibration within range.', 'Maintenance Team A'),
  ev('P-204', 22, 'Pump restart', 'Restarted after cooling loop flush; startup values nominal.', 'Operations — J. Okafor'),
]
export function eventsFor(assetId: string): MaintenanceEvent[] {
  const e = base.filter(x => x.assetId === assetId)
  if (e.length) return e
  const a = assets.find(x => x.id === assetId)
  const ago = a ? parseInt(a.lastMaintenance) : 0
  return a ? [ev(a.id, ago, 'Routine inspection', 'Scheduled condition-monitoring inspection completed.', 'Maintenance Team B')] : []
}
export const fmtDate = (t: number) => new Date(t).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
