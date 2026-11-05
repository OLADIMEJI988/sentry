import type { Criticality, SignalConfig } from '../types'
const S = (name: string, unit: string, lo: number, hi: number): SignalConfig => ({ name, unit, lo, hi })
const V = () => S('Vibration', 'mm/s', 0, 6.1), T = (hi: number) => S('Temperature', '°C', 10, hi)
/** Default signals and starting ranges per equipment type. Ranges are generic and should be edited to the manufacturer's spec. */
export const EQUIPMENT: Record<string, { base: number; signals: () => SignalConfig[] }> = {
  Pump: { base: 3, signals: () => [V(), T(75), S('Pressure', 'bar', 4, 8), S('Flow', 'L/min', 200, 600), S('Motor current', 'A', 30, 50)] },
  Motor: { base: 3, signals: () => [V(), T(85), S('Current', 'A', 30, 50), S('Voltage', 'V', 380, 420)] },
  Generator: { base: 5, signals: () => [V(), T(90), S('Voltage', 'V', 380, 420), S('Current', 'A', 30, 60)] },
  Compressor: { base: 3, signals: () => [V(), T(95), S('Pressure', 'bar', 6, 10), S('Motor current', 'A', 30, 60)] },
  Valve: { base: 7, signals: () => [S('Response time', 's', 0, 2), S('Pressure', 'bar', 4, 8), S('Flow', 'L/min', 200, 600), S('Position', '%', 0, 100)] },
  Turbine: { base: 2, signals: () => [V(), T(120), S('Pressure', 'bar', 10, 40), S('Speed', 'rpm', 2900, 3100)] },
  Fan: { base: 5, signals: () => [V(), T(70), S('Motor current', 'A', 10, 30)] },
  Conveyor: { base: 7, signals: () => [V(), T(65), S('Motor current', 'A', 10, 40), S('Belt speed', 'm/s', 0.8, 1.4)] },
  Boiler: { base: 3, signals: () => [T(180), S('Pressure', 'bar', 8, 16), S('Flow', 'L/min', 100, 400)] },
  Transformer: { base: 7, signals: () => [T(85), S('Voltage', 'V', 380, 420), S('Current', 'A', 30, 100)] },
}
export const EQUIPMENT_TYPES = Object.keys(EQUIPMENT)
export const INDUSTRIES = ['Manufacturing', 'Energy', 'Oil & Gas', 'Utilities', 'Mining', 'Logistics', 'Industrial Processing', 'Other']
export const CRITICALITY_HELP = 'Criticality is the operational impact if this equipment becomes unavailable. It shortens reading intervals and raises priority.'
export function recommendInterval(type: string, c: Criticality) {
  const days = Math.max(1, Math.round((EQUIPMENT[type]?.base ?? 7) * { Low: 2, Medium: 1, High: 0.5, Critical: 0.34 }[c]))
  const rot = EQUIPMENT[type]?.signals().some(s => s.name === 'Vibration')
  return { days, reason: `${c}-criticality ${type.toLowerCase()}${rot ? ' using vibration as a primary condition indicator' : ''}. ${days === 1 ? 'Daily' : `Every ${days} days`} readings give enough history to see a trend early.` }
}
