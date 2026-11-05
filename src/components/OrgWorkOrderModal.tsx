import { useState } from 'react'
import { CheckCircle2 } from 'lucide-react'
import Modal, { ModalFooter } from './Modal'
import { btn, inputCls, labelCls } from './ui'
import Select, { toOptions } from './Select'
import { useWorkspace } from '../app/workspace'
export default function OrgWorkOrderModal({ open, onClose, assetId, issue, investigationId }: { open: boolean; onClose: () => void; assetId: string; issue: string; investigationId?: string }) {
  const ws = useWorkspace(), [iss, setIss] = useState(issue), [pri, setPri] = useState('Medium'), [who, setWho] = useState('Unassigned'), [desc, setDesc] = useState(''), [done, setDone] = useState(false)
  const close = () => { setDone(false); setDesc(''); onClose() }
  return (
    <Modal open={open} title="Create maintenance work order" onClose={close}>
      {done ? <div className="flex flex-col items-center py-4 text-center"><span className="grid size-10 place-items-center rounded-xl bg-success-surface"><CheckCircle2 className="size-5 text-success" aria-hidden /></span><p role="status" className="mt-3 text-md font-medium text-text">Work order created</p><p className="mt-1 text-sm text-text-secondary">{pri} priority · {who}. Status can be updated from the asset or Maintenance page.</p><button onClick={close} className={`${btn('primary')} mt-5`}>Done</button></div> :
        <form onSubmit={e => { e.preventDefault(); ws.addMaintenance(assetId, iss, { priority: pri, assignee: who, description: desc, investigationId }); setDone(true) }} className="space-y-4">
          <label className={`block ${labelCls}`}>Asset<input readOnly value={assetId} className={`${inputCls} tabular-nums`} /></label>
          <label className={`block ${labelCls}`}>Issue<input required value={iss} onChange={e => setIss(e.target.value)} className={inputCls} /></label>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className={`block ${labelCls}`}>Priority<Select value={pri} onChange={setPri} options={toOptions(['Low', 'Medium', 'High', 'Urgent'])} className="mt-2 w-full" /></label>
            <label className={`block ${labelCls}`}>Assigned to<Select value={who} onChange={setWho} options={toOptions(['Unassigned', ...ws.users.map(u => u.name)])} className="mt-2 w-full" /></label></div>
          <label className={`block ${labelCls}`}>Description<textarea rows={3} value={desc} onChange={e => setDesc(e.target.value)} placeholder="Inspection scope, observations, access requirements" className={inputCls} /></label>
          <ModalFooter><button type="button" onClick={close} className={btn('secondary')}>Cancel</button><button className={btn('primary')}>Create work order</button></ModalFooter></form>}
    </Modal>)
}
