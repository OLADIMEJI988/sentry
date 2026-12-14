import { useState } from 'react'
import { btn } from '../components/ui'
import { useToast } from '../components/Toast'
import { useWorkspace } from '../app/workspace'
import { parseAssetsCsv, parseReadingsCsv } from '../utils/csv'
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`
function Panel({ title, help, example, label, action, onRun, defaultOpen }: { defaultOpen?: boolean; title: string; help: React.ReactNode; example: string; label: string; action: string; onRun: (text: string) => Promise<{ ok: string; errors: string[]; clear: boolean }> }) {
  const [text, setText] = useState(''), [errors, setErrors] = useState<string[]>([]), [busy, setBusy] = useState(false), toast = useToast()
  return (
    <details open={defaultOpen} className="mt-6 card p-5"><summary className="cursor-pointer text-md font-medium">{title}</summary>
      <p className="mt-2 text-xs text-text-muted">{help}</p>
      <input aria-label={`Choose ${label} file`} type="file" accept=".csv,text/csv" disabled={busy} onChange={async e => { const f = e.target.files?.[0]; if (f) setText(await f.text()) }} className="file-input mt-2" />
      <label className="field-label mt-3 block">{label}<textarea rows={5} value={text} onChange={e => setText(e.target.value)} className="field mt-2 tabular-nums" placeholder={example} /></label>
      <button disabled={!text.trim() || busy} onClick={async () => { setBusy(true); const r = await onRun(text); setBusy(false); setErrors(r.errors); (r.errors.length || !r.clear ? toast.warning : toast.success)(r.ok); if (r.clear) setText('') }} className={`${btn('primary')} mt-3`}>{action}</button>
      {errors.length > 0 && <div className="mt-3 text-sm"><p className="text-xs text-text-muted">Skipped rows</p><ul className="mt-1 list-disc pl-5 text-xs text-warning">{errors.map(e => <li key={e}>{e}</li>)}</ul></div>}
    </details>)
}
export default function ImportReadings({ defaultOpen }: { defaultOpen?: boolean } = {}) {
  const ws = useWorkspace()
  return <Panel defaultOpen={defaultOpen} title="Import readings (CSV)" label="Paste CSV" action="Import readings" example={'asset_id,date,Vibration\nP-204,2026-09-01,5.2'}
    help={<>Columns: <span className="tabular-nums">asset_id,date</span> then a column per signal name. Readings with the same asset and date as an existing one are ignored. Imported assets are re-analyzed.</>}
    onRun={async text => {
      const r = parseReadingsCsv(text, ws.assets), added = r.readings.length ? await ws.importReadings(r.readings.map(x => ({ ...x, id: crypto.randomUUID() }))) : [], dup = r.readings.length - added.length
      return { ok: `Imported ${plural(added.length, 'reading')} for ${new Set(added.map(x => x.assetId)).size} asset(s). ${plural(r.skipped, 'row')} skipped.${dup ? ` ${plural(dup, 'duplicate')} ignored.` : ''}`, errors: r.errors.slice(0, 6), clear: added.length > 0 }
    }} />
}
export function ImportAssets() {
  const ws = useWorkspace()
  return <Panel title="Import assets (CSV)" label="Paste assets CSV" action="Import assets" example={'asset_id,name,type,criticality,location\nP-204,Cooling Pump 01,Pump,High,Floor A'}
    help={<>Required: <span className="tabular-nums">asset_id,name,type</span>. Optional: criticality, manufacturer, model, serial, location, system. Readings and the reading interval are set from the equipment type and criticality; you can adjust ranges on each asset.</>}
    onRun={async text => { const r = parseAssetsCsv(text, ws.assets); await ws.addAssets(r.assets); return { ok: `Imported ${plural(r.assets.length, 'asset')}. ${plural(r.skipped, 'row')} skipped.`, errors: r.errors.slice(0, 6), clear: r.assets.length > 0 } }} />
}
