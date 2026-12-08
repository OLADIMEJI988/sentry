import { Suspense, useEffect, useId, useRef, useState } from "react";
import { Link, NavLink, Outlet, useLocation } from "react-router-dom";
import { motion } from "framer-motion";
import AnimatedIcon from "../components/AnimatedIcon";
import {
  BellIcon,
  ClipboardListIcon,
  GaugeIcon,
  LayersIcon,
  MenuIcon,
  MonitorIcon,
  MoonIcon,
  RadarIcon,
  SettingsIcon,
  SunIcon,
  WrenchIcon,
} from "../components/animatedIcons";
import type { AnimatedIconComponent } from "../components/AnimatedIcon";
import Drawer from "../components/Drawer";
import ErrorBoundary from "../components/ErrorBoundary";
import GlobalSearch from "../components/GlobalSearch";
import OrgSearch from "../components/OrgSearch";
import OrgMark from "../components/OrgMark";
import ScrollToTop from "../components/ScrollToTop";
import { useOnboarding, NEXT_CAPTION, SETUP_STEPS } from "../app/setupProgress";
import { useScrollableAttr } from "./useScrollableAttr";
import OrgSwitcher from "../components/OrgSwitcher";
import SlidingThumb from "../components/SlidingThumb";
import { Alert, Badge, btn, LoadingState } from "../components/ui";
import { alerts } from "../data/alerts";
import { deriveAlerts, useWorkspace } from "../app/workspace";
import { useTheme, type ThemePref } from "../app/theme";
import { useNavCounts } from "../app/navCounts";
const demoNav = [
  { to: "/", label: "Overview", icon: GaugeIcon },
  { to: "/assets", label: "Assets", icon: LayersIcon },
  { to: "/investigations", label: "Investigations", icon: RadarIcon },
  { to: "/alerts", label: "Alerts", icon: BellIcon },
  { to: "/maintenance", label: "Maintenance", icon: WrenchIcon },
];
const orgNav = [
  { to: "/", label: "Overview", icon: GaugeIcon },
  { to: "/assets", label: "Assets", icon: LayersIcon },
  { to: "/readings", label: "Readings", icon: ClipboardListIcon },
  { to: "/investigations", label: "Investigations", icon: RadarIcon },
  { to: "/alerts", label: "Alerts", icon: BellIcon },
  { to: "/maintenance", label: "Maintenance", icon: WrenchIcon },
  { to: "/settings", label: "Settings", icon: SettingsIcon },
];
const themeOptions: {
  v: ThemePref;
  label: string;
  icon: AnimatedIconComponent;
}[] = [
  { v: "light", label: "Light theme", icon: SunIcon },
  { v: "dark", label: "Dark theme", icon: MoonIcon },
  { v: "system", label: "Match system", icon: MonitorIcon },
];
/**
 * "Workspace setup" progress in the sidebar: the step the user has reached in the Overview onboarding.
 * Shown for as long as onboarding is active (see useOnboarding) and gone once "Go to Overview" is clicked on step 5.
 * Away from Overview it doubles as a way back into the flow.
 */
function SetupCard({ resume }: { resume: boolean }) {
  const p = useOnboarding();
  if (!p.active) return null;
  const label = NEXT_CAPTION[p.step - 1];
  return (
    <div
      aria-label="Workspace setup"
      role="group"
      className="rounded-xl border border-border bg-bg p-3"
    >
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-sm font-medium text-text">Workspace setup</span>
        <span className="text-xs font-medium text-[#735ee9]">
          {p.step} of {SETUP_STEPS.length}
        </span>
      </div>
      <div
        role="progressbar"
        aria-label="Setup progress"
        aria-valuemin={1}
        aria-valuemax={SETUP_STEPS.length}
        aria-valuenow={p.step}
        aria-valuetext={`Step ${p.step} of ${SETUP_STEPS.length}`}
        className="mt-2.5 flex gap-1"
      >
        {SETUP_STEPS.map((st, i) => (
          <span
            key={st.id}
            className={`h-1 flex-1 rounded-full ${i < p.step ? "bg-[#735ee9]" : "bg-fill-pressed"}`}
          />
        ))}
      </div>
      <div className="mt-2.5 text-xs text-text-muted">
        {resume ? (
          <Link
            to="/"
            className="underline-offset-2 hover:text-text hover:underline"
          >
            {label}
          </Link>
        ) : (
          label
        )}
      </div>
    </div>
  );
}

