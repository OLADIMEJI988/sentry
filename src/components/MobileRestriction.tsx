import { useTheme } from "../app/theme";
import { Frame, T, url, W } from "./EmptyIllustrations";

/** A laptop showing a trend line, drawn in the same family as the empty-state illustrations. */
const LargerScreen = () => (
  <Frame art="larger-screen" v={1}>
    {(g) => (
      <>
        <rect className="ill-back" x="62" y="42" width="116" height="94" rx="12" />
        <rect className="ill-front" x="66" y="52" width="108" height="90" rx="10" />
        <rect className="ill-paper" x="73" y="59" width="94" height="72" rx="5" />
        <rect className="ill-dot" x="82" y="68" width="30" height="5" rx="2.5" />
        <path d="M82 114L98 100L112 108L130 86L142 94L156 80" stroke={url(g)} strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
        <circle className="ill-m ill-att-pop" style={T(5.6)} cx="156" cy="80" r="6" fill={url(g)} stroke={W} strokeWidth="2" />
        <path className="ill-back" d="M50 142H190V146Q190 154 180 154H60Q50 154 50 146Z" />
        <rect className="ill-dot" x="106" y="142" width="28" height="4" rx="2" />
      </>
    )}
  </Frame>
);

/** Shown in place of the whole application below the `md` breakpoint (see useIsMobile). */
export default function MobileRestriction() {
  const { resolved } = useTheme();
  return (
    <div className="flex min-h-dvh flex-col bg-bg-subtle p-3">
      {/* Same brand lockup as the sidebar. */}
      <header className="flex h-[57px] shrink-0 items-center gap-2.5 px-1">
        <span className="grid size-[30px] shrink-0 place-items-center rounded-md bg-fill">
          <img
            src={resolved === "dark" ? "/logo_light.png" : "/logo_dark.png"}
            alt="Sentry"
            className="size-5 object-contain"
          />
        </span>
        <div>
          <div className="text-md font-medium leading-none text-text">Sentry</div>
          <div className="mt-1 text-xs text-text-muted">Predictive maintenance</div>
        </div>
      </header>
      <main className="card flex flex-1 flex-col items-center justify-center px-6 py-10 text-center">
        <div aria-hidden className="mb-6 aspect-[4/3] w-64 max-w-full">
          <LargerScreen />
        </div>
        <h1 className="max-w-xs text-balance text-[2rem] font-medium leading-[1.1] tracking-[-0.03em] text-text">
          Big insights need a bigger screen.
        </h1>
        <p className="mt-4 max-w-sm text-balance text-md leading-6 text-text-secondary">
          Sentry is designed to give you a clear view of your assets, readings and investigations, so it isn’t
          available on phones yet.
        </p>
        <p className="mt-4 max-w-sm text-balance text-md font-medium leading-6 text-text">
          Open Sentry on a laptop, desktop or tablet to carry on.
        </p>
      </main>
    </div>
  );
}
