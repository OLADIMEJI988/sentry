import { useEffect, useId, useRef, type CSSProperties, type ReactNode } from 'react'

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
 *
 * MOTION. Each scene has its own motion concept (see the comment above every scene). Nothing animates as a
 * whole: the base shapes are the original static artwork, and motion lives on individual elements:
 *   - existing elements that move in place (clapper, wrench, magnifier, decor), and
 *   - `ill-fx` overlay elements that are invisible by default (a signal drawn over a track, a light that
 *     passes along a row of dots, a selector that hops between days).
 * All motion CSS sits under `prefers-reduced-motion: no-preference` (end of index.css), so reduced-motion
 * users get exactly the static artwork. Classes: `ill-m` = animated element, `ill-fx` = hidden until animated,
 * `ill-show` = overlay that is shown (not faded by its keyframes) while motion is allowed. Timing is passed per
 * element through the `--dur` / `--delay` custom properties, which is what lets related elements share one cycle
 * length (so they stay in sync) while unrelated ones (decor, drift) deliberately do not.
 */

export type EmptyArtName = 'attention' | 'assets' | 'readings' | 'investigations' | 'alerts' | 'records' | 'completed' | 'search' | 'schedule' | 'changes'

type G = string // gradient id for the accent fill
export const W = 'var(--color-inverse-text)'

const css = (o: Record<string, string | number>) => o as CSSProperties
/** Timing for one animated element: cycle length and start delay in seconds, plus any extra custom properties. */
export const T = (dur: number, delay = 0, extra: Record<string, string | number> = {}) => css({ '--dur': `${dur}s`, '--delay': `${delay}s`, ...extra })
/** Deterministic pseudo-random in [0,1): decor timing varies per element without changing between renders. */
const rnd = (a: number, b: number, k: number) => { const n = Math.sin(a * 12.9898 + b * 78.233 + k * 37.719) * 43758.5453; return n - Math.floor(n) }
/** Decor timing: a per-element duration and a negative delay, so no two decor elements start (or beat) together. */
const fuzz = (x: number, y: number, k: number, base: number, spread: number, extra: Record<string, string | number> = {}) =>
  css({ '--dur': `${(base + rnd(x, y, k) * spread).toFixed(2)}s`, '--delay': `${(-rnd(y, x, k + 1) * (base + spread)).toFixed(2)}s`, ...extra })
const drift = (x: number, y: number, k: number, amp: number) => ({
  '--dir': 'alternate',
  '--fx': `${((rnd(x, y, k + 2) - 0.5) * amp * 1.6).toFixed(1)}px`,
  '--fy': `${(-amp * (0.45 + rnd(x, y, k + 3) * 0.55)).toFixed(1)}px`,
})

/** Four-point sparkle, like the reference stars. Larger ones also catch a little accent light at the peak of a twinkle. */
const Sparkle = ({ x, y, s, k }: { x: number; y: number; s: number; k: number }) => (
  <path className={`ill-dot ill-m ${s >= 5 ? 'ill-tw-glow' : 'ill-tw'}`} style={fuzz(x, y, k, 3.4, 2.6)} d={`M${x} ${y - s}Q${x} ${y} ${x + s} ${y}Q${x} ${y} ${x} ${y + s}Q${x} ${y} ${x - s} ${y}Q${x} ${y} ${x} ${y - s}Z`} />)
const Plus = ({ x, y, r, k }: { x: number; y: number; r: number; k: number }) => (
  <path className="ill-stroke ill-m ill-spin" style={fuzz(x, y, k, 8, 5)} strokeWidth="2.5" d={`M${x - r} ${y}H${x + r}M${x} ${y - r}V${y + r}`} />)
const Ring = ({ x, y, r, k }: { x: number; y: number; r: number; k: number }) => (
  <circle className="ill-stroke ill-m ill-float" style={fuzz(x, y, k, 6, 3, drift(x, y, k, 4))} strokeWidth="2.5" cx={x} cy={y} r={r} />)
