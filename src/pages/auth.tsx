import { useEffect, useId, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { useNavigate } from "react-router-dom";
import { Eye, EyeOff, Lock, Mail, User } from "lucide-react";
import AnimatedIcon from "../components/AnimatedIcon";
import { GoogleButton } from "../components/GoogleButton";
import { FLUID_BG, FluidLayers } from "../components/FluidGradient";
import { ArrowRightIcon } from "../components/animatedIcons";
import { btn, hintCls, inputCls, labelCls, PageHeader } from "../components/ui";
import { PASSWORD_HINT, passwordProblem } from "../data/passwordPolicy";
import { useTheme } from "../app/theme";
import { useWorkspace } from "../app/workspace";
import { useToast } from "../components/Toast";

// Field height scales with the viewport height (never above the design-system size), so both modes fit in 100dvh.
const inp = `${inputCls} mt-0! pl-10 h-[clamp(2.5rem,5.6dvh,var(--spacing-field))]!`,
  lab = `block ${labelCls}`;

/** Field with a leading icon. The label is tied by id so the toggle button never becomes part of the label's text. */
function Field({
  id,
  label,
  icon: Icon,
  trailing,
  hint,
  children,
}: {
  id: string;
  label: string;
  icon: typeof Mail;
  trailing?: React.ReactNode;
  hint?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div>
      <label htmlFor={id} className={lab}>
        {label}
      </label>
      <div className="relative mt-[clamp(0.25rem,0.9dvh,0.5rem)]">
        {children}
        <Icon
          aria-hidden
          className="pointer-events-none absolute left-3.5 top-1/2 size-icon-lg -translate-y-1/2 text-icon"
        />
        {trailing}
      </div>
      {hint}
    </div>
  );
}

/**
 * Brand panel, built from code instead of a raster image.
 * The panel is a size container, so every measurement below is in cqw/cqh (% of the panel itself).
 * That keeps the composition identical to the reference at any panel size: no cropping, no distortion.
 */
const panelText: React.CSSProperties = {
  position: "absolute",
  margin: 0,
  color: "#fff",
  fontWeight: 400,
  lineHeight: 1.2,
  letterSpacing: "-0.025em",
  whiteSpace: "nowrap",
  fontSize: "min(6.3cqw, 5.2cqh)",
};

function BrandPanel() {
  return (
    <div
      className="relative hidden border-l border-border lg:block"
      style={{ background: FLUID_BG, containerType: "size" }}
    >
      {/* Decorative layers: drifting glows + fine grain (shared with the sidebar banners). They sit before the
          content in DOM order, so the headline, logo and tagline paint above them untouched. */}
      <FluidLayers />
      <p style={{ ...panelText, left: "5.9cqw", top: "min(7.5cqw, 6cqh)" }}>
        Always watching what
        <br />
        matters most.
      </p>
      <svg
        aria-hidden
        viewBox="0 0 116 97"
        fill="#fff"
        style={{
          position: "absolute",
          left: "50%",
          top: "50%",
          height: "min(14.2cqw, 11.2cqh)",
          width: "auto",
          transform: "translate(-50%, -50%)",
        }}
      >
        <path d="M0 46a50 46 0 0 1 100 0z" />
        <path d="M16 51h100a50 46 0 0 1-100 0z" />
      </svg>
      <p
        style={{
          ...panelText,
          right: "5.9cqw",
          bottom: "min(4.7cqw, 4cqh)",
          textAlign: "right",
        }}
      >
        Helping engineers spot drift
        <br />
        earlier and plan better.
      </p>
    </div>
  );
}

/**
 * Reset Password, shown in place of the Sign In form (same card, same fields, same button). Signed-out reset: the
 * server sets the new password for the email (POST /api/auth/reset-password). That route is switched off where no
 * proof of ownership exists (see server/accounts.ts), and then the server's message appears in the error notice.
 */
function ResetForm({
  email,
  onDone,
}: {
  email: string;
  onDone: (email: string) => void;
}) {
  const ws = useWorkspace(),
    uid = useId(),
    [r, setR] = useState({ email, pw: "", confirm: "" }),
    [err, setErr] = useState<{ pw?: string; confirm?: string }>({}),
    [busy, setBusy] = useState(false),
    [show, setShow] = useState(false);
  const toggle = (
    <button
      type="button"
      aria-label={show ? "Hide passwords" : "Show passwords"}
      aria-pressed={show}
      onClick={() => setShow((s) => !s)}
      className="absolute right-1.5 top-1/2 grid size-8 -translate-y-1/2 cursor-pointer place-items-center rounded-md text-icon transition-colors hover:text"
    >
      {show ? (
        <EyeOff aria-hidden className="size-icon-lg" />
      ) : (
        <Eye aria-hidden className="size-icon-lg" />
      )}
    </button>
  );
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    const problem = passwordProblem(r.pw);
    if (problem) return setErr({ pw: `${problem}.` });
    if (r.pw !== r.confirm)
      return setErr({ confirm: "Passwords don't match." });
    setErr({});
    setBusy(true);
    const ok = await ws.resetPassword(r.email, r.pw);
    setBusy(false);
    if (ok) onDone(r.email.trim());
  };
  const msg = (id: string, text?: string) =>
    text ? (
      <span id={id} role="alert" className="mt-1.5 block text-xs text-error">
        {text}
      </span>
    ) : undefined;
  return (
    <>
      <h1 className="text-[clamp(1.5rem,4dvh,2rem)] font-medium leading-[1.1] tracking-[-0.03em] text-text">
        Reset your password
      </h1>
      <p className="mb-[clamp(0.75rem,2.4dvh,1.5rem)] mt-[clamp(0.375rem,1.2dvh,0.75rem)] text-[clamp(0.75rem,1.8dvh,0.875rem)] text-text-secondary">
        Enter your email address and choose a new password.
      </p>
      <form onSubmit={submit} className="space-y-[clamp(0.5rem,1.8dvh,1rem)]">
        <Field id={`${uid}-email`} label="Email" icon={Mail}>
          <input
            id={`${uid}-email`}
            required
            type="email"
            autoComplete="email"
            value={r.email}
            onChange={(e) => setR({ ...r, email: e.target.value })}
            className={inp}
          />
        </Field>
        <Field
          id={`${uid}-pw`}
          label="New password"
          icon={Lock}
          trailing={toggle}
          hint={
            msg(`${uid}-pw-note`, err.pw) ?? (
              <span id={`${uid}-pw-note`} className={hintCls}>
                {PASSWORD_HINT}
              </span>
            )
          }
        >
          <input
            id={`${uid}-pw`}
            required
            type={show ? "text" : "password"}
            autoComplete="new-password"
            aria-invalid={err.pw ? true : undefined}
            aria-describedby={`${uid}-pw-note`}
            value={r.pw}
            onChange={(e) => setR({ ...r, pw: e.target.value })}
            className={`${inp} pr-11`}
          />
        </Field>
        <Field
          id={`${uid}-confirm`}
          label="Confirm new password"
          icon={Lock}
          trailing={toggle}
          hint={msg(`${uid}-confirm-note`, err.confirm)}
        >
          <input
            id={`${uid}-confirm`}
            required
            type={show ? "text" : "password"}
            autoComplete="new-password"
            aria-invalid={err.confirm ? true : undefined}
            aria-describedby={err.confirm ? `${uid}-confirm-note` : undefined}
            value={r.confirm}
            onChange={(e) => setR({ ...r, confirm: e.target.value })}
            className={`${inp} pr-11`}
          />
        </Field>
        <button
          disabled={busy}
          className={`${btn("primary")} h-[clamp(2.5rem,5.6dvh,var(--spacing-field))]! w-full gap-2 rounded-xl min-[90rem]:rounded-lg`}
        >
          {busy ? "Please wait…" : "Reset Password"}
          {!busy && <AnimatedIcon icon={ArrowRightIcon} aria-hidden />}
        </button>
      </form>
    </>
  );
}

