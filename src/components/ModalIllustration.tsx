import { Frame, IllustrationBox, T, url, W } from "./EmptyIllustrations";

/**
 * Illustrations for confirmation dialogs. Same family as the empty states (EmptyIllustrations.tsx): flat theme-token
 * shapes, a back layer behind a front layer, one accent per scene, motion on individual elements only, and all
 * motion CSS under `prefers-reduced-motion: no-preference` in index.css (reduced-motion users see the still artwork).
 */
export type ModalArtName =
  | "logout"
  | "delete"
  | "work-order"
  | "reset-password"
  | "reset-success"
  | "plan-free"
  | "plan-startup"
  | "plan-growth"
  | "plan-enterprise";

/**
 * LOGOUT: leaving safely. A door stands ajar (it breathes open and shut on its hinge) and a pulse runs out of the
 * doorway toward the exit badge; as it arrives the arrow in the badge steps out and returns, and a ring answers.
 */
const LO = 5.6; // one cycle, shared by the door, the pulse, the arrow and the ring so they stay locked together
const LO_PATH = "M112 96H150";
const Logout = () => (
  <Frame art="logout" v={1}>
    {(g) => (
      <>
        <rect
          className="ill-back"
          x="72"
          y="30"
          width="84"
          height="108"
          rx="12"
        />
        <rect
          className="ill-front"
          x="62"
          y="38"
          width="84"
          height="106"
          rx="12"
        />
        <rect
          className="ill-paper"
          x="74"
          y="52"
          width="60"
          height="84"
          rx="6"
        />
        <path
          className="ill-back ill-m ill-door"
          style={T(LO)}
          d="M74 52L102 59V129L74 136Z"
        />
        <circle className="ill-dot" cx="94" cy="96" r="2.6" />
        <path
          className="ill-stroke"
          strokeWidth="3"
          strokeDasharray="2 7"
          d={LO_PATH}
        />
        <path
          className="ill-fx ill-signal ill-m ill-lo-trail"
          strokeWidth="3"
          pathLength={100}
          strokeDasharray="14 200"
          d={LO_PATH}
          style={T(LO)}
        />
        <circle
          className="ill-fx ill-signal ill-m ill-ping"
          strokeWidth="2.4"
          cx="172"
          cy="96"
          r="20"
          style={T(LO, LO * 0.3)}
        />
        <circle cx="172" cy="96" r="20" fill={url(g)} />
        <g className="ill-m ill-lo-arrow" style={T(LO)}>
          <path
            d="M164 96H180M174 89L181 96L174 103"
            stroke={W}
            strokeWidth="4.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </g>
      </>
    )}
  </Frame>
);

/**
 * DELETE: an organization being taken down. The windows of the building light up one after another and then go
 * dark in the same order; the bin badge lifts its lid as the last one goes out, and a ring answers. The
 * building itself stays still.
 */
const DEL = 6.4;
const WINDOWS = [0, 1, 2].flatMap((r) =>
  [0, 1].map((c) => ({ x: 88 + c * 22, y: 66 + r * 22, i: r * 2 + c })),
);
const Delete = () => (
  <Frame art="delete" v={2}>
    {(g) => (
      <>
        <rect
          className="ill-back"
          x="76"
          y="40"
          width="76"
          height="100"
          rx="12"
        />
        <rect
          className="ill-front"
          x="68"
          y="48"
          width="76"
          height="94"
          rx="12"
        />
        {WINDOWS.map((w) => (
          <rect
            key={w.i}
            className="ill-back"
            x={w.x}
            y={w.y}
            width="14"
            height="12"
            rx="3.5"
          />
        ))}
        {WINDOWS.map((w) => (
          <rect
            key={`l${w.i}`}
            className="ill-fx ill-hot ill-m ill-del-win"
            x={w.x}
            y={w.y}
            width="14"
            height="12"
            rx="3.5"
            style={T(DEL, w.i * 0.32)}
          />
        ))}
        <circle
          className="ill-fx ill-signal ill-m ill-ping"
          strokeWidth="2.4"
          cx="164"
          cy="112"
          r="20"
          style={T(DEL, DEL * 0.5)}
        />
        <circle cx="164" cy="112" r="20" fill={url(g)} />
        <g
          stroke={W}
          strokeWidth="3.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M156.5 108L158 124H170L171.5 108" />
          <g className="ill-m ill-del-lid" style={T(DEL)}>
            <path d="M154 104H174M161 104V100.5H167V104" />
          </g>
        </g>
      </>
    )}
  </Frame>
);