const Dot = ({ x, y, r, k }: { x: number; y: number; r: number; k: number }) => (
  <circle className="ill-dot ill-m ill-float" style={fuzz(x, y, k, 5, 3.5, drift(x, y, k, 3))} cx={x} cy={y} r={r} />)
const Burst = ({ x, y, k }: { x: number; y: number; k: number }) => (
  <path className="ill-stroke ill-m ill-spin45" style={fuzz(x, y, k, 9, 4)} strokeWidth="2.2" d={[0, 45, 90, 135, 180, 225, 270, 315].map(a => { const t = a * Math.PI / 180; return `M${(x + Math.cos(t) * 4).toFixed(1)} ${(y + Math.sin(t) * 4).toFixed(1)}L${(x + Math.cos(t) * 8).toFixed(1)} ${(y + Math.sin(t) * 8).toFixed(1)}` }).join('')} />)

/** Decoration sits outside x 56..184 so it never touches the main subject. `k` seeds the timing per scene. */
function Decor({ v, k }: { v: 0 | 1 | 2; k: number }) {
  if (v === 0) return <><Sparkle x={34} y={48} s={6} k={k} /><Plus x={208} y={40} r={5} k={k} /><Ring x={48} y={126} r={4} k={k} /><Dot x={204} y={116} r={3} k={k} /><Dot x={26} y={92} r={2.5} k={k} /><Sparkle x={212} y={82} s={4} k={k} /><Ring x={192} y={148} r={3} k={k} /></>
  if (v === 1) return <><Ring x={36} y={44} r={4} k={k} /><Plus x={34} y={100} r={5} k={k} /><Dot x={206} y={50} r={3} k={k} /><Sparkle x={206} y={108} s={6} k={k} /><Burst x={40} y={142} k={k} /><Dot x={192} y={26} r={2} k={k} /></>
  return <><Sparkle x={40} y={36} s={5} k={k} /><Dot x={30} y={112} r={3} k={k} /><Ring x={208} y={52} r={4} k={k} /><Plus x={206} y={130} r={5} k={k} /><Sparkle x={30} y={150} s={3.5} k={k} /><Dot x={196} y={90} r={2} k={k} /></>
}

export function Frame({ art, v, children }: { art: string; v: 0 | 1 | 2; children: (g: G) => ReactNode }) {
  const g = useId()
  const k = [...art].reduce((a, c) => a + c.charCodeAt(0), 0) // per-scene seed: scenes on one page don't beat in unison
  return (
    // size-full + preserveAspectRatio="meet": the SVG fills the 4:3 box owned by EmptyIllustration and, if a
    // parent ever forces a different box, letterboxes and centres (SVG's equivalent of object-fit: contain)
    // instead of stretching. Inline SVG ignores object-fit, so this attribute is what actually does the job.
    <svg viewBox="0 0 240 180" preserveAspectRatio="xMidYMid meet" fill="none" aria-hidden focusable="false" className="ill block size-full">
      <defs>
        <linearGradient id={g} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" style={{ stopColor: 'var(--color-accent-step-3)' }} />
          <stop offset="1" style={{ stopColor: 'var(--color-accent)' }} />
        </linearGradient>
      </defs>
      <Decor v={v} k={k} />
      <ellipse className="ill-shadow" cx="120" cy="162" rx="62" ry="5.5" />
      {children(g)}
    </svg>)
}

export const url = (g: G) => `url(#${g})`

/** Points of a polyline sampled every `gap` units: reproduces a `stroke-dasharray="1 9"` dotted line as real dots, so each can be lit separately. */
function dotsAlong(pts: [number, number][], gap = 10, first = 0.5) {
  const out: { x: number; y: number }[] = []
  let d = first
  for (let i = 0; i < pts.length - 1; i++) {
    const [x0, y0] = pts[i], [x1, y1] = pts[i + 1], len = Math.hypot(x1 - x0, y1 - y0)
    for (; d <= len; d += gap) out.push({ x: x0 + (x1 - x0) * d / len, y: y0 + (y1 - y0) * d / len })
    d -= len
  }
  return out
}

/**
 * ATTENTION: all clear. A signal is drawn along the pulse line (the grey line stays as the track), erases from
 * the tail, and when the head arrives the confirmation badge answers with a small pop and a ring. The shields stay still.
 */
