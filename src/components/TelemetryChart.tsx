import { useId, useMemo, useState } from 'react'
import { btn, ErrorState } from './ui'
import { Area, CartesianGrid, ComposedChart, Line, ReferenceDot, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { loadTelemetry, recoverStream, SIGNALS, type SignalName, type TelemetryPoint } from '../data/telemetry'
import { eventsFor, fmtDate, type MaintenanceEvent } from '../data/maintenance'
import { axisTick, chartTheme as ct } from './chartTheme'
const fmtTime = (t: number) => new Date(t).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false })
function Tip({ active, payload, signal, events }: { active?: boolean; payload?: { payload: TelemetryPoint }[]; signal: SignalName; events: MaintenanceEvent[] }) {
  if (!active || !payload?.length) return null
  const p = payload[0].payload, c = SIGNALS[signal], near = events.find(e => Math.abs(e.t - p.t) < 12 * 3600e3)
  return (
    <div className="rounded-xl bg-inverse-surface p-3 text-xs text-inverse-text shadow-popover">
      <div className="tabular-nums opacity-70">{fmtTime(p.t)}</div>
      <div className="mt-1.5">{signal}</div><div className="text-sm font-medium tabular-nums">{p.v === null ? 'No reading' : `${p.v.toFixed(2)} ${c.unit}`}</div>
      <div className="mt-1 opacity-70">Expected <span className="tabular-nums text-inverse-text opacity-100">{c.lo}–{c.hi} {c.unit}</span></div>
      <div className="opacity-70">Status <span className="font-medium text-inverse-text opacity-100">{p.state}</span></div>
      {near && <div className="mt-1.5 border-t border-inverse-text/25 pt-1.5"><b>{near.title}</b><div className="max-w-[220px] opacity-70">{near.description}</div></div>}
    </div>)
}
export default function TelemetryChart({ assetId, signal, days }: { assetId: string; signal: SignalName; days: number }) {
  const [tick, setTick] = useState(0), gid = `tele-${useId().replace(/[^a-zA-Z0-9]/g, '')}`
  const result = useMemo(() => { try { return { data: loadTelemetry(assetId, signal, days) } } catch { return { data: null } } }, [assetId, signal, days, tick])
  const data = result.data ?? []
  const events = useMemo(() => (data.length ? eventsFor(assetId).filter(e => e.t >= data[0].t) : []), [assetId, data])
  if (!result.data) return <ErrorState detail={`${signal} readings for ${assetId} could not be retrieved. Retry the connection; if it keeps failing, check sensor connectivity.`}><button onClick={() => { recoverStream(assetId); setTick(t => t + 1) }} className={btn('outline', 'sm')}>Retry</button></ErrorState>
  const c = SIGNALS[signal], last = [...data].reverse().find(d => d.v !== null)!
  const vals = data.map(d => d.v).filter((x): x is number => x !== null).concat(c.lo, c.hi), pad = (Math.max(...vals) - Math.min(...vals)) * 0.12
  return (
    <div role="img" aria-label={`${signal} telemetry for ${assetId} over ${days} days. Current ${last.v} ${c.unit}, status ${last.state}.`} className="h-[320px] w-full">
      <ResponsiveContainer>
        <ComposedChart data={data} margin={{ top: 16, right: 24, bottom: 0, left: 0 }}>
          <defs><linearGradient id={gid} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={ct.accent} stopOpacity={0.18} /><stop offset="1" stopColor={ct.accent} stopOpacity={0} /></linearGradient></defs>
          <CartesianGrid stroke={ct.grid} vertical={false} />
          <XAxis dataKey="t" type="number" scale="time" domain={['dataMin', 'dataMax']} tickFormatter={fmtDate} tick={axisTick} tickLine={false} axisLine={{ stroke: ct.axisLine }} minTickGap={40} />
          <YAxis domain={[Math.min(...vals) - pad, Math.max(...vals) + pad]} tickFormatter={(v: number) => v.toFixed(1)} width={44} tick={axisTick} tickLine={false} axisLine={false} />
          <Tooltip content={<Tip signal={signal} events={events} />} cursor={{ stroke: ct.cursor }} />
          <Area dataKey="lo" stackId="b" stroke="none" fill="none" isAnimationActive={false} legendType="none" />
          <Area dataKey="band" stackId="b" stroke="none" fill={ct.accent} fillOpacity={0.08} isAnimationActive={false} name="Expected range" />
          <Area dataKey="v" type="monotone" baseValue="dataMin" stroke="none" fill={`url(#${gid})`} isAnimationActive={false} legendType="none" activeDot={false} />
          <Line dataKey="base" stroke={ct.baseline} strokeDasharray="4 4" dot={false} strokeWidth={1} isAnimationActive={false} name="Baseline" />
          <Line dataKey="v" type="monotone" stroke={ct.accent} strokeWidth={2} dot={false} name={signal} isAnimationActive={false} />
          <Line dataKey="anom" type="monotone" stroke={ct.anomaly} strokeWidth={2.5} dot={false} connectNulls={false} isAnimationActive={false} name="Anomaly" />
          {events.map(e => <ReferenceLine key={e.id} x={e.t} stroke={ct.accentSoft} strokeDasharray="2 3" label={{ value: e.title, position: 'insideTopLeft', fontSize: 10, fill: ct.axis }} />)}
          <ReferenceDot x={last.t} y={last.v as number} r={5} fill={last.state === 'Normal' ? ct.healthy : ct.anomaly} stroke={ct.surface} strokeWidth={2} />
        </ComposedChart>
      </ResponsiveContainer>
    </div>)
}
export const ChartLegend = () => (
  <ul className="flex flex-wrap gap-x-5 gap-y-1 text-xs text-text-secondary">
    <li className="flex items-center gap-1.5"><span className="h-0.5 w-4 rounded-full bg-accent" />Telemetry</li>
    <li className="flex items-center gap-1.5"><span className="h-0 w-4 border-t border-dashed border-cursor" />Baseline</li>
    <li className="flex items-center gap-1.5"><span className="h-3 w-4 rounded-xs bg-accent/10" />Expected operating range</li>
    <li className="flex items-center gap-1.5"><span className="h-0.5 w-4 rounded-full bg-error" />Anomaly</li>
    <li className="flex items-center gap-1.5"><span className="h-3 border-l border-dashed border-accent-step-3" />Maintenance event</li>
  </ul>)
