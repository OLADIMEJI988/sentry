export type AlertState = 'Active' | 'Investigating' | 'Resolved'
export interface Alert { id: string; assetId: string; title: string; detail: string; detected: string; state: AlertState }
export const alerts: Alert[] = [
  { id: 'AL-311', assetId: 'M-031', title: 'Temperature anomaly requires review', detail: 'Winding temperature is 18% above its seasonal baseline and still rising.', detected: 'Today, 06:51', state: 'Active' },
  { id: 'AL-312', assetId: 'V-112', title: 'Response time trend requires investigation', detail: 'Actuation response time has lengthened by 22% over 9 days.', detected: 'Today, 07:48', state: 'Active' },
  { id: 'AL-313', assetId: 'P-204', title: 'Vibration trend requires investigation', detail: 'Vibration increased 47% over 14 days; motor current is also rising.', detected: 'Today, 08:32', state: 'Active' },
  { id: 'AL-309', assetId: 'M-042', title: 'Low sensor confidence', detail: 'Recent vibration readings contain gaps. Review sensor health before drawing conclusions.', detected: 'Yesterday, 21:10', state: 'Active' },
  { id: 'AL-297', assetId: 'P-117', title: 'Pressure deviation returned to expected range', detail: 'Feed pressure was outside its range for 2 days after a strainer change and has since stabilised.', detected: 'Sep 25, 14:20', state: 'Resolved' },
]