const PULSE = 'M96 90H108L114 76L124 104L130 90H144'
const ATT = 5.6 // one cycle, shared by the signal, the badge and the ring so they stay locked together
const Attention = () => (
  <Frame art="attention" v={0}>{g => <>
    <path className="ill-back" d="M128 28L174 44V80C174 106 154 124 128 136C102 124 82 106 82 80V44Z" />
    <path className="ill-front" d="M120 36L166 52V88C166 114 146 132 120 144C94 132 74 114 74 88V52Z" />
    <path className="ill-paper" d="M120 48L154 60V88C154 107 140 120 120 130C100 120 86 107 86 88V60Z" />
    <path className="ill-stroke" strokeWidth="5" d={PULSE} />
    <path className="ill-fx ill-signal ill-m ill-att-trail" strokeWidth="5" pathLength={100} strokeDasharray="100 100" d={PULSE} style={T(ATT)} />
    <path className="ill-fx ill-signal ill-m ill-att-head" strokeWidth="11" strokeOpacity=".28" pathLength={100} strokeDasharray="0.01 200" d={PULSE} style={T(ATT)} />
    <circle className="ill-fx ill-signal ill-m ill-ping" strokeWidth="2.5" cx="158" cy="124" r="20" style={T(ATT, ATT * 0.38)} />
    <g className="ill-m ill-att-pop" style={T(ATT)}>
      <circle cx="158" cy="124" r="20" fill={url(g)} />
      <path d="M149 124L156 131L168 117" stroke={W} strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
    </g>
  </>}</Frame>)

/**
 * ASSETS: a pump set waiting to be registered. A dashed ring turns slowly inside the casing, small particles
 * rise through the outlet pipe, and the add badge pings now and then to invite the click. The metal stays still.
 */
const Assets = () => (
  <Frame art="assets" v={1}>{g => <>
    <rect className="ill-back" x="62" y="134" width="116" height="12" rx="6" />
    <rect className="ill-front" x="70" y="86" width="50" height="48" rx="10" />
    <path className="ill-stroke" strokeWidth="4" d="M84 98V122M95 98V122M106 98V122" />
    <rect className="ill-back" x="120" y="102" width="12" height="14" rx="2" />
    <rect className="ill-front" x="140" y="58" width="16" height="30" rx="4" />
    <rect className="ill-back" x="134" y="52" width="28" height="9" rx="4" />
    <circle className="ill-front" cx="148" cy="112" r="28" />
    <circle className="ill-stroke ill-fx ill-show ill-m ill-spin-slow" strokeWidth="2.4" strokeDasharray="2 7.2" cx="148" cy="112" r="20.5" style={T(26, 0, { '--ease': 'linear' })} />
    <circle className="ill-back" cx="148" cy="112" r="13" />
    <circle cx="148" cy="112" r="5" fill={url(g)} />
    <circle className="ill-fx ill-hot ill-m ill-flow" cx="146.5" cy="82" r="2.2" style={T(2.7, 0, { '--ease': 'ease-in' })} />
    <circle className="ill-fx ill-hot ill-m ill-flow" cx="150.5" cy="82" r="1.7" style={T(2.3, 1.1, { '--ease': 'ease-in' })} />
    <circle className="ill-fx ill-signal ill-m ill-ping" strokeWidth="2.2" cx="184" cy="64" r="15" style={T(4.8, 1.4)} />
    <circle cx="184" cy="64" r="15" fill={url(g)} />
    <path d="M184 57V71M177 64H191" stroke={W} strokeWidth="4" strokeLinecap="round" />
  </>}</Frame>)

/**
 * READINGS: a chart whose path has not been drawn yet. A wave of light runs along the dotted path, dot by dot,
 * and the endpoint answers with a soft pulse as it arrives. The card and gridlines stay still.
 */
