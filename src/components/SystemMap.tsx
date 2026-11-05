import { Link } from 'react-router-dom'
import { assets, systems } from '../data/assets'
import { statusMeta } from './ui'
const edge = { normal: 'border-border', investigate: 'border-warning-solid', critical: 'border-error' } as const
export default function SystemMap() {
  return (
    <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
      {systems.map(sys => {
        const list = assets.filter(a => a.system === sys.name && !a.background)
        return (
          <section key={sys.name} aria-label={sys.name} className="card p-4">
            <h3 className="mb-3 text-sm font-medium text-text-secondary">{sys.name}</h3>
            <div className="relative flex flex-wrap justify-center gap-x-5 gap-y-4 py-1">
              <span aria-hidden className="absolute left-4 right-4 top-1/2 h-px bg-border" />
              {list.map(a => (
                <Link key={a.id} to={`/assets/${a.id}`} title={`${a.id} — ${statusMeta[a.status].label}`} className={`relative flex h-control-sm items-center gap-1.5 rounded-md border bg-bg px-2 text-xs font-medium tabular-nums text-text hover:bg-fill ${edge[a.status]}`}>
                  [{a.id}]<span aria-hidden className={`size-[7px] rounded-full ${statusMeta[a.status].dot}`} /><span className="sr-only">{statusMeta[a.status].label}</span>
                </Link>))}
            </div>
          </section>)
      })}
    </div>)
}