/** Shown after Google sign-in when a password account already uses that email: the password, once, connects them. */
function LinkForm({ email }: { email: string }) {
  const ws = useWorkspace(),
    nav = useNavigate(),
    uid = useId(),
    [password, setPassword] = useState(""),
    [busy, setBusy] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    const ok = await ws.linkGoogle(password);
    setBusy(false);
    if (ok) nav("/");
  };
  return (
    <>
      <h1 className="text-[clamp(1.5rem,4dvh,2rem)] font-medium leading-[1.1] tracking-[-0.03em] text-text">
        Connect Google
      </h1>
      <p className="mb-[clamp(0.75rem,2.4dvh,1.5rem)] mt-[clamp(0.375rem,1.2dvh,0.75rem)] text-[clamp(0.75rem,1.8dvh,0.875rem)] text-text-secondary">
        An account for <b>{email}</b> already exists. Enter its password once to
        sign in with Google from now on.
      </p>
      <form onSubmit={submit} className="space-y-[clamp(0.5rem,1.8dvh,1rem)]">
        <Field id={`${uid}-password`} label="Password" icon={Lock}>
          <input
            id={`${uid}-password`}
            required
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className={inp}
          />
        </Field>
        <button
          disabled={busy}
          className={`${btn("primary")} h-[clamp(2.5rem,5.6dvh,var(--spacing-field))]! w-full gap-2 rounded-xl min-[90rem]:rounded-lg`}
        >
          {busy ? "Please wait…" : "Connect and sign in"}
          {!busy && <AnimatedIcon icon={ArrowRightIcon} aria-hidden />}
        </button>
      </form>
    </>
  );
}