const READ_PTS: [number, number][] = [[74, 118], [96, 98], [116, 108], [138, 82], [160, 90]]
const READ_DOTS = dotsAlong(READ_PTS)
const READ = 5.6, READ_STEP = 0.2, READ_START = 0.6
const READ_ARRIVE = READ_START + READ_DOTS.length * READ_STEP
const Readings = () => (
  <Frame art="readings" v={2}>{g => <>
    <rect className="ill-back" x="66" y="34" width="120" height="96" rx="12" />
    <rect className="ill-front" x="58" y="42" width="120" height="96" rx="12" />
    <path className="ill-stroke" strokeWidth="3" d="M74 70H162M74 92H162M74 114H162" />
    <path className="ill-stroke" strokeWidth="3.5" strokeDasharray="1 9" d="M74 118L96 98L116 108L138 82L160 90" />
    {READ_DOTS.map((d, i) => <circle key={i} className="ill-fx ill-hot ill-m ill-wave" cx={d.x.toFixed(1)} cy={d.y.toFixed(1)} r="1.9" style={T(READ, READ_START + i * READ_STEP)} />)}
    <circle className="ill-m ill-read-halo" cx="160" cy="90" r="12" fill={url(g)} opacity=".25" style={T(READ, READ_ARRIVE)} />
    <circle className="ill-m ill-read-dot" cx="160" cy="90" r="6.5" fill={url(g)} style={T(READ, READ_ARRIVE)} />
  </>}</Frame>)

/**
 * INVESTIGATIONS: nothing under review yet. A soft reading highlight steps down the checklist, pausing on each
 * row, and the open-item dots light up while it rests on them. The accent clip catches a passing glint as the cycle starts.
 */
const INV = 7.6
const Investigations = () => (
  <Frame art="investigations" v={0}>{g => {
    const clip = `${g}-clip`
    return <>
      <rect className="ill-back" x="80" y="32" width="96" height="108" rx="12" />
      <rect className="ill-front" x="72" y="40" width="96" height="102" rx="12" />
      <rect className="ill-paper" x="82" y="56" width="76" height="76" rx="6" />
      <rect className="ill-fx ill-wash ill-m ill-inv-band" x="85" y="69" width="70" height="16" rx="5" style={T(INV)} />
      <path d="M91 77L96 82L105 71" stroke={`url(#${g})`} strokeWidth="4.5" strokeLinecap="round" strokeLinejoin="round" />
      <path className="ill-stroke" strokeWidth="5" d="M113 77H144M113 97H138M113 115H128" />
      <circle className="ill-dot" cx="96" cy="97" r="4" /><circle className="ill-dot" cx="96" cy="115" r="4" />
      <circle className="ill-fx ill-hot ill-m ill-inv-dot" cx="96" cy="97" r="4" style={T(INV, INV * 0.26)} />
      <circle className="ill-fx ill-hot ill-m ill-inv-dot" cx="96" cy="115" r="4" style={T(INV, INV * 0.55)} />
      <rect x="100" y="30" width="40" height="20" rx="7" fill={url(g)} />
      <clipPath id={clip}><rect x="100" y="30" width="40" height="20" rx="7" /></clipPath>
      <g clipPath={`url(#${clip})`}>
        <g className="ill-fx ill-m ill-inv-sheen" style={T(INV)}><g transform="skewX(-20)"><rect className="ill-sheen" x="116" y="24" width="7" height="32" /><rect className="ill-sheen" x="127" y="24" width="3" height="32" /></g></g>
      </g>
      <rect className="ill-paper" x="112" y="36" width="16" height="6" rx="3" />
    </>
  }}</Frame>)

/**
 * ALERTS: a bell that is listening and has nothing to report. The clapper sways like a pendulum with a slow
 * sonar ring, and the dashed arcs on each side ripple outward at their own rhythm (left and right are never in step).
 */
