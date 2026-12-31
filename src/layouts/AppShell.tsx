import { Suspense, useEffect, useRef, useState } from "react";
import { Link, NavLink, Outlet, useLocation } from "react-router-dom";
import { motion } from "framer-motion";
import { LogIn, LogOut } from "lucide-react";
import AnimatedIcon from "../components/AnimatedIcon";
import {
  SidebarExpandIcon,
  SidebarMinimizeIcon,
} from "../components/sidebarIcons";
import {
  BellIcon,
  ClipboardListIcon,
  GaugeIcon,
  LayersIcon,
  MenuIcon,
  SparklesIcon,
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
import SidebarAvatar from "../components/SidebarAvatar";
import ScrollToTop from "../components/ScrollToTop";
import { useOnboarding, NEXT_CAPTION, SETUP_STEPS } from "../app/setupProgress";
import { useScrollableAttr } from "./useScrollableAttr";
import OrgSwitcher from "../components/OrgSwitcher";
import AiHeaderButton from "../components/AiHeaderButton";
import AiUpgradeBanner from "../components/AiUpgradeBanner";
import SidebarPromoCard from "../components/SidebarPromoCard";
import { aiNeedsUpgrade, useAiAccess } from "../app/aiAccess";
import SlidingThumb from "../components/SlidingThumb";
import RailTooltip from "../components/RailTooltip";
import { useSidebar } from "../hooks/useSidebar";
import { Badge, btn } from "../components/ui";
import { GenericPageSkeleton } from "../components/PageSkeletons";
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
 * Drawn with the shared promo card (fluid brand gradient + notched panel), so it follows light/dark themes.
 * Sign in reuses the existing /login route.
 */
function LocalModeBanner() {
  return (
    <SidebarPromoCard
      label="Local mode"
      chip="This browser"
      title="Local mode"
      icon={MonitorIcon}
      to="/login"
      action="Sign in"
    >
      Your data stays in this browser. Sign in to move to your account.
    </SidebarPromoCard>
  );
}

/** Icon-only forms of the sidebar footer cards, used when the sidebar is the compact rail. Same data, same destinations. */
function SetupChip({ resume }: { resume: boolean }) {
  const p = useOnboarding();
  if (!p.active) return null;
  const text = `Workspace setup · step ${p.step} of ${SETUP_STEPS.length}`;
  const chip = (
    <span
      role="progressbar"
      aria-label="Workspace setup"
      aria-valuemin={1}
      aria-valuemax={SETUP_STEPS.length}
      aria-valuenow={p.step}
      aria-valuetext={`Step ${p.step} of ${SETUP_STEPS.length}`}
      className="grid size-8 place-items-center rounded-lg border border-border bg-bg text-xxs font-medium tabular-nums text-[#735ee9]"
    >
      {p.step}/{SETUP_STEPS.length}
    </span>
  );
  return (
    <RailTooltip text={`${text}: ${NEXT_CAPTION[p.step - 1]}`}>
      {resume ? (
        <Link to="/" aria-label={text} className="rounded-lg">
          {chip}
        </Link>
      ) : (
        chip
      )}
    </RailTooltip>
  );
}

function RailLink({
  to,
  label,
  tip,
  children,
  primary = false,
}: {
  to: string;
  label: string;
  tip: string;
  children: React.ReactNode;
  primary?: boolean;
}) {
  return (
    <RailTooltip text={tip}>
      <Link
        to={to}
        aria-label={label}
        className={`${btn(primary ? "primary" : "outline", "sm", true)} min-h-0`}
      >
        {children}
      </Link>
    </RailTooltip>
  );
}

export default function AppShell() {
  const loc = useLocation(),
    ws = useWorkspace(),
    demo = ws.mode === "demo",
    [notif, setNotif] = useState(false),
    [navOpen, setNavOpen] = useState(false),
    { pref, resolved, setPref } = useTheme(),
    counts = useNavCounts(),
    ai = useAiAccess(),
    onboarding = useOnboarding(),
    // While the Overview onboarding is showing, the header and sidebar read "Set up your workspace" (see Paper).
    // With other organizations on the account the organization switcher stays, so setup can always be left.
    settingUp =
      !demo && onboarding.active && loc.pathname === "/" && !ws.orgs.length,
    // Icon-only rail: always on tablet, user's choice on desktop (see useSidebar).
    { compact, canToggle, toggle } = useSidebar();
  // The footer's theme switcher is a row when the sidebar is expanded and a column when it is the rail, and it stays
  // mounted across the change. For as long as the sidebar is resizing (its width transition is 200ms) the switcher's
  // thumb is held to its option instead of gliding, so it can't slide vertically between the two layouts.
  // Set while rendering (not in an effect), so the very commit that flips `compact` already has it.
  const [seenCompact, setSeenCompact] = useState(compact);
  const [resizing, setResizing] = useState(false);
  if (seenCompact !== compact) {
    setSeenCompact(compact);
    setResizing(true);
  }
  useEffect(() => {
    if (!resizing) return;
    const t = setTimeout(() => setResizing(false), 260); // 200ms width transition + a frame or two to settle
    return () => clearTimeout(t);
  }, [resizing, compact]); // a quick second toggle restarts the wait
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
    <div
      className="min-h-screen bg-bg-subtle md:grid md:grid-cols-[var(--sidebar-w)_1fr] md:transition-[grid-template-columns] md:duration-200 md:ease-out"
      style={
        {
          "--sidebar-w": compact ? "4.2rem" : "var(--container-sidebar)",
        } as React.CSSProperties
      }
    >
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
        data-rail={compact ? "" : undefined}
        className={`fixed inset-y-0 left-0 z-40 flex w-(--container-sidebar) flex-col border-r border-border bg-bg-subtle transition-transform duration-200 md:sticky md:top-0 md:z-auto md:h-screen md:w-auto md:translate-x-0 md:self-start md:overflow-x-hidden md:border-r-0 ${navOpen ? "translate-x-0" : "-translate-x-full max-md:invisible"}`}
      >
        <div
          className={`relative flex h-[57px] shrink-0 items-center after:absolute after:bottom-0 after:h-px after:bg-border md:transition-[padding] md:duration-200 ${compact ? "px-[calc((var(--sidebar-w)_-_30px)_/_2)] after:inset-x-2" : "pl-4 pr-3 after:inset-x-3"}`}
        >
          {compact && canToggle ? (
            <RailTooltip text="Expand sidebar">
              <button
                aria-label="Expand sidebar"
                aria-expanded={false}
                aria-controls="sidebar"
                onClick={toggle}
                className="group/logo relative grid size-[30px] cursor-pointer place-items-center rounded-md bg-fill text-text-muted hover:text-text"
              >
                <img
                  src={
                    resolved === "dark" ? "/logo_light.png" : "/logo_dark.png"
                  }
                  alt=""
                  className="size-5 object-contain transition-opacity group-hover/logo:opacity-0 group-focus-visible/logo:opacity-0"
                />
                <SidebarExpandIcon
                  aria-hidden
                  className="absolute size-icon-lg opacity-0 transition-opacity group-hover/logo:opacity-100 group-focus-visible/logo:opacity-100"
                />
              </button>
            </RailTooltip>
          ) : (
            <span className="grid size-[30px] shrink-0 place-items-center rounded-md bg-fill">
              <img
                src={resolved === "dark" ? "/logo_light.png" : "/logo_dark.png"}
                alt="Sentry"
                className="size-5 object-contain"
              />
            </span>
          )}
          {!compact && (
            <>
              <div className="ml-2.5 min-w-0 flex-1 whitespace-nowrap">
                <div className="text-md font-medium leading-none text-text">
                  Sentry
                </div>
                <div className="mt-1 truncate text-xs text-text-muted">
                  Predictive maintenance
                </div>
              </div>
              {canToggle && (
                <RailTooltip text="Minimize sidebar" className="shrink-0">
                  <button
                    aria-label="Minimize sidebar"
                    aria-expanded
                    aria-controls="sidebar"
                    onClick={toggle}
                    className={`${btn("ghost", "sm", true)} group min-h-0`}
                  >
                    <SidebarMinimizeIcon
                      aria-hidden
                      className="size-icon-lg text-icon group-hover:text-text"
                    />
                  </button>
                </RailTooltip>
              )}
            </>
          )}
        </div>
        <nav
          ref={navRef}
          aria-label="Primary"
          className={`chat-scroll flex-1 space-y-1.5 overflow-y-auto overflow-x-hidden data-scrollable:overscroll-y-none md:transition-[padding] md:duration-200 ${compact ? "px-2 py-3" : "p-3"}`}
        >
          {nav.map(({ to, label, icon: Icon }) => (
            <RailTooltip key={to} text={label} enabled={compact}>
              <NavLink
                to={to}
                end={to === "/"}
                title={compact ? undefined : label}
                aria-description={counts?.[to as keyof typeof counts]?.label}
                className={({ isActive }) =>
                  `group relative flex h-9 items-center rounded-lg text-[13px] leading-5 transition-colors focus-visible:outline-offset-[-2px] ${compact ? "px-[calc((var(--sidebar-w)_-_28px)_/_2_-_0.5rem)]" : "px-1"} ${isActive ? "bg-fill font-semibold text-text" : "font-medium text-text-muted hover:bg-fill/55 hover:text-text"}`
                }
              >
                {({ isActive }) => (
                  <>
                    <span
                      className={`grid size-7 shrink-0 place-items-center rounded-[8px] ${isActive ? "bg-bg" : ""}`}
                    >
                      <AnimatedIcon
                        icon={Icon}
                        className={`size-[16px] ${isActive ? "text-text" : "text-icon group-hover:text-text"}`}
                      />
                    </span>
                    <span
                      className={`overflow-hidden whitespace-nowrap transition-[max-width,margin,opacity] duration-200 ${compact ? "ml-0 max-w-0 opacity-0" : "ml-2.5 max-w-[180px] opacity-100"}`}
                    >
                      {label}
                    </span>
                    {(() => {
                      const count = counts?.[to as keyof typeof counts];

                      return count && count.value > 0 ? (
                        <span
                          className={`nav-count nav-count-${count.tone} ${compact ? "" : "ml-3"}`}
                          aria-hidden
                        >
                          {compact && count.value > 99
                            ? "99+"
                            : count.value.toLocaleString()}
                        </span>
                      ) : null;
                    })()}
                  </>
                )}
              </NavLink>
            </RailTooltip>
          ))}
        </nav>
        {compact ? (
          <div className="flex flex-col items-center gap-3 border-t border-border px-2 py-3 text-xs">
            {!demo &&
              (ws.user ? (
                <SetupChip resume={loc.pathname !== "/"} />
              ) : (
                <RailLink
                  to="/login"
                  label="Sign in"
                  tip="Local mode · Sign in"
                >
                  <LogIn aria-hidden className="size-icon-lg" />
                </RailLink>
              ))}
            {!demo &&
              ws.user &&
              ws.org &&
              !onboarding.active &&
              aiNeedsUpgrade(ai) && (
                <RailLink
                  to="/billing"
                  label="Upgrade to unlock Sentry AI"
                  tip="Unlock Sentry AI · Upgrade"
                  primary
                >
                  <AnimatedIcon icon={SparklesIcon} className="size-icon-lg" />
                </RailLink>
              )}
            <div
              role="radiogroup"
              aria-label="Theme"
              className="relative flex w-full flex-col gap-0.5 rounded-md bg-fill p-0.5"
            >
              <SlidingThumb
                hold={resizing}
                className="rounded-sm bg-bg shadow-popover"
              />
              {themeOptions.map(({ v, label, icon: Icon }) => (
                <RailTooltip key={v} text={label}>
                  <button
                    role="radio"
                    aria-checked={pref === v}
                    onClick={() => setPref(v)}
                    className={`relative flex h-[26px] w-full cursor-pointer items-center justify-center rounded-sm transition-colors ${pref === v ? "text-text" : "text-text-secondary hover:text-text"}`}
                  >
                    <AnimatedIcon
                      icon={Icon}
                      className="relative size-[14px]"
                    />
                    <span className="sr-only">{label}</span>
                  </button>
                </RailTooltip>
              ))}
            </div>
            <RailTooltip
              text={`${demo ? "Demo workspace" : "Organization"} · ${orgName}`}
            >
              <span
                role="img"
                aria-label={`${demo ? "Demo workspace" : "Organization"}: ${orgName}`}
                className="grid size-avatar shrink-0 place-items-center rounded-full bg-fill text-text"
              >
                <SidebarAvatar picture={demo ? undefined : ws.user?.picture} orgName={orgName} />
              </span>
            </RailTooltip>
            {demo && (
              <RailTooltip text="Exit demo">
                <button
                  aria-label="Exit demo"
                  onClick={ws.exitDemo}
                  className={`${btn("outline", "sm", true)} min-h-0`}
                >
                  <LogOut aria-hidden className="size-icon-lg" />
                </button>
              </RailTooltip>
            )}
          </div>
        ) : (
          <div className="space-y-3 border-t border-border p-3 text-xs">
            {!demo &&
              (ws.user ? (
                <SetupCard resume={loc.pathname !== "/"} />
              ) : (
                <LocalModeBanner />
              ))}
            {!demo &&
              ws.user &&
              ws.org &&
              !onboarding.active &&
              aiNeedsUpgrade(ai) && <AiUpgradeBanner />}
            <div
              role="radiogroup"
              aria-label="Theme"
              className="relative flex gap-0.5 rounded-md bg-fill p-0.5"
            >
              <SlidingThumb
                hold={resizing}
                className="rounded-sm bg-bg shadow-popover"
              />
              {themeOptions.map(({ v, label, icon: Icon }) => (
                <button
                  key={v}
                  role="radio"
                  aria-checked={pref === v}
                  title={label}
                  onClick={() => setPref(v)}
                  className={`relative cursor-pointer flex h-[26px] flex-1 items-center justify-center rounded-sm transition-colors ${pref === v ? "text-text" : "text-text-secondary hover:text-text"}`}
                >
                  <AnimatedIcon icon={Icon} className="relative size-[14px]" />
                  <span className="sr-only">{label}</span>
                </button>
              ))}
            </div>
            <div className="flex items-center gap-2.5">
              <span
                aria-hidden
                className="grid size-avatar shrink-0 place-items-center rounded-full bg-fill text-text"
              >
                <SidebarAvatar picture={demo ? undefined : ws.user?.picture} orgName={orgName} />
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
        )}
      </aside>
      <div className="min-w-0">
        {/* The container's rounded corner belongs to its top edge, which scrolls out of view with the page; after
            that the square sticky header is what meets the viewport corner. This zero-height sticky layer keeps
            drawing the same corner at the viewport top (shell colour outside the curve, hairline on it) at any
            scroll position. Size follows the container's radius token; colours are theme tokens. */}
        <div
          aria-hidden
          className="pointer-events-none sticky top-0 z-[calc(var(--z-header)+1)] hidden h-0 md:block"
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
          <div className="sticky top-0 z-(--z-header) flex min-h-[57px] shrink-0 flex-wrap items-center gap-x-3 gap-y-2 border-b border-border bg-bg px-5 py-2">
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
              className={`${btn("ghost", "md", true)} relative min-h-0 min-w-0 max-sm:ml-auto`}
            >
              <AnimatedIcon icon={BellIcon} />
              {notices.length > 0 && (
                <span className="absolute right-2 top-2 size-1.5 rounded-full bg-error ring-1 ring-bg" />
              )}
            </button>
            {!demo && ws.user && ws.org && !settingUp && (
              <AiHeaderButton access={ai} />
            )}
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
            {/* Page slot. Stays a plain block (so populated pages lay out exactly as before) and only becomes a
                column flexbox when its direct child is a card-style <EmptyState> (data-empty-state), which then
                grows into the height left under the header and above any sibling sections. */}
            <div className="min-w-0 flex-1 has-[>[data-empty-state]]:flex has-[>[data-empty-state]]:flex-col">
              <ErrorBoundary key={loc.pathname}>
                {/* Safety net only: every route carries its own boundary and skeleton (app/App.tsx). */}
                <Suspense fallback={<GenericPageSkeleton />}>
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