/**
 * WORK ORDER: a work order has just been created (Create maintenance work order dialog, success state). The wrench
 * ratchets about its head on the sheet (the same ratchet as the RECORDS empty state), then the confirmation badge
 * answers with a pop and a ring. The sheets, the text lines and the badge halo stay still.
 */
const WO = 7.4; // one cycle, shared by the wrench, the badge and the ring so they stay locked together
const WorkOrder = () => (
  <Frame art="work-order" v={2}>
    {(g) => (
      <>
        <rect
          className="ill-back"
          x="82"
          y="30"
          width="84"
          height="108"
          rx="12"
        />
        <rect
          className="ill-front"
          x="72"
          y="38"
          width="84"
          height="106"
          rx="12"
        />
        <rect
          className="ill-paper"
          x="82"
          y="52"
          width="64"
          height="80"
          rx="6"
        />
        {/* drawn in the artwork's own pose around the head (118,58); the wrapper's rotate(35) is the ratchet's resting angle, undone by the inner rotate(-35) */}
        <g transform="translate(118 58)">
          <g className="ill-m ill-wrench" transform="rotate(35)" style={T(WO)}>
            <g transform="rotate(-35)">
              <path
                d="M-22 22L-6 6"
                stroke={url(g)}
                strokeWidth="7"
                strokeLinecap="round"
              />
              <circle r="9" fill={url(g)} />
              <rect
                className="ill-front"
                x="0"
                y="-12"
                width="6"
                height="10"
                rx="2"
                transform="rotate(45 3 -7)"
              />
            </g>
          </g>
        </g>
        <path
          className="ill-stroke"
          strokeWidth="5"
          d="M92 100H132M92 112H118"
        />
        <circle
          cx="158"
          cy="124"
          r="26"
          stroke="var(--color-accent)"
          strokeOpacity=".28"
          strokeWidth="2.5"
        />
        <circle
          className="ill-fx ill-signal ill-m ill-ping"
          strokeWidth="2.4"
          cx="158"
          cy="124"
          r="20"
          style={T(WO, WO * 0.46)}
        />
        <g className="ill-m ill-att-pop" style={T(WO, 0.6)}>
          <circle cx="158" cy="124" r="20" fill={url(g)} />
          <path
            d="M149 124L156 131L168 117"
            stroke={W}
            strokeWidth="5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </g>
      </>
    )}
  </Frame>
);

/**
 * RESET PASSWORD: choosing a new password (confirmation dialog). A sign-in card holds a password field; its four
 * dots light up one after another as if being typed and fade out together, and as they go the refresh badge turns
 * a full revolution and a ring answers. The card, the field and the badge halo stay still.
 */
const RP = 6.4; // one cycle, shared by the dots, the turn and the ring so they stay locked together
const RP_DOTS = [91, 100, 109, 118];
const ResetPassword = () => (
  <Frame art="reset-password" v={0}>
    {(g) => (
      <>
        <rect
          className="ill-back"
          x="72"
          y="30"
          width="84"
          height="108"
          rx="12"
        />
        <rect
          className="ill-front"
          x="62"
          y="38"
          width="84"
          height="106"
          rx="12"
        />
        <rect
          className="ill-paper"
          x="74"
          y="52"
          width="60"
          height="84"
          rx="6"
        />
        <path className="ill-stroke" strokeWidth="5" d="M84 66H112" />
        <rect
          className="ill-back"
          x="82"
          y="82"
          width="44"
          height="22"
          rx="7"
        />
        {RP_DOTS.map((x) => (
          <circle key={x} className="ill-dot" cx={x} cy="93" r="2.6" />
        ))}
        {RP_DOTS.map((x, i) => (
          <circle
            key={`l${x}`}
            className="ill-fx ill-hot ill-m ill-rp-dot"
            cx={x}
            cy="93"
            r="2.6"
            style={T(RP, i * 0.34)}
          />
        ))}
        <rect
          className="ill-back"
          x="82"
          y="114"
          width="30"
          height="8"
          rx="4"
        />
        <circle
          cx="172"
          cy="96"
          r="26"
          stroke="var(--color-accent)"
          strokeOpacity=".28"
          strokeWidth="2.5"
        />
        <circle
          className="ill-fx ill-signal ill-m ill-ping"
          strokeWidth="2.4"
          cx="172"
          cy="96"
          r="20"
          style={T(RP, RP * 0.62)}
        />
        <circle cx="172" cy="96" r="20" fill={url(g)} />
        {/* a 24-unit refresh glyph (arc + arrowhead), centred on the badge */}
        <g transform="translate(163 87) scale(.75)">
          <g className="ill-m ill-rp-turn" style={T(RP)}>
            <path
              d="M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8M21 3v5h-5"
              stroke={W}
              strokeWidth="4.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </g>
        </g>
      </>
    )}
  </Frame>
);

