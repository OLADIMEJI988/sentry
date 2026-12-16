export type AssetStatus = 'normal' | 'investigate' | 'critical'
export type AssetType = 'Pump' | 'Motor' | 'Valve' | 'Generator' | 'Turbine'
export type Trend = 'increasing' | 'stable' | 'decreasing'
export interface Signal { name: string; state: string; trend: Trend; change?: number }
export interface Asset {
  id: string; name: string; type: AssetType; system: string; location: string
  status: AssetStatus; lastMaintenance: string; primarySignal: string; signals: Signal[]
  summary?: string; startedDaysAgo?: number; background?: boolean
}
export interface ChangeEvent { time: string; assetId: string; text: string }
export const INV_STATUSES = ['Detected', 'Acknowledged', 'Investigating', 'Action required', 'Resolved', 'Closed'] as const
export type InvStatus = (typeof INV_STATUSES)[number]
export interface Note { id: string; author: string; at: string; text: string }
export interface WorkOrder { id: string; assetId: string; issue: string; priority: string; team: string; description: string; at: string }
export interface Investigation { assetId: string; title: string; status: InvStatus; team: string; started: string; notes: Note[]; workOrders: WorkOrder[] }
export const TEAMS = ['Maintenance Team A', 'Maintenance Team B', 'Instrumentation & Controls'] as const
export type Criticality = 'Low' | 'Medium' | 'High' | 'Critical'
export type Lifecycle = 'Active' | 'Under Maintenance' | 'Out of Service' | 'Retired'
export interface Organization { id: string; name: string; industry: string; location: string; timezone: string; ownerName?: string; readingTime?: string }
export interface SignalConfig { name: string; unit: string; lo: number; hi: number }
export interface OrgAsset { id: string; name: string; type: string; manufacturer: string; model: string; serial: string; location: string; system: string; criticality: Criticality; lifecycle: Lifecycle; signals: SignalConfig[]; intervalDays: number; createdAt: number }
export interface Reading { id: string; assetId: string; at: number; values: Record<string, number> }
export type Condition = 'Normal' | 'Monitor' | 'Investigation recommended' | 'Maintenance recommended' | 'High risk' | 'Critical'
export interface Analysis { status: Condition; riskLevel: 'Low' | 'Elevated' | 'High'; findings: string[]; supportingSignals: string[]; recommendedAction: string; nextReadingDue: number; dataSufficiency: 'Insufficient history' | 'Limited history' | 'Established baseline'; analyzedAt: number }
export const MAINT_STATUSES = ['Required', 'Scheduled', 'In progress', 'Completed'] as const
export type MaintStatus = (typeof MAINT_STATUSES)[number]
export interface MaintenanceRecord { id: string; assetId: string; title: string; status: MaintStatus; at: number; priority?: string; assignee?: string; description?: string; investigationId?: string }
export interface OrgNote { id: string; author: string; at: number; text: string }
export interface OrgInvestigation { id: string; assetId: string; title: string; status: InvStatus; startedAt: number; notes: OrgNote[] }
export const ROLES = ['Owner', 'Admin', 'Maintenance Manager', 'Reliability Engineer', 'Technician', 'Viewer'] as const
export type Role = (typeof ROLES)[number]
export interface OrgUser { id: string; name: string; role: string; /** Sign-in email. Only known when signed in (the server sends it); local-mode members are recorded by name alone. */ email?: string }