const Alerts = () => (
  <Frame art="alerts" v={1}>{g => <>
    <path className="ill-back" d="M126 34C104 34 94 52 94 76V98L84 112H168L158 98V76C158 52 148 34 126 34Z" />
    <path className="ill-front" d="M120 40C98 40 88 58 88 82V104L78 118H162L152 104V82C152 58 142 40 120 40Z" />
    <path className="ill-back" d="M120 52C106 52 100 64 100 82V102L96 108H144L140 102V82C140 64 134 52 120 52Z" />
    <g className="ill-m ill-swing" style={T(3.3, -1.2)}>
      <circle className="ill-fx ill-signal ill-m ill-ping-slow" strokeWidth="2" cx="120" cy="132" r="9" style={T(5.2, 0.6)} />
      <circle cx="120" cy="132" r="9" fill={url(g)} />
    </g>
    <path className="ill-stroke ill-m ill-arc-in" style={T(5.8, 0)} strokeWidth="3" strokeDasharray="2 7" d="M66 72Q60 90 66 108" />
    <path className="ill-stroke ill-m ill-arc-in" style={T(6.6, 1.3)} strokeWidth="3" strokeDasharray="2 7" d="M174 72Q180 90 174 108" />
    <path className="ill-stroke ill-fx ill-m ill-arc-out" style={T(5.8, 0, { '--dir-x': -1 })} strokeWidth="3" strokeDasharray="2 7" d="M58 66Q49 90 58 114" />
    <path className="ill-stroke ill-fx ill-m ill-arc-out" style={T(6.6, 1.3, { '--dir-x': 1 })} strokeWidth="3" strokeDasharray="2 7" d="M182 66Q191 90 182 114" />
  </>}</Frame>)

/**
 * RECORDS: a blank work order and the wrench that will fill it. The wrench ratchets about its head (pull, free
 * return, pull harder), then the three checklist boxes tick themselves off one after another and release.
 */
const REC = 7.4
const Records = () => (
  <Frame art="records" v={2}>{g => {
    const m = `${g}-wrench`
    return <>
      <rect className="ill-back" x="76" y="30" width="88" height="108" rx="12" />
      <rect className="ill-front" x="64" y="40" width="88" height="106" rx="12" />
      <rect className="ill-back" x="76" y="52" width="34" height="9" rx="4.5" />
      <path className="ill-stroke" strokeWidth="3" d="M76 70H140" />
      {[82, 102, 122].map((y, i) => <g key={y}>
        <rect className="ill-paper" x="76" y={y} width="13" height="13" rx="4" />
        <path className="ill-fx ill-signal ill-m ill-tick" strokeWidth="2.4" pathLength={100} strokeDasharray="100 100" d={`M79.3 ${y + 6.9}L81.7 ${y + 9.3}L85.8 ${y + 3.9}`} style={T(REC, REC * 0.46 + i * 0.45)} />
        <path className="ill-stroke" strokeWidth="5" d={`M98 ${y + 6.5}H${[132, 126, 114][i]}`} />
      </g>)}
      <g transform="translate(158 100)">
        <g className="ill-m ill-wrench" transform="rotate(35)" style={T(REC)}>
          <mask id={m}>
            <circle r="16" fill="#fff" />
            <rect x="-6" y="8" width="12" height="48" rx="6" fill="#fff" />
            <rect x="-5" y="-24" width="10" height="22" fill="#000" />
            <circle cy="-2" r="5" fill="#000" />
          </mask>
          <rect x="-18" y="-18" width="36" height="76" fill={url(g)} mask={`url(#${m})`} />
        </g>
      </g>
    </>
  }}</Frame>)

/**
 * COMPLETED: finished work waiting to be filed (Completed work section). A tray holds a work order with its
 * checklist ticked off and a confirmation badge. Now and then the sheet lifts out of the tray and is dropped back in,
 * the two boxes tick themselves off one after another, and the badge answers with a pop and a ring. The tray stays still.
 * Reuses the badge pop / ring of ATTENTION; the sheet and the ticks have their own motion (`ill-cmp-*`). The ticks are
 * the artwork's own (visible in the still version), so they animate in place instead of being overlays.
 */
