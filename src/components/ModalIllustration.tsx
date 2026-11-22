import { Frame, IllustrationBox, T, url, W } from './EmptyIllustrations'

/**
 * Illustrations for confirmation dialogs. Same family as the empty states (EmptyIllustrations.tsx): flat theme-token
 * shapes, a back layer behind a front layer, one accent per scene, motion on individual elements only, and all
 * motion CSS under `prefers-reduced-motion: no-preference` in index.css (reduced-motion users see the still artwork).
 */
export type ModalArtName = 'logout' | 'delete'

/**
 * LOGOUT: leaving safely. A door stands ajar (it breathes open and shut on its hinge) and a pulse runs out of the
 * doorway toward the exit badge; as it arrives the arrow in the badge steps out and returns, and a ring answers.
 */
const LO = 5.6 // one cycle, shared by the door, the pulse, the arrow and the ring so they stay locked together
const LO_PATH = 'M112 96H150'
const Logout = () => (
  <Frame art="logout" v={1}>{g => <>
    <rect className="ill-back" x="72" y="30" width="84" height="108" rx="12" />
    <rect className="ill-front" x="62" y="38" width="84" height="106" rx="12" />
    <rect className="ill-paper" x="74" y="52" width="60" height="84" rx="6" />
    <path className="ill-back ill-m ill-door" style={T(LO)} d="M74 52L102 59V129L74 136Z" />
    <circle className="ill-dot" cx="94" cy="96" r="2.6" />
    <path className="ill-stroke" strokeWidth="3" strokeDasharray="2 7" d={LO_PATH} />
    <path className="ill-fx ill-signal ill-m ill-lo-trail" strokeWidth="3" pathLength={100} strokeDasharray="14 200" d={LO_PATH} style={T(LO)} />
    <circle className="ill-fx ill-signal ill-m ill-ping" strokeWidth="2.4" cx="172" cy="96" r="20" style={T(LO, LO * 0.3)} />
    <circle cx="172" cy="96" r="20" fill={url(g)} />
    <g className="ill-m ill-lo-arrow" style={T(LO)}>
      <path d="M164 96H180M174 89L181 96L174 103" stroke={W} strokeWidth="4.5" strokeLinecap="round" strokeLinejoin="round" />
    </g>
  </>}</Frame>)

/**
 * DELETE: an organization being taken down. The windows of the building light up one after another and then go
 * dark in the same order; the bin badge lifts its lid as the last one goes out, and a ring answers. The
 * building itself stays still.
 */
const DEL = 6.4
const WINDOWS = [0, 1, 2].flatMap(r => [0, 1].map(c => ({ x: 92 + c * 22, y: 66 + r * 22, i: r * 2 + c })))
const Delete = () => (
  <Frame art="delete" v={2}>{g => <>
    <rect className="ill-back" x="80" y="40" width="68" height="100" rx="12" />
    <rect className="ill-front" x="72" y="48" width="68" height="94" rx="12" />
    {WINDOWS.map(w => <rect key={w.i} className="ill-back" x={w.x} y={w.y} width="14" height="12" rx="3.5" />)}
    {WINDOWS.map(w => <rect key={`l${w.i}`} className="ill-fx ill-hot ill-m ill-del-win" x={w.x} y={w.y} width="14" height="12" rx="3.5" style={T(DEL, w.i * 0.32)} />)}
    <circle className="ill-fx ill-signal ill-m ill-ping" strokeWidth="2.4" cx="164" cy="112" r="20" style={T(DEL, DEL * 0.5)} />
    <circle cx="164" cy="112" r="20" fill={url(g)} />
    <g stroke={W} strokeWidth="3.6" strokeLinecap="round" strokeLinejoin="round">
      <path d="M156.5 108L158 124H170L171.5 108" />
      <g className="ill-m ill-del-lid" style={T(DEL)}><path d="M154 104H174M161 104V100.5H167V104" /></g>
    </g>
  </>}</Frame>)

const ART: Record<ModalArtName, () => React.ReactNode> = { logout: Logout, delete: Delete }

/** Sits above a dialog's text. A fixed 4:3 box (`w-40` = 160x120) that narrows with its container, so it never overflows on small screens. */
export const ModalIllustration = ({ name, className = '' }: { name: ModalArtName; className?: string }) => {
  const Art = ART[name]
  return <IllustrationBox name={name} className={`w-40 max-w-full ${className}`}><Art /></IllustrationBox>
}
