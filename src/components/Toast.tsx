import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import AnimatedIcon from "./AnimatedIcon";
import { XIcon } from "./animatedIcons";
import { alertIcon, btn } from "./ui";

/**
 * The one notification system. Every alert in the app (API failures, "saved" confirmations, import results, sign-in
 * problems) goes through `useToast()`; nothing else renders transient alerts.
 *
 * - A fixed, viewport-level overlay at the top right (just under the sticky header). It is portalled to <body>, so it never
 *   takes space in the page, never shifts content, and stays put however far the page is scrolled.
 * - The provider lives above the router's routes, so a toast survives navigation between pages.
 * - Informational toasts (no action) dismiss themselves after a short, length-aware delay. Action-required toasts (they
 *   carry an action button) stay until the user acts or dismisses them. The timer pauses while the pointer or focus is on a toast.
 * - Type is shown by border colour + icon on the normal surface; there is no tinted fill.
 */
export type ToastTone = "success" | "error" | "warning" | "info";

export interface ToastAction {
  label: string;
  onClick: () => void;
  /** Leave the toast open after the action runs. Default: the toast closes. */
  keepOpen?: boolean;
}
export interface ToastInput {
  /** Same id = update in place (and restart its timer) instead of stacking a duplicate. Defaults to tone + text. */
  id?: string;
  tone?: ToastTone;
  title?: string;
  message: string;
  /** An action makes the toast action-required: it will not auto-dismiss. */
  action?: ToastAction;
  /** Force sticky (true) or auto-dismissing (false). Defaults to sticky exactly when there is an action. */
  persistent?: boolean;
  /** Override the auto-dismiss delay in ms. */
  duration?: number;
}
interface ToastItem extends Required<
  Pick<ToastInput, "id" | "tone" | "message">
> {
  title?: string;
  action?: ToastAction;
  persistent: boolean;
  duration: number;
  stamp: number;
}
type Shorthand = (
  message: string,
  opts?: Omit<ToastInput, "message" | "tone">,
) => string;
export interface ToastApi {
  show: (t: ToastInput) => string;
  success: Shorthand;
  error: Shorthand;
  warning: Shorthand;
  info: Shorthand;
  dismiss: (id: string) => void;
  clear: () => void;
}

const MAX_VISIBLE = 5;
const BASE_MS: Record<ToastTone, number> = {
  success: 3500,
  info: 4500,
  warning: 6000,
  error: 6000,
};
/** Long enough to read comfortably (about 35 ms per character on top of a base), never more than 9 s. */
export const toastDuration = (tone: ToastTone, text: string) =>
  Math.min(9000, BASE_MS[tone] + text.length * 35);

/** Every toast type shares one neutral border; the type is still conveyed by the icon colour and the ARIA role. */
const BORDER = "border-border";
// const iconColor: Record<ToastTone, string> = {
//   success: "text-success",
//   error: "text-error",
//   warning: "text-warning-solid",
//   info: "text-accent",
// };

/** One soft, near-white icon colour for every type (a step below the main text colour in dark mode); the shape of the icon says the type. */
const ICON_COLOR = "text-text-label";

const Ctx = createContext<ToastApi | null>(null);
export function useToast(): ToastApi {
  const v = useContext(Ctx);
  if (!v) throw new Error("useToast must be used inside <ToastProvider>");
  return v;
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const seq = useRef(0);

  const dismiss = useCallback(
    (id: string) => setItems((xs) => xs.filter((x) => x.id !== id)),
    [],
  );
  const clear = useCallback(() => setItems([]), []);
  const show = useCallback((t: ToastInput) => {
    const tone = t.tone ?? "info";
    const id = t.id ?? `${tone}:${t.title ?? ""}:${t.message}`;
    const persistent = t.persistent ?? !!t.action;
    const item: ToastItem = {
      id,
      tone,
      title: t.title,
      message: t.message,
      action: t.action,
      persistent,
      duration:
        t.duration ?? toastDuration(tone, `${t.title ?? ""}${t.message}`),
      stamp: ++seq.current,
    };
    setItems((xs) => {
      const at = xs.findIndex((x) => x.id === id);
      let next =
        at >= 0 ? xs.map((x, i) => (i === at ? item : x)) : [...xs, item];
      while (next.length > MAX_VISIBLE) {
        const drop = next.findIndex((x) => !x.persistent);
        next = next.filter((_, i) => i !== (drop >= 0 ? drop : 0));
      }
      return next;
    });
    return id;
  }, []);

  const api = useMemo<ToastApi>(() => {
    const by =
      (tone: ToastTone): Shorthand =>
      (message, opts) =>
        show({ ...opts, tone, message });
    return {
      show,
      dismiss,
      clear,
      success: by("success"),
      error: by("error"),
      warning: by("warning"),
      info: by("info"),
    };
  }, [show, dismiss, clear]);

  return (
    <Ctx.Provider value={api}>
      {children}
      <ToastViewport items={items} dismiss={dismiss} />
    </Ctx.Provider>
  );
}