/**
 * RESET SUCCESS: the new password is saved. A padlock sits on the card with its shackle lifted; the shackle snaps
 * shut and, on the same beat, the confirmation badge pops and a ring answers. The shackle then lifts again for the
 * next cycle. The card, the padlock body and the badge halo stay still.
 */
const RS = 6.8; // one cycle, shared by the shackle, the badge and the ring so they stay locked together
const ResetSuccess = () => (
  <Frame art="reset-success" v={1}>
    {(g) => (
      <>
        <rect
          className="ill-back"
          x="72"
          y="30"
          width="84"
          height="108"
          rx="12"
        />
        <rect
          className="ill-front"
          x="62"
          y="38"
          width="84"
          height="106"
          rx="12"
        />
        <rect
          className="ill-paper"
          x="74"
          y="52"
          width="60"
          height="84"
          rx="6"
        />
        <path className="ill-stroke" strokeWidth="5" d="M92 62H116" />
        {/* legs run down into the body, so the shackle stays attached while it is lifted */}
        <g className="ill-m ill-rs-shackle" style={T(RS)}>
          <path
            d="M95 100V86a9 9 0 0 1 18 0V100"
            stroke={url(g)}
            strokeWidth="5"
            strokeLinecap="round"
          />
        </g>
        <rect
          x="88"
          y="94"
          width="32"
          height="26"
          rx="7"
          fill={url(g)}
        />
        <circle cx="104" cy="105" r="3.2" fill={W} />
        <path
          d="M104 107V112"
          stroke={W}
          strokeWidth="3"
          strokeLinecap="round"
        />
        <circle
          cx="146"
          cy="126"
          r="24"
          stroke="var(--color-accent)"
          strokeOpacity=".28"
          strokeWidth="2.5"
        />
        <circle
          className="ill-fx ill-signal ill-m ill-ping"
          strokeWidth="2.4"
          cx="146"
          cy="126"
          r="18"
          style={T(RS, RS * 0.4)}
        />
        <g className="ill-m ill-att-pop" style={T(RS)}>
          <circle cx="146" cy="126" r="18" fill={url(g)} />
          <path
            d="M138 126L144 132L155 119"
            stroke={W}
            strokeWidth="4.6"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </g>
      </>
    )}
  </Frame>
);

/**
 * PLAN ILLUSTRATIONS (Billing upgrade dialog): one scene per plan, each with its own motion.
 *  - FREE: a seedling in a pot. The plant sways gently and its two leaves breathe: a calm, welcoming start.
 *  - STARTUP: a rocket on its pad. It hovers, the flame flickers and speed lines stream past: momentum.
 *  - GROWTH: a chart card. The four bars grow one after another while a trend line draws itself up to the badge.
 *  - ENTERPRISE: a tower between two smaller buildings. Windows light in a cascade, a band of light scans the
 *    tower and the shield badge answers with a ring: scale, order and security.
 */
