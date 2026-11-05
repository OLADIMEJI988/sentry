export type WOStatus = 'In progress' | 'Scheduled' | 'Open' | 'Completed'
export interface WorkOrderRow { id: string; assetId: string; title: string; team: string; status: WOStatus; date: string; priority?: string }
export const seedOrders: WorkOrderRow[] = [
  { id: 'WO-1031', assetId: 'P-204', title: 'Bearing inspection', team: 'Maintenance Team A', status: 'In progress', date: 'Started today', priority: 'High' },
  { id: 'WO-1029', assetId: 'M-031', title: 'Temperature sensor calibration', team: 'Instrumentation & Controls', status: 'Scheduled', date: 'Oct 2', priority: 'Medium' },
  { id: 'WO-1024', assetId: 'P-117', title: 'Lubrication', team: 'Maintenance Team B', status: 'Completed', date: 'Sep 27' },
  { id: 'WO-1019', assetId: 'G-014', title: 'Monthly load test', team: 'Maintenance Team B', status: 'Completed', date: 'Sep 18' },
  { id: 'WO-1016', assetId: 'V-118', title: 'Stroke test', team: 'Instrumentation & Controls', status: 'Completed', date: 'Sep 12' },
]
export const inspections = [
  { assetId: 'V-118', title: 'Valve stroke test', due: 'Oct 3' },
  { assetId: 'T-021', title: 'Vibration survey', due: 'Oct 8' },
  { assetId: 'P-203', title: 'Routine pump inspection', due: 'Oct 12' },
]