const CMP = 6.4 // one cycle, shared by the sheet, the ticks, the badge and the ring so they stay locked together
const Completed = () => (
  <Frame art="completed" v={2}>{g => <>
    <rect className="ill-dot" x="52" y="94" width="136" height="40" rx="14" />
    <g className="ill-m ill-cmp-file" style={T(CMP)}>
      <rect className="ill-back" x="98" y="20" width="68" height="100" rx="10" transform="rotate(8 132 70)" />
      <rect className="ill-front" x="86" y="26" width="68" height="100" rx="10" />
      <rect className="ill-back" x="96" y="38" width="28" height="8" rx="4" />
      <path className="ill-stroke" strokeWidth="3" d="M96 55H142" />
      {[65, 82].map((y, i) => <g key={y}>
        <rect className="ill-paper" x="96" y={y} width="12" height="12" rx="4" />
        <path className="ill-m ill-cmp-tick" d={`M99 ${y + 6}L101.2 ${y + 8.2}L105 ${y + 3.2}`} stroke="var(--color-accent)" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" pathLength={100} strokeDasharray="100 100" style={T(CMP, i * 0.5)} />
        <path className="ill-stroke" strokeWidth="5" d={`M115 ${y + 6}H${[142, 134][i]}`} />
      </g>)}
    </g>
    <path className="ill-back" d="M52 112Q52 106 58 106H182Q188 106 188 112V140Q188 154 174 154H66Q52 154 52 140Z" />
    <rect className="ill-front" x="82" y="124" width="36" height="7" rx="3.5" />
    <circle className="ill-fx ill-signal ill-m ill-ping" strokeWidth="2.4" cx="172" cy="132" r="23" style={T(CMP, CMP * 0.9)} />
    <g className="ill-m ill-att-pop" style={T(CMP, CMP * 0.53)}>
      <circle className="ill-paper" cx="172" cy="132" r="23" />
      <circle cx="172" cy="132" r="19" fill={url(g)} />
      <path d="M164 132.5L169.5 138L180.5 126" stroke={W} strokeWidth="4.5" strokeLinecap="round" strokeLinejoin="round" />
    </g>
  </>}</Frame>)

/**
 * SEARCH: nothing found, still looking. The magnifier drifts over the stack on two unsynchronised axes (so its
 * path never visibly repeats) and a glint sweeps across the glass now and then. The documents stay still.
 */
const Search = () => (
  <Frame art="search" v={0}>{g => {
    const lens = `${g}-lens`
    return <>
      <rect className="ill-back" x="78" y="30" width="84" height="102" rx="9" />
      <rect className="ill-front" x="68" y="38" width="84" height="102" rx="10" />
      <path className="ill-stroke" strokeWidth="5" d="M82 62H130M82 80H130M82 98H112" />
      <g className="ill-m ill-scan-x" style={T(7.1, -2.4)}>
        <g className="ill-m ill-scan-y" style={T(5.3, -1.1)}>
          <circle className="ill-paper" cx="140" cy="96" r="24" opacity=".6" />
          <clipPath id={lens}><circle cx="140" cy="96" r="20" /></clipPath>
          <g clipPath={`url(#${lens})`}>
            <g className="ill-fx ill-m ill-glint-sweep" style={T(6.4, 0.8)}>
              <g transform="translate(140 96) skewX(-24)"><rect className="ill-glint" x="-4" y="-26" width="7" height="52" /><rect className="ill-glint" x="7" y="-26" width="3" height="52" /></g>
            </g>
          </g>
          <circle className="ill-stroke" strokeWidth="8" cx="140" cy="96" r="24" />
          <path d="M158 114L178 136" stroke={url(g)} strokeWidth="13" strokeLinecap="round" />
        </g>
      </g>
    </>
  }}</Frame>)

/**
 * SCHEDULE: an empty calendar. A selector hops between days, as if weighing options, then settles on one and
 * books it; the booking releases and the cycle begins again. The calendar itself stays still.
 */
