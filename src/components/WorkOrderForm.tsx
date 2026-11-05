import { useState } from 'react'
import { CheckCircle2 } from 'lucide-react'
import Modal, { ModalFooter } from './Modal'
import { btn, hintCls, inputCls, labelCls } from './ui'
import Select, { toOptions } from './Select'
import { useStore } from '../app/store'
import { TEAMS, type WorkOrder } from '../types'
export default function WorkOrderModal({ open, onClose, assetId, issue, team }: { open: boolean; onClose: () => void; assetId: string; issue: string; team: string }) {
  const { addWorkOrder } = useStore()
  const [busy, setBusy] = useState(false), [done, setDone] = useState<WorkOrder | null>(null)
  const [priority, setPriority] = useState('Medium'), [t, setT] = useState(team in TEAMS || TEAMS.includes(team as never) ? team : TEAMS[0]), [desc, setDesc] = useState(''), [iss, setIss] = useState(issue)
  const close = () => { setDone(null); setBusy(false); setDesc(''); onClose() }
  const submit = (e: React.FormEvent) => { e.preventDefault(); setBusy(true); setTimeout(() => { setDone(addWorkOrder({ assetId, issue: iss, priority, team: t, description: desc })); setBusy(false) }, 600) }
  return (
    <Modal open={open} title="Create maintenance work order" onClose={close}>
      {done ? (
        <div className="flex flex-col items-center py-4 text-center"><span className="grid size-10 place-items-center rounded-xl bg-success-surface"><CheckCircle2 className="size-5 text-success" aria-hidden /></span><p className="mt-3 text-md font-medium text-text" role="status">Work order {done.id} created</p><p className="mt-1 text-sm text-text-secondary">Assigned to {done.team} · {done.priority} priority</p><button onClick={close} className={`${btn('primary')} mt-5`}>Done</button></div>
      ) : (
        <form onSubmit={submit} className="space-y-4">
          <label className={`block ${labelCls}`}>Asset<input readOnly value={assetId} className={`${inputCls} tabular-nums`} /></label>
          <label className={`block ${labelCls}`}>Issue<input required value={iss} onChange={e => setIss(e.target.value)} className={inputCls} /></label>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className={`block ${labelCls}`}>Priority<Select value={priority} onChange={setPriority} options={toOptions(['Low', 'Medium', 'High', 'Urgent'])} className="mt-2 w-full" /></label>
            <label className={`block ${labelCls}`}>Assigned team<Select value={t} onChange={setT} options={toOptions(TEAMS)} className="mt-2 w-full" /></label>
          </div>
          <label className={`block ${labelCls}`}>Description<textarea required rows={3} value={desc} onChange={e => setDesc(e.target.value)} placeholder="Inspection scope, observations, access requirements" className={inputCls} /></label>
          <ModalFooter><button type="button" onClick={close} className={btn('secondary')}>Cancel</button><button disabled={busy} className={btn('primary')}>{busy ? 'Creating…' : 'Create work order'}</button></ModalFooter>
        </form>)}
    </Modal>)
}