const PF = 7.2;
const Free = () => (
  <Frame art="plan-free" v={0}>
    {(g) => (
      <>
        <path
          className="ill-back"
          d="M98 112C84 112 78 100 78 88C92 88 98 98 98 112Z"
        />
        <path
          className="ill-back"
          d="M142 106C142 92 150 82 164 82C164 96 156 106 142 106Z"
        />
        <circle
          className="ill-fx ill-signal ill-m ill-ping-slow"
          strokeWidth="2.4"
          cx="120"
          cy="80"
          r="26"
          style={T(PF, PF * 0.4)}
        />
        <g className="ill-m ill-pf-sway" style={T(PF)}>
          <rect x="118.5" y="76" width="3" height="38" rx="1.5" fill={url(g)} />
          <g className="ill-m ill-pf-leaf" style={T(PF / 2, 0)}>
            <path
              d="M120 94C104 94 96 84 96 72C110 72 120 80 120 94Z"
              fill={url(g)}
            />
          </g>
          <g className="ill-m ill-pf-leaf" style={T(PF / 2, PF / 4)}>
            <path
              d="M120 82C120 68 130 58 146 58C146 72 136 82 120 82Z"
              fill={url(g)}
            />
          </g>
        </g>
        <path
          className="ill-front"
          d="M96 120H144L137 150Q136 155 131 155H109Q104 155 103 150Z"
        />
        <rect
          className="ill-back"
          x="92"
          y="110"
          width="56"
          height="12"
          rx="6"
        />
      </>
    )}
  </Frame>
);

const SU = 3.6;
const Startup = () => (
  <Frame art="plan-startup" v={1}>
    {(g) => (
      <>
        <rect
          className="ill-back"
          x="82"
          y="146"
          width="76"
          height="10"
          rx="5"
        />
        {[102, 138].map((x, i) => (
          <path
            key={x}
            className="ill-stroke ill-m ill-su-streak"
            strokeWidth="3"
            strokeLinecap="round"
            d={`M${x} 112V130`}
            style={T(SU * 0.6, i * 0.5)}
          />
        ))}
        <g className="ill-m ill-su-lift" style={T(SU)}>
          <path className="ill-back" d="M104 92L88 114L104 108Z" />
          <path className="ill-back" d="M136 92L152 114L136 108Z" />
          <path
            className="ill-m ill-su-flame"
            d="M111 110Q120 142 129 110Z"
            fill={url(g)}
            style={T(SU / 6)}
          />
          <path
            className="ill-front"
            d="M120 38C137 53 141 78 137 106H103C99 78 103 53 120 38Z"
          />
          <rect
            className="ill-back"
            x="109"
            y="104"
            width="22"
            height="7"
            rx="3"
          />
          <circle cx="120" cy="70" r="10" fill={url(g)} />
          <circle className="ill-paper" cx="120" cy="70" r="4.5" />
        </g>
      </>
    )}
  </Frame>
);

const GR = 6.4;
const BARS = [22, 38, 56, 76].map((h, i) => ({ x: 76 + i * 22, h, i }));
const TREND = "M83 114L105 98L127 82L149 62";
const Growth = () => (
  <Frame art="plan-growth" v={2}>
    {(g) => (
      <>
        <rect
          className="ill-back"
          x="68"
          y="36"
          width="108"
          height="112"
          rx="12"
        />
        <rect
          className="ill-front"
          x="60"
          y="44"
          width="108"
          height="112"
          rx="12"
        />
        <path className="ill-stroke" strokeWidth="2" d="M72 144H156" />
        {BARS.map((b) => (
          <rect
            key={b.i}
            className={`${b.i === 3 ? "" : "ill-back "}ill-m ill-gr-bar`}
            x={b.x}
            y={144 - b.h}
            width="14"
            height={b.h}
            rx="4"
            fill={b.i === 3 ? url(g) : undefined}
            style={T(GR, b.i * 0.28)}
          />
        ))}
        <path
          className="ill-stroke"
          strokeWidth="3"
          strokeDasharray="2 7"
          d={TREND}
        />
        <path
          className="ill-fx ill-signal ill-m ill-gr-line"
          strokeWidth="3"
          strokeLinecap="round"
          pathLength={100}
          strokeDasharray="100 100"
          d={TREND}
          style={T(GR, 1.1)}
        />
        <circle
          className="ill-fx ill-signal ill-m ill-ping"
          strokeWidth="2.4"
          cx="168"
          cy="48"
          r="16"
          style={T(GR, GR * 0.5)}
        />
        <circle cx="168" cy="48" r="16" fill={url(g)} />
        <g className="ill-m ill-gr-arrow" style={T(GR / 2)}>
          <path
            d="M168 55V41M161.5 47.5L168 41L174.5 47.5"
            stroke={W}
            strokeWidth="3.6"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </g>
      </>
    )}
  </Frame>
);

