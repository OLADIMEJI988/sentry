import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { btn, EmptyState, PageHeader, Mono } from '../components/ui'
import SegmentedTabs from '../components/SegmentedTabs'
import { alerts, type AlertState } from '../data/alerts'
import { Pager, usePagination } from '../components/Pagination'
import { useStore } from '../app/store'
const tabs = ['Active', 'Investigating', 'Resolved', 'All'] as const
export default function Alerts() {
  const { investigations, open } = useStore(), nav = useNavigate()
  const [tab, setTab] = useState<(typeof tabs)[number]>('Active')
  const rows = alerts.map(a => {
    const inv = investigations.find(i => i.assetId === a.assetId)
    const state: AlertState = inv ? (['Resolved', 'Closed'].includes(inv.status) ? 'Resolved' : 'Investigating') : a.state
    return { ...a, state, inv }
  })
  const count = (t: string) => (t === 'All' ? rows.length : rows.filter(r => r.state === t).length)
  const shown = rows.filter(r => tab === 'All' || r.state === tab)
  const pg = usePagination(shown, tab)
  return (<>
    <PageHeader title="Alerts" meta={<span>Each alert carries the evidence behind it</span>} />
    <SegmentedTabs aria-label="Alert filter" value={tab} onChange={setTab} countCls="text-xs font-semibold text-text-secondary" tabs={tabs.map(t => ({ value: t, label: t, count: count(t) }))} />
    {shown.length ? <><div className="card overflow-hidden"><ul className="divide-y divide-border">
      {pg.rows.map(a => (
        <li key={a.id} className="grid gap-4 p-5 md:grid-cols-[1fr_auto]">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-xs"><Link to={`/assets/${a.assetId}`} className="font-semibold text-text underline-offset-2 hover:underline"><Mono>{a.assetId}</Mono></Link><span className="text-text-muted">{a.state} · {a.id}</span></div>
            <div className="mt-1 text-sm font-medium text-text">{a.title}</div><p className="text-sm text-text-secondary">{a.detail}</p>
            <div className="mt-2 text-xs"><span className="text-text-muted">Detected </span><span className="text-text-label">{a.detected}</span></div>
          </div>
          {a.state === 'Resolved' ? <Link to={`/assets/${a.assetId}`} className={`${btn('outline')} self-start`}>View asset</Link>
            : <button onClick={() => { if (!a.inv) open(a.assetId, a.title.replace(/ requires.*/, '')); nav(`/investigations/${a.assetId}`) }} className={`${btn('outline')} self-start`}>{a.inv ? 'Open investigation' : 'Start investigation'}</button>}
        </li>))}
    </ul></div><Pager p={pg} /></> : <EmptyState art="alerts" title={`No ${tab.toLowerCase()} alerts`}>Equipment is within expected operating patterns for this view.</EmptyState>}</>)
}
