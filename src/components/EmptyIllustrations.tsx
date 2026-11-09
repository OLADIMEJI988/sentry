import { useId, type ReactNode } from 'react'

/**
 * Sentry empty-state illustration family.
 *
 * Visual language is taken from the three reference illustrations: flat, outline-free shapes in soft
 * neutrals, a back layer offset behind a front layer, scattered sparkles / dots / rings, a soft ground
 * shadow, and exactly one saturated accent per scene (the references use pink-orange; Sentry uses its
 * brand accent ramp so the artwork never introduces an off-brand colour).
 *
 * Every colour resolves through the existing theme tokens (see .ill-* in index.css), so the artwork
 * follows light and dark themes automatically. Everything is inline SVG: no network, no image files.
 */

export type EmptyArtName = 'attention' | 'assets' | 'readings' | 'investigations' | 'alerts' | 'records' | 'search' | 'schedule' | 'changes'

type G = string // gradient id for the accent fill
const W = 'var(--color-inverse-text)'

/** Four-point sparkle, like the reference stars. */
const Sparkle = ({ x, y, s }: { x: number; y: number; s: number }) => (
  <path className="ill-dot" d={`M${x} ${y - s}Q${x} ${y} ${x + s} ${y}Q${x} ${y} ${x} ${y + s}Q${x} ${y} ${x - s} ${y}Q${x} ${y} ${x} ${y - s}Z`} />)
const Plus = ({ x, y, r }: { x: number; y: number; r: number }) => (
  <path className="ill-stroke" strokeWidth="2.5" d={`M${x - r} ${y}H${x + r}M${x} ${y - r}V${y + r}`} />)
const Ring = ({ x, y, r }: { x: number; y: number; r: number }) => <circle className="ill-stroke" strokeWidth="2.5" cx={x} cy={y} r={r} />
const Dot = ({ x, y, r }: { x: number; y: number; r: number }) => <circle className="ill-dot" cx={x} cy={y} r={r} />
const Burst = ({ x, y }: { x: number; y: number }) => (
  <path className="ill-stroke" strokeWidth="2.2" d={[0, 45, 90, 135, 180, 225, 270, 315].map(a => { const t = a * Math.PI / 180; return `M${(x + Math.cos(t) * 4).toFixed(1)} ${(y + Math.sin(t) * 4).toFixed(1)}L${(x + Math.cos(t) * 8).toFixed(1)} ${(y + Math.sin(t) * 8).toFixed(1)}` }).join('')} />)

/** Decoration sits outside x 56..184 so it never touches the main subject. */
function Decor({ v }: { v: 0 | 1 | 2 }) {
  if (v === 0) return <><Sparkle x={34} y={48} s={6} /><Plus x={208} y={40} r={5} /><Ring x={48} y={126} r={4} /><Dot x={204} y={116} r={3} /><Dot x={26} y={92} r={2.5} /><Sparkle x={212} y={82} s={4} /><Ring x={192} y={148} r={3} /></>
  if (v === 1) return <><Ring x={36} y={44} r={4} /><Plus x={34} y={100} r={5} /><Dot x={206} y={50} r={3} /><Sparkle x={206} y={108} s={6} /><Burst x={40} y={142} /><Dot x={192} y={26} r={2} /></>
  return <><Sparkle x={40} y={36} s={5} /><Dot x={30} y={112} r={3} /><Ring x={208} y={52} r={4} /><Plus x={206} y={130} r={5} /><Sparkle x={30} y={150} s={3.5} /><Dot x={196} y={90} r={2} /></>
}

function Frame({ v, children }: { v: 0 | 1 | 2; children: (g: G) => ReactNode }) {
  const g = useId()
  return (
    // size-full + preserveAspectRatio="meet": the SVG fills the 4:3 box owned by EmptyIllustration and, if a
    // parent ever forces a different box, letterboxes and centres (SVG's equivalent of object-fit: contain)
    // instead of stretching. Inline SVG ignores object-fit, so this attribute is what actually does the job.
    <svg viewBox="0 0 240 180" preserveAspectRatio="xMidYMid meet" fill="none" aria-hidden focusable="false" className="block size-full">
      <defs>
        <linearGradient id={g} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" style={{ stopColor: 'var(--color-accent-step-3)' }} />
          <stop offset="1" style={{ stopColor: 'var(--color-accent)' }} />
        </linearGradient>
      </defs>
      <Decor v={v} />
      <ellipse className="ill-shadow" cx="120" cy="162" rx="62" ry="5.5" />
      {children(g)}
    </svg>)
}