const SCH = 7.2
const Schedule = () => (
  <Frame art="schedule" v={1}>{g => <>
    <rect className="ill-back" x="68" y="42" width="116" height="92" rx="12" />
    <rect className="ill-front" x="60" y="82" width="120" height="58" rx="12" />
    <path className="ill-back" d="M60 82V62Q60 50 72 50H168Q180 50 180 62V82Z" />
    <rect x="88" y="40" width="9" height="20" rx="4.5" fill={url(g)} />
    <rect x="143" y="40" width="9" height="20" rx="4.5" fill={url(g)} />
    {[0, 1, 2].map(r => [0, 1, 2, 3].map(c => <rect key={`${r}${c}`} className="ill-back" x={76 + c * 24} y={92 + r * 14} width="14" height="8" rx="3" />))}
    <rect className="ill-fx ill-hot ill-m ill-sch-book" x="124" y="106" width="14" height="8" rx="3" style={T(SCH)} />
    <rect className="ill-fx ill-signal ill-m ill-sch-hop" x="75" y="91" width="16" height="10" rx="3.5" strokeWidth="1.6" style={T(SCH)} />
  </>}</Frame>)

/**
 * CHANGES: a timeline with nothing on it yet. A pulse leaves the accent node (which rings as it goes) and travels
 * down the dotted line; each later node lights up as the pulse reaches it, then settles back. The cards stay still.
 */
const CHG = 5.6
const Changes = () => (
  <Frame art="changes" v={2}>{g => <>
    <path className="ill-stroke" strokeWidth="3" strokeDasharray="2 7" d="M88 52V138" />
    <path className="ill-fx ill-signal ill-m ill-chg-trail" strokeWidth="3" pathLength={100} strokeDasharray="12 200" d="M88 52V138" style={T(CHG)} />
    <circle className="ill-fx ill-signal ill-m ill-ping" strokeWidth="2.2" cx="88" cy="52" r="9" style={T(CHG)} />
    <circle cx="88" cy="52" r="9" fill={url(g)} />
    <circle className="ill-back" cx="88" cy="88" r="7" />
    <circle className="ill-back" cx="88" cy="124" r="7" />
    {/* the pulse is 60% of the cycle for 86 units of line: node 2 (y88) is reached at 22%, node 3 (y124) at 45% */}
    <circle className="ill-fx ill-m ill-chg-node" cx="88" cy="88" r="7" fill={url(g)} style={T(CHG, CHG * 0.22)} />
    <circle className="ill-fx ill-m ill-chg-node" cx="88" cy="124" r="7" fill={url(g)} style={T(CHG, CHG * 0.45)} />
    {[36, 72, 108].map((y, i) => <g key={y}>
      <rect className="ill-front" x="108" y={y} width="72" height="30" rx="9" />
      <path className="ill-stroke" strokeWidth="4.5" d={`M120 ${y + 11}H${i === 0 ? 156 : 148}M120 ${y + 20}H${i === 1 ? 134 : 140}`} />
    </g>)}
  </>}</Frame>)

const ART: Record<EmptyArtName, () => ReactNode> = { attention: Attention, assets: Assets, readings: Readings, investigations: Investigations, alerts: Alerts, records: Records, completed: Completed, search: Search, schedule: Schedule, changes: Changes }

/**
 * The wrapper, not the SVG, owns the proportions: every illustration is drawn on the same 240x180 canvas, so
 * the box is always 4:3 (`aspect-[4/3]`) and callers only choose a width. `flex-none` stops a flex parent
 * (EmptyState is a flex column) from shrinking it, and `max-w-full` lets it narrow with its container.
 *
 * Motion is paused while the illustration is scrolled out of view (`data-paused`, read by index.css), so a page
 * with several empty states only ever animates the ones on screen. The flag is written straight to the DOM, so
 * toggling it never re-renders the artwork.
 */
export const IllustrationBox = ({ name, className = '', children }: { name: string; className?: string; children: ReactNode }) => {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = ref.current
    if (!el || typeof IntersectionObserver === 'undefined') return
    const io = new IntersectionObserver(([e]) => { el.dataset.paused = e.isIntersecting ? 'false' : 'true' })
    io.observe(el)
    return () => io.disconnect()
  }, [])
  return <div ref={ref} data-art={name} className={`mx-auto aspect-[4/3] flex-none ${className}`}>{children}</div>
}

export const EmptyIllustration = ({ name, className = '' }: { name: EmptyArtName; className?: string }) => {
  const Art = ART[name]
  return <IllustrationBox name={name} className={className}><Art /></IllustrationBox>
}