/**
 * Local-mode banner (unauthenticated): replaces the setup card and the old local-mode text.
 * Same card treatment as SetupCard (border, bg, radius, tokens), so it follows light/dark themes.
 * Sign in reuses the existing /login route.
 */
function LocalModeBanner() {
  return (
    <div
      role="group"
      aria-label="Local mode"
      className="rounded-xl border border-border bg-bg p-3"
    >
      <div className="text-sm font-medium text-text">Local mode</div>
      <p className="mt-1 text-xs text-text-muted">
        Your data stays in this browser. Sign in to move to your account.
      </p>
      <Link to="/login" className={`${btn("primary", "sm")} mt-2.5 min-h-0 w-full`}>
        Sign in
      </Link>
    </div>
  );
}

export default function AppShell() {
  const loc = useLocation(),
    ws = useWorkspace(),
    demo = ws.mode === "demo",
    [notif, setNotif] = useState(false),
    [navOpen, setNavOpen] = useState(false),
    { pref, resolved, setPref } = useTheme(),
    themeThumb = useId(),
    counts = useNavCounts(),
    onboarding = useOnboarding(),
    // While the Overview onboarding is showing, the header and sidebar read "Set up your workspace" (see Paper).
    // With other organizations on the account the organization switcher stays, so setup can always be left.
    settingUp =
      !demo && onboarding.active && loc.pathname === "/" && !ws.orgs.length;
  // Below the tablet breakpoint the sidebar is an off-canvas drawer: close it on navigation and on Escape.
  useEffect(() => setNavOpen(false), [loc.pathname]);
  useEffect(() => {
    if (!navOpen) return;
    const k = (e: KeyboardEvent) => {
      if (e.key === "Escape") setNavOpen(false);
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [navOpen]);
  const orgName = demo
    ? "Northfield Energy Complex"
    : settingUp
      ? "Set up your workspace"
      : (ws.org?.name ?? "Set up your workspace");
  const nav = demo ? demoNav : orgNav;
  // The sidebar nav is the shell's only nested scroller. Contain its overscroll only while it actually
  // overflows (see useScrollableAttr), so hitting its end stops there instead of chaining into the page.
  const navRef = useRef<HTMLElement>(null);
  useScrollableAttr(navRef, [nav.length]);
  const notices = demo
    ? alerts
        .filter((a) => a.state !== "Resolved")
        .map((a) => ({
          id: a.id,
          to: `/assets/${a.assetId}`,
          title: a.title,
          meta: `${a.assetId} · ${a.detected}`,
          detail: a.detail,
        }))
    : deriveAlerts(ws)
        .filter((x) => x.state === "Active")
        .map((x) => ({
          id: x.id,
          to:
            x.kind === "reading"
              ? `/readings/${x.assetId}`
              : `/assets/${x.assetId}`,
          title: `${x.assetId} · ${x.title}`,
          meta: x.state,
          detail: x.detail,
        }));
  return (
    <div className="min-h-screen bg-bg-subtle md:grid md:grid-cols-[3.5rem_1fr] lg:grid-cols-[var(--container-sidebar)_1fr]">
      <ScrollToTop />
      {/* <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:rounded-md focus:bg-primary focus:px-3 focus:py-2 focus:text-inverse-text"
      >
        Skip to content
      </a> */}
      {navOpen && (
        <div
          aria-hidden
          className="fixed inset-0 z-30 bg-scrim md:hidden"
          onClick={() => setNavOpen(false)}
        />
      )}
      <aside
        id="sidebar"
        className={`fixed inset-y-0 left-0 z-40 flex w-(--container-sidebar) flex-col border-r border-border bg-bg-subtle transition-transform duration-200 md:sticky md:top-0 md:z-auto md:h-screen md:w-auto md:translate-x-0 md:self-start md:border-r-0 ${navOpen ? "translate-x-0" : "-translate-x-full max-md:invisible"}`}
      >
        <div className="relative flex h-[57px] shrink-0 items-center gap-2.5 px-4 after:absolute after:inset-x-3 after:bottom-0 after:h-px after:bg-border md:max-lg:justify-center md:max-lg:px-0 md:max-lg:after:inset-x-2">
          <span className="grid size-[30px] shrink-0 place-items-center rounded-md bg-fill">
            <img
              src={resolved === "dark" ? "/logo_light.png" : "/logo_dark.png"}
              alt="Sentry"
              className="size-5 object-contain"
            />
          </span>
          <div className="min-w-0 md:max-lg:hidden">
            <div className="text-md font-medium leading-none text-text">
              Sentry
            </div>
            <div className="mt-1 text-xs text-text-muted">
              Predictive maintenance
            </div>
          </div>
        </div>
        <nav
          ref={navRef}
          aria-label="Primary"
          className="flex-1 space-y-1.5 overflow-y-auto p-3 data-scrollable:overscroll-y-none md:max-lg:px-2"
        >
          {nav.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              end={to === "/"}
              title={label}
              aria-description={counts?.[to as keyof typeof counts]?.label}
              className={({ isActive }) =>
                `group relative flex h-nav-item items-center gap-2.5 rounded-lg px-1 text-sm transition-colors focus-visible:outline-offset-[-2px] md:max-lg:justify-center ${isActive ? "bg-fill font-semibold text-text" : "font-medium text-text-muted hover:bg-fill/55 hover:text-text"}`
              }
            >
              {({ isActive }) => (
                <>
                  <span
                    className={`grid size-6 shrink-0 place-items-center rounded-[7px] ${isActive ? "bg-bg" : ""}`}
                  >
                    <AnimatedIcon
                      icon={Icon}
                      className={`size-icon ${isActive ? "text-text" : "text-icon group-hover:text-text"}`}
                    />
                  </span>
                  <span className="md:max-lg:hidden">{label}</span>
                  {(() => {
                    const count = counts?.[to as keyof typeof counts];

                    return count && count.value > 0 ? (
                      <span
                        className={`nav-count nav-count-${count.tone} ml-3`}
                        aria-hidden
                      >
                        {count.value.toLocaleString()}
                      </span>
                    ) : null;
                  })()}
                </>
              )}
            </NavLink>
          ))}
        </nav>
        <div className="space-y-3 border-t border-border p-3 text-xs md:max-lg:hidden">
          {!demo &&
            (ws.user ? (
              <SetupCard resume={loc.pathname !== "/"} />
            ) : (
              <LocalModeBanner />
            ))}
          <div
            role="radiogroup"
            aria-label="Theme"
            className="flex gap-0.5 rounded-md bg-fill p-0.5"
          >
            {themeOptions.map(({ v, label, icon: Icon }) => (
              <button
                key={v}
                role="radio"
                aria-checked={pref === v}
                title={label}
                onClick={() => setPref(v)}
                className={`relative cursor-pointer flex h-control-xs flex-1 items-center justify-center rounded-sm transition-colors ${pref === v ? "text-text" : "text-text-secondary hover:text-text"}`}
              >
                {pref === v && (
                  <SlidingThumb
                    layoutId={themeThumb}
                    className="rounded-sm bg-bg shadow-popover"
                  />
                )}
                <AnimatedIcon icon={Icon} className="relative size-icon-sm" />
                <span className="sr-only">{label}</span>
              </button>
            ))}
          </div>
          <div className="flex items-center gap-2.5">
            <span
              aria-hidden
              className="grid size-avatar shrink-0 place-items-center rounded-full bg-fill text-text"
            >
              <OrgMark name={orgName} className="size-4" />
            </span>
            <div className="min-w-0">
              <div className="text-text-muted">
                {demo ? "Demo workspace" : "Organization"}
              </div>
              <div className="truncate text-sm font-medium text-text">
                {orgName}
              </div>
            </div>
          </div>
          {demo && (
            <button
              onClick={ws.exitDemo}
              className={`${btn("outline", "sm")} w-full`}
            >
              Exit demo
            </button>
          )}
        </div>
      </aside>
      <div className="min-w-0">
        {/* The container's rounded corner belongs to its top edge, which scrolls out of view with the page; after
            that the square sticky header is what meets the viewport corner. This zero-height sticky layer keeps
            drawing the same corner at the viewport top (shell colour outside the curve, hairline on it) at any
            scroll position. Size follows the container's radius token; colours are theme tokens. */}
        <div
          aria-hidden
          className="pointer-events-none sticky top-0 z-20 hidden h-0 md:block"
        >
          <svg
            viewBox="0 0 20 20"
            className="absolute left-0 top-0 block size-(--radius-2xl)"
          >
            <path d="M0 0H20A20 20 0 0 0 0 20Z" className="fill-bg-subtle" />
            <path
              d="M20 .5A19.5 19.5 0 0 0 .5 20"
              className="fill-none stroke-border"
              vectorEffect="non-scaling-stroke"
            />
          </svg>
        </div>
        <div className="flex min-h-screen flex-col overflow-clip bg-bg md:rounded-tl-2xl md:border-l md:border-t md:border-border">
          <div className="sticky top-0 z-10 flex min-h-[57px] shrink-0 flex-wrap items-center gap-x-3 gap-y-2 border-b border-border bg-bg px-5 py-2">
            <button
              aria-label="Open navigation"
              aria-expanded={navOpen}
              aria-controls="sidebar"
              onClick={() => setNavOpen(true)}
              className={`${btn("ghost", "md", true)} -ml-2 md:hidden`}
            >
              <AnimatedIcon icon={MenuIcon} />
            </button>
            <div
              className={`flex min-w-0 items-center gap-2 text-md text-text max-sm:flex-1 ${demo ? "font-medium" : "font-semibold"}`}
            >
              {!demo && ws.org && !settingUp ? (
                <OrgSwitcher />
              ) : (
                <span className="truncate">{orgName}</span>
              )}
              {demo && <Badge tone="info">Demo data</Badge>}
            </div>
            {demo ? <GlobalSearch /> : <OrgSearch />}
            <button
              aria-label="Notifications"
              onClick={() => setNotif(true)}
              className={`${btn("ghost", "md", true)} relative max-sm:ml-auto`}
            >
              <AnimatedIcon icon={BellIcon} />
              {notices.length > 0 && (
                <span className="absolute right-2 top-2 size-1.5 rounded-full bg-error ring-1 ring-bg" />
              )}
            </button>
            <Drawer
              open={notif}
              title="Notifications"
              onClose={() => setNotif(false)}
            >
              {notices.length ? (
                <ul className="divide-y divide-border">
                  {notices.map((n) => (
                    <li key={n.id}>
                      <Link
                        to={n.to}
                        onClick={() => setNotif(false)}
                        className="block px-5 py-3 hover:bg-bg-subtle focus-visible:outline-offset-[-2px]"
                      >
                        <div className="text-xs text-text-muted">{n.meta}</div>
                        <div className="text-sm font-medium text-text">
                          {n.title}
                        </div>
                        <div className="text-sm text-text-secondary">
                          {n.detail}
                        </div>
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="p-5 text-sm text-text-secondary">
                  Nothing needs your attention right now.
                </p>
              )}
            </Drawer>
          </div>
          {/* Enter-only transition: an exit animation keeps the old wrapper alive, and its <Outlet /> would render a second copy of the new page whose state is then discarded. */}
          <motion.main
            id="main"
            tabIndex={-1}
            key={loc.pathname}
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.15 }}
            className="mx-auto flex w-full max-w-(--container-content) flex-1 flex-col p-5 min-[1400px]:p-[28px] outline-none"
          >
            {ws.apiError && (
              <Alert tone="error" role="alert" className="mb-4">
                <div className="flex items-center justify-between gap-3">
                  <span>{ws.apiError}</span>
                  {/* A refused sign-in on the Sign In page offers the way forward instead of a dismiss: the in-page Reset Password form. */}
                  {!ws.user && ws.failedLogin && loc.pathname === "/login" ? (
                    <button
                      onClick={ws.startPasswordReset}
                      className={btn("ghost", "xs")}
                    >
                      Reset Password
                    </button>
                  ) : (
                    <button
                      onClick={ws.clearError}
                      className={btn("ghost", "xs")}
                    >
                      Dismiss
                    </button>
                  )}
                </div>
              </Alert>
            )}
            {/* Page slot. Stays a plain block (so populated pages lay out exactly as before) and only becomes a
                column flexbox when its direct child is a card-style <EmptyState> (data-empty-state), which then
                grows into the height left under the header and above any sibling sections. */}
            <div className="min-w-0 flex-1 has-[>[data-empty-state]]:flex has-[>[data-empty-state]]:flex-col">
              <ErrorBoundary key={loc.pathname}>
                <Suspense fallback={<LoadingState />}>
                  <Outlet />
                </Suspense>
              </ErrorBoundary>
            </div>
          </motion.main>
        </div>
      </div>
    </div>
  );
}