function ToastViewport({
  items,
  dismiss,
}: {
  items: ToastItem[];
  dismiss: (id: string) => void;
}) {
  const reduce = useReducedMotion();
  if (typeof document === "undefined") return null;
  return createPortal(
    <div
      role="region"
      aria-label="Toast messages"
      className="pointer-events-none fixed right-4 top-[4.5rem] z-[100] flex flex-col items-end gap-2 sm:right-5"
    >
      <AnimatePresence mode="popLayout" initial={false}>
        {items.map((t) => (
          <motion.div
            key={t.id}
            layout={!reduce}
            initial={
              reduce ? { opacity: 0 } : { opacity: 0, y: -14, scale: 0.97 }
            }
            animate={reduce ? { opacity: 1 } : { opacity: 1, y: 0, scale: 1 }}
            exit={
              reduce
                ? { opacity: 0 }
                : {
                    opacity: 0,
                    x: 28,
                    transition: { duration: 0.18, ease: "easeIn" },
                  }
            }
            transition={{
              type: "spring",
              stiffness: 420,
              damping: 34,
              mass: 0.8,
            }}
            className="pointer-events-auto"
          >
            <ToastCard t={t} dismiss={dismiss} />
          </motion.div>
        ))}
      </AnimatePresence>
    </div>,
    document.body,
  );
}

function ToastCard({
  t,
  dismiss,
}: {
  t: ToastItem;
  dismiss: (id: string) => void;
}) {
  const Icon = alertIcon[t.tone];
  const timer = useRef<number | undefined>(undefined);
  const left = useRef(t.duration);
  const startedAt = useRef(0);
  const run = useCallback(() => {
    if (t.persistent) return;
    window.clearTimeout(timer.current);
    startedAt.current = Date.now();
    timer.current = window.setTimeout(() => dismiss(t.id), left.current);
  }, [t.persistent, t.id, dismiss]);
  const pause = useCallback(() => {
    if (t.persistent) return;
    window.clearTimeout(timer.current);
    left.current = Math.max(
      1500,
      left.current - (Date.now() - startedAt.current),
    );
  }, [t.persistent]);
  // (Re)start whenever the toast is re-issued (same id, new stamp) or its dismissal rule changes.
  useEffect(() => {
    left.current = t.duration;
    run();
    return () => window.clearTimeout(timer.current);
  }, [t.stamp, t.duration, run]);

  return (
    <div
      role={t.tone === "error" || t.tone === "warning" ? "alert" : "status"}
      onMouseEnter={pause}
      onMouseLeave={run}
      onFocus={pause}
      onBlur={run}
      className={`flex w-max items-start gap-3 rounded-xl border bg-bg px-4 py-3 text-sm text-text shadow-popover ${BORDER}`}
    >
      <Icon
        className={`mt-px size-4 shrink-0 ${ICON_COLOR}`}
        aria-hidden
      />
      <div className="flex-1 whitespace-nowrap">
        {t.title && <div className="font-semibold">{t.title}</div>}
        <div className={t.title ? "text-text-secondary" : undefined}>
          {t.message}
        </div>
        {t.action && (
          <button
            type="button"
            className={`${btn("outline", "xs")} mt-2`}
            onClick={() => {
              t.action!.onClick();
              if (!t.action!.keepOpen) dismiss(t.id);
            }}
          >
            {t.action.label}
          </button>
        )}
      </div>
      <button
        type="button"
        aria-label="Dismiss notification"
        onClick={() => dismiss(t.id)}
        className={`${btn("ghost", "xs", true)} -my-1 -mr-2 shrink-0`}
      >
        <AnimatedIcon icon={XIcon} />
      </button>
    </div>
  );
}