export function AuthPage() {
  const ws = useWorkspace(),
    nav = useNavigate(),
    { resolved } = useTheme(),
    uid = useId(),
    [mode, setMode] = useState<"login" | "register">("login"),
    [f, setF] = useState({ name: "", email: "", password: "" }),
    [busy, setBusy] = useState(false),
    [show, setShow] = useState(false),
    toast = useToast(),
    reduce = useReducedMotion(),
    resetting = !!ws.passwordReset;
  // A sign-in failure notice belongs to this page: leaving it (without signing in) takes the notice with it.
  const clearSignInNotice = ws.clearError;
  useEffect(() => () => clearSignInNotice(), []); // eslint-disable-line react-hooks/exhaustive-deps
  if (ws.user)
    return (
      <>
        <PageHeader title="Account" />
        <p className="text-sm">
          Signed in as <b>{ws.user.name}</b> ({ws.user.email}).{" "}
          <button onClick={ws.logout} className="underline underline-offset-2">
            Sign out
          </button>
        </p>
      </>
    );
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    const ok =
      mode === "login"
        ? await ws.login(f.email, f.password)
        : await ws.register(f.name, f.email, f.password);
    setBusy(false);
    if (ok) nav("/");
  };
  const register = mode === "register";
  return (
    // The page lives inside AppShell, below its 58px header (57px bar + 1px frame border) and inside <main>'s vertical
    // padding (--mp = 2 x 20px, or 2 x 28px from 1400px). min-h is therefore the space the shell really leaves, not
    // 100dvh, so the card centres in it and a viewport that fits the card needs no scroll. The card keeps its old size
    // (viewport height minus the wrapper's own padding, capped at 42rem); when it is taller than the space, the wrapper grows and the page scrolls.
    <div className="mx-auto flex min-h-[calc(100dvh-58px-var(--mp))] w-full max-w-[69rem] items-center justify-center px-4 py-(--ay) [--ay:clamp(0.5rem,3dvh,3.5rem)] [--mp:2.5rem] min-[1400px]:max-w-[66.5rem] min-[1400px]:[--mp:3.5rem]">
      <div className="card grid h-[min(calc(100dvh-2*var(--ay)),42rem)] w-full max-w-[34rem] grid-rows-[minmax(0,1fr)] overflow-hidden lg:max-w-none lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div className="flex min-h-0 flex-col overflow-y-auto px-6 py-[clamp(1rem,3.6dvh,2.5rem)] sm:px-8 lg:px-10">
          <div className="flex shrink-0 items-center gap-2.5">
            <span className="grid size-[30px] shrink-0 place-items-center rounded-md bg-fill">
              <img
                src={resolved === "dark" ? "/logo_light.png" : "/logo_dark.png"}
                alt=""
                className="size-5 object-contain"
              />
            </span>
            <div>
              <div className="text-md font-medium leading-none text-text">
                Sentry
              </div>
              <div className="mt-1 text-xs text-text-muted">
                Predictive maintenance
              </div>
            </div>
          </div>
          <div className="flex min-h-0 flex-1 flex-col justify-center py-[clamp(0.75rem,3dvh,2rem)]">
            {/* The Sign In / Create account form and the Reset Password form swap in place. Only that swap animates; switching between Sign in and Create account is unchanged. */}
            <AnimatePresence mode="wait" initial={false}>
              <motion.div
                key={ws.googleLink ? "link" : resetting ? "reset" : "auth"}
                className="w-full max-w-sm"
                initial={{ opacity: 0, y: reduce ? 0 : 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: reduce ? 0 : -8 }}
                transition={{ duration: reduce ? 0 : 0.18 }}
              >
                {ws.googleLink ? (
                  <LinkForm email={ws.googleLink.email} />
                ) : resetting ? (
                  <ResetForm
                    email={ws.passwordReset!.email}
                    onDone={(email) => {
                      ws.cancelPasswordReset();
                      setF({ name: "", email, password: "" });
                      setShow(false);
                      toast.success(
                        "Password reset successful. Sign in with your new password.",
                      );
                    }}
                  />
                ) : (
                  <>
                    <h1 className="text-[clamp(1.5rem,4dvh,2rem)] font-medium leading-[1.1] tracking-[-0.03em] text-text">
                      {register ? "Create your account" : "Sign in to Sentry"}
                    </h1>
                    <p
                      className={`${register ? "mb-[clamp(0.75rem,2.4dvh,1.5rem)]" : "mb-[clamp(0.75rem,4.5dvh,1.5rem)]"} mt-[clamp(0.375rem,1.2dvh,0.75rem)] text-[clamp(0.75rem,1.8dvh,0.875rem)] text-text-secondary`}
                    >
                      Your organization's data is stored on the Sentry server
                      and visible only to its members.
                    </p>
                    <form
                      onSubmit={submit}
                      className={`space-y-[clamp(0.5rem,1.8dvh,1rem)] ${!register ? "space-y-[clamp(0.5rem,2.8dvh,1rem)]" : ""}`}
                    >
                      {register && (
                        <Field id={`${uid}-name`} label="Name" icon={User}>
                          <input
                            id={`${uid}-name`}
                            required
                            autoComplete="name"
                            value={f.name}
                            onChange={(e) =>
                              setF({ ...f, name: e.target.value })
                            }
                            className={inp}
                          />
                        </Field>
                      )}
                      <Field id={`${uid}-email`} label="Email" icon={Mail}>
                        <input
                          id={`${uid}-email`}
                          required
                          type="email"
                          autoComplete="email"
                          value={f.email}
                          onChange={(e) =>
                            setF({ ...f, email: e.target.value })
                          }
                          className={inp}
                        />
                      </Field>
                      <Field
                        id={`${uid}-password`}
                        label="Password"
                        icon={Lock}
                        hint={
                          register ? (
                            <span id={`${uid}-pw-hint`} className={hintCls}>
                              Use at least 8 characters.
                            </span>
                          ) : undefined
                        }
                        trailing={
                          <button
                            type="button"
                            aria-label={
                              show ? "Hide password" : "Show password"
                            }
                            aria-pressed={show}
                            onClick={() => setShow((s) => !s)}
                            className="absolute right-1.5 top-1/2 grid size-8 -translate-y-1/2 cursor-pointer place-items-center rounded-md text-icon transition-colors hover:text"
                          >
                            {show ? (
                              <EyeOff aria-hidden className="size-icon-lg" />
                            ) : (
                              <Eye aria-hidden className="size-icon-lg" />
                            )}
                          </button>
                        }
                      >
                        <input
                          id={`${uid}-password`}
                          required
                          type={show ? "text" : "password"}
                          autoComplete={
                            register ? "new-password" : "current-password"
                          }
                          aria-describedby={
                            register ? `${uid}-pw-hint` : undefined
                          }
                          minLength={register ? 8 : undefined}
                          value={f.password}
                          onChange={(e) =>
                            setF({ ...f, password: e.target.value })
                          }
                          className={`${inp} pr-11`}
                        />
                      </Field>
                      <button
                        disabled={busy}
                        className={`${btn("primary")} h-[clamp(2.5rem,5.6dvh,var(--spacing-field))]! w-full gap-2 rounded-xl min-[90rem]:rounded-lg`}
                      >
                        {busy
                          ? "Please wait…"
                          : register
                            ? "Create account"
                            : "Sign in"}
                        {!busy && (
                          <AnimatedIcon icon={ArrowRightIcon} aria-hidden />
                        )}
                      </button>
                    </form>
                    <div className="my-[clamp(0.5rem,1.6dvh,1rem)] flex items-center gap-3 text-xs text-text-muted before:h-px before:flex-1 before:bg-border after:h-px after:flex-1 after:bg-border">
                      or
                    </div>
                    <GoogleButton disabled={busy} />
                  </>
                )}
              </motion.div>
            </AnimatePresence>
          </div>
          <p className="w-full max-w-sm shrink-0 border-t border-border pt-[clamp(0.5rem,2dvh,1.25rem)] text-sm text-text-muted">
            {ws.googleLink
              ? "Not your account?"
              : resetting
              ? "Remembered your password?"
              : register
                ? "Already have an account?"
                : "New to Sentry?"}{" "}
            <button
              onClick={() => {
                ws.clearError();
                setShow(false);
                if (ws.googleLink) return ws.cancelGoogleLink();
                if (resetting) return ws.cancelPasswordReset();
                setMode(register ? "login" : "register");
              }}
              className="cursor-pointer font-medium text-text underline underline-offset-2"
            >
              {ws.googleLink || resetting || register ? "Sign in" : "Create an account"}
            </button>
          </p>
        </div>
        <BrandPanel />
      </div>
    </div>
  );
}