const url = (g: G) => `url(#${g})`

/** All clear: a shield with a steady pulse line and a confirmation badge. */
const Attention = () => (
  <Frame v={0}>{g => <>
    <path className="ill-back" d="M128 28L174 44V80C174 106 154 124 128 136C102 124 82 106 82 80V44Z" />
    <path className="ill-front" d="M120 36L166 52V88C166 114 146 132 120 144C94 132 74 114 74 88V52Z" />
    <path className="ill-paper" d="M120 48L154 60V88C154 107 140 120 120 130C100 120 86 107 86 88V60Z" />
    <path className="ill-stroke" strokeWidth="5" d="M96 90H108L114 76L124 104L130 90H144" />
    <circle cx="158" cy="124" r="20" fill={url(g)} />
    <path d="M149 124L156 131L168 117" stroke={W} strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
  </>}</Frame>)

/** No assets: a pump set (motor, coupling, volute) with an add badge. */
const Assets = () => (
  <Frame v={1}>{g => <>
    <rect className="ill-back" x="62" y="134" width="116" height="12" rx="6" />
    <rect className="ill-front" x="70" y="86" width="50" height="48" rx="10" />
    <path className="ill-stroke" strokeWidth="4" d="M84 98V122M95 98V122M106 98V122" />
    <rect className="ill-back" x="120" y="102" width="12" height="14" rx="2" />
    <rect className="ill-front" x="140" y="58" width="16" height="30" rx="4" />
    <rect className="ill-back" x="134" y="52" width="28" height="9" rx="4" />
    <circle className="ill-front" cx="148" cy="112" r="28" />
    <circle className="ill-back" cx="148" cy="112" r="13" />
    <circle cx="148" cy="112" r="5" fill={url(g)} />
    <circle cx="184" cy="64" r="15" fill={url(g)} />
    <path d="M184 57V71M177 64H191" stroke={W} strokeWidth="4" strokeLinecap="round" />
  </>}</Frame>)

/** No readings: a chart card with a dashed path that has not been drawn yet. */
const Readings = () => (
  <Frame v={2}>{g => <>
    <rect className="ill-back" x="66" y="34" width="120" height="96" rx="12" />
    <rect className="ill-front" x="58" y="42" width="120" height="96" rx="12" />
    <path className="ill-stroke" strokeWidth="3" d="M74 70H162M74 92H162M74 114H162" />
    <path className="ill-stroke" strokeWidth="3.5" strokeDasharray="1 9" d="M74 118L96 98L116 108L138 82L160 90" />
    <circle cx="160" cy="90" r="12" fill={url(g)} opacity=".25" />
    <circle cx="160" cy="90" r="6.5" fill={url(g)} />
  </>}</Frame>)

/** No investigations: a clipboard with one item ticked off. */
const Investigations = () => (
  <Frame v={0}>{g => <>
    <rect className="ill-back" x="80" y="32" width="96" height="108" rx="12" />
    <rect className="ill-front" x="72" y="40" width="96" height="102" rx="12" />
    <rect className="ill-paper" x="82" y="56" width="76" height="76" rx="6" />
    <path d="M91 77L96 82L105 71" stroke={`url(#${g})`} strokeWidth="4.5" strokeLinecap="round" strokeLinejoin="round" />
    <path className="ill-stroke" strokeWidth="5" d="M113 77H144M113 97H138M113 115H128" />
    <circle className="ill-dot" cx="96" cy="97" r="4" /><circle className="ill-dot" cx="96" cy="115" r="4" />
    <rect x="100" y="30" width="40" height="20" rx="7" fill={url(g)} />
    <rect className="ill-paper" x="112" y="36" width="16" height="6" rx="3" />
  </>}</Frame>)

/** No alerts: a quiet bell with dashed sound arcs. */
const Alerts = () => (
  <Frame v={1}>{g => <>
    <path className="ill-back" d="M126 34C104 34 94 52 94 76V98L84 112H168L158 98V76C158 52 148 34 126 34Z" />
    <path className="ill-front" d="M120 40C98 40 88 58 88 82V104L78 118H162L152 104V82C152 58 142 40 120 40Z" />
    <path className="ill-back" d="M120 52C106 52 100 64 100 82V102L96 108H144L140 102V82C140 64 134 52 120 52Z" />
    <circle cx="120" cy="132" r="9" fill={url(g)} />
    <path className="ill-stroke" strokeWidth="3" strokeDasharray="2 7" d="M66 72Q60 90 66 108M174 72Q180 90 174 108" />
  </>}</Frame>)