const EN = 7.2;
const EWIN = [0, 1, 2, 3].flatMap((r) =>
  [0, 1, 2].map((c) => ({ x: 99 + c * 16, y: 62 + r * 14, i: r * 3 + c })),
);
const ELIT = [4, 0, 7, 2, 10, 5, 8, 1, 6, 11, 3, 9];
const Enterprise = () => (
  <Frame art="plan-enterprise" v={1}>
    {(g) => (
      <>
        <rect
          className="ill-back"
          x="68"
          y="92"
          width="36"
          height="64"
          rx="6"
        />
        <rect
          className="ill-back"
          x="136"
          y="80"
          width="36"
          height="76"
          rx="6"
        />
        {[0, 1, 2].map((r) => (
          <rect
            key={`a${r}`}
            className="ill-paper"
            x="72"
            y={102 + r * 16}
            width="15"
            height="7"
            rx="2.5"
          />
        ))}
        {[0, 1, 2, 3].map((r) => (
          <rect
            key={`b${r}`}
            className="ill-paper"
            x="153"
            y={90 + r * 16}
            width="15"
            height="7"
            rx="2.5"
          />
        ))}
        <rect
          className="ill-front"
          x="91"
          y="48"
          width="58"
          height="108"
          rx="8"
        />
        {EWIN.map((w) => (
          <rect
            key={w.i}
            className="ill-back"
            x={w.x}
            y={w.y}
            width="10"
            height="8"
            rx="2.5"
          />
        ))}
        {EWIN.map((w) => (
          <rect
            key={`l${w.i}`}
            className="ill-fx ill-hot ill-m ill-en-win"
            x={w.x}
            y={w.y}
            width="10"
            height="8"
            rx="2.5"
            style={T(EN, ELIT.indexOf(w.i) * 0.34)}
          />
        ))}
        <rect
          className="ill-fx ill-sheen ill-m ill-en-scan"
          x="91"
          y="48"
          width="58"
          height="16"
          rx="6"
          style={T(EN)}
        />
        <circle
          className="ill-fx ill-signal ill-m ill-ping"
          strokeWidth="2.4"
          cx="120"
          cy="140"
          r="16"
          style={T(EN / 2, 0.6)}
        />
        <path
          d="M120 124L134 129V139C134 147 128 153 120 156C112 153 106 147 106 139V129Z"
          fill={url(g)}
        />
        <path
          d="M113.5 140L118.5 145L127 135.5"
          stroke={W}
          strokeWidth="3.4"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </>
    )}
  </Frame>
);

const ART: Record<ModalArtName, () => React.ReactNode> = {
  logout: Logout,
  delete: Delete,
  "work-order": WorkOrder,
  "reset-password": ResetPassword,
  "reset-success": ResetSuccess,
  "plan-free": Free,
  "plan-startup": Startup,
  "plan-growth": Growth,
  "plan-enterprise": Enterprise,
};

/**
 * Sits above a dialog's text. A fixed 4:3 box that narrows with its container, so it never overflows on small screens.
 * This is the one place that sizes every dialog illustration: the width is the original 12rem (192px) enlarged by 15%
 * (`12rem*1.15` = 220.8px), and the 4:3 box makes the height grow by the same 15% (144px -> 165.6px). Page empty states
 * (EmptyIllustration) size themselves and are not affected.
 */
export const ModalIllustration = ({
  name,
  className = "",
}: {
  name: ModalArtName;
  className?: string;
}) => {
  const Art = ART[name];
  return (
    <IllustrationBox
      name={name}
      className={`w-[calc(12rem*1.05)] max-w-full ${className}`}
    >
      <Art />
    </IllustrationBox>
  );
};