/** No work orders: a blank work-order sheet (header chip, empty checklist) with an accent wrench laid across its corner. */
const Records = () => (
  <Frame v={2}>{g => {
    const m = `${g}-wrench`
    return <>
      <rect className="ill-back" x="76" y="30" width="88" height="108" rx="12" />
      <rect className="ill-front" x="64" y="40" width="88" height="106" rx="12" />
      <rect className="ill-back" x="76" y="52" width="34" height="9" rx="4.5" />
      <path className="ill-stroke" strokeWidth="3" d="M76 70H140" />
      {[82, 102, 122].map((y, i) => <g key={y}>
        <rect className="ill-paper" x="76" y={y} width="13" height="13" rx="4" />
        <path className="ill-stroke" strokeWidth="5" d={`M98 ${y + 6.5}H${[132, 126, 114][i]}`} />
      </g>)}
      <g transform="translate(158 100) rotate(35)">
        <mask id={m}>
          <circle r="16" fill="#fff" />
          <rect x="-6" y="8" width="12" height="48" rx="6" fill="#fff" />
          <rect x="-5" y="-24" width="10" height="22" fill="#000" />
          <circle cy="-2" r="5" fill="#000" />
        </mask>
        <rect x="-18" y="-18" width="36" height="76" fill={url(g)} mask={`url(#${m})`} />
      </g>
    </>
  }}</Frame>)

/** No results: stacked documents under a magnifier (adapted from the No Results reference). */
const Search = () => (
  <Frame v={0}>{g => <>
    <rect className="ill-back" x="78" y="30" width="84" height="102" rx="9" />
    <rect className="ill-front" x="68" y="38" width="84" height="102" rx="10" />
    <path className="ill-stroke" strokeWidth="5" d="M82 62H130M82 80H130M82 98H112" />
    <circle className="ill-paper" cx="140" cy="96" r="24" opacity=".6" />
    <circle className="ill-stroke" strokeWidth="8" cx="140" cy="96" r="24" />
    <path d="M158 114L178 136" stroke={url(g)} strokeWidth="13" strokeLinecap="round" />
  </>}</Frame>)

/** No inspections scheduled: an empty calendar with accent binder rings. */
const Schedule = () => (
  <Frame v={1}>{g => <>
    <rect className="ill-back" x="68" y="42" width="116" height="92" rx="12" />
    <rect className="ill-front" x="60" y="82" width="120" height="58" rx="12" />
    <path className="ill-back" d="M60 82V62Q60 50 72 50H168Q180 50 180 62V82Z" />
    <rect x="88" y="40" width="9" height="20" rx="4.5" fill={url(g)} />
    <rect x="143" y="40" width="9" height="20" rx="4.5" fill={url(g)} />
    {[0, 1, 2].map(r => [0, 1, 2, 3].map(c => <rect key={`${r}${c}`} className="ill-back" x={76 + c * 24} y={92 + r * 14} width="14" height="8" rx="3" />))}
  </>}</Frame>)

/** No changes: a timeline with an accent node and empty entries. */
const Changes = () => (
  <Frame v={2}>{g => <>
    <path className="ill-stroke" strokeWidth="3" strokeDasharray="2 7" d="M88 52V138" />
    <circle cx="88" cy="52" r="9" fill={url(g)} />
    <circle className="ill-back" cx="88" cy="88" r="7" />
    <circle className="ill-back" cx="88" cy="124" r="7" />
    {[36, 72, 108].map((y, i) => <g key={y}>
      <rect className="ill-front" x="108" y={y} width="72" height="30" rx="9" />
      <path className="ill-stroke" strokeWidth="4.5" d={`M120 ${y + 11}H${i === 0 ? 156 : 148}M120 ${y + 20}H${i === 1 ? 134 : 140}`} />
    </g>)}
  </>}</Frame>)

const ART: Record<EmptyArtName, () => ReactNode> = { attention: Attention, assets: Assets, readings: Readings, investigations: Investigations, alerts: Alerts, records: Records, search: Search, schedule: Schedule, changes: Changes }

/**
 * The wrapper, not the SVG, owns the proportions: every illustration is drawn on the same 240x180 canvas, so
 * the box is always 4:3 (`aspect-[4/3]`) and callers only choose a width. `flex-none` stops a flex parent
 * (EmptyState is a flex column) from shrinking it, and `max-w-full` lets it narrow with its container.
 */
export const EmptyIllustration = ({ name, className = '' }: { name: EmptyArtName; className?: string }) => {
  const Art = ART[name]
  return <div className={`mx-auto aspect-[4/3] flex-none ${className}`}><Art /></div>
}
