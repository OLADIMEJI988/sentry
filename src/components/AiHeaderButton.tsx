import { useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import AnimatedIcon from "./AnimatedIcon";
import { SparklesIcon, XIcon } from "./animatedIcons";
import { btn } from "./ui";
import { useToast } from "./Toast";
import { aiEnabled, aiNeedsUpgrade, type AiAccessState } from "../app/aiAccess";
import { useWorkspace } from "../app/workspace";

const key = (userId: string) => `sentry.ai.intro.v1:${userId}`;
let memory: Record<string, boolean> = {}; // used only when localStorage is unavailable
const seen = (userId: string) => {
  try {
    return localStorage.getItem(key(userId)) === "1";
  } catch {
    return Boolean(memory[userId]);
  }
};
const markSeen = (userId: string) => {
  memory[userId] = true;
  try {
    localStorage.setItem(key(userId), "1");
  } catch {
    /* kept in memory for this visit */
  }
};

/**
 * The Sentry AI star in the header, last in the action row after search and notifications.
 * - Plan includes the AI: opens the chat workspace, and the first time shows a one-time, dismissible callout pointing at the star.
 * - Plan does not: the star leads to Billing (the sidebar banner carries the pitch). The chat itself is also refused by the API.
 */
export default function AiHeaderButton({ access }: { access: AiAccessState }) {
  const nav = useNavigate(),
    loc = useLocation(),
    toast = useToast(),
    { user } = useWorkspace(),
    enabled = aiEnabled(access),
    upgrade = aiNeedsUpgrade(access),
    onChat = loc.pathname === "/ai" || loc.pathname.startsWith("/ai/"),
    [dismissed, setDismissed] = useState(() => (user ? seen(user.id) : true));
  useEffect(() => setDismissed(user ? seen(user.id) : true), [user?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const showIntro = enabled && !dismissed && !onChat && Boolean(user);
  const dismiss = () => {
    if (user) markSeen(user.id);
    setDismissed(true);
  };
  useEffect(() => {
    if (!showIntro) return;
    const k = (e: KeyboardEvent) => e.key === "Escape" && dismiss();
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }); // eslint-disable-line react-hooks/exhaustive-deps
  // Hidden only when there is no AI to ask about (demo, local mode, or a server without the AI routes). Otherwise the star stays,
  // and the chat page itself explains a missing provider key or a failed check, so the problem is never silent.
  if (access.status === "unavailable") return null;
  const open = () => {
    dismiss();
    if (enabled) nav("/ai");
    else if (!upgrade) nav("/ai"); // entitled, but not set up or not reachable: the page says why
    else if (upgrade) {
      toast.show({ id: "ai-upgrade", tone: "info", message: "Sentry AI is included with paid plans. Pick a plan to unlock it." });
      nav("/billing");
    }
  };
  return (
    <span className="relative -ml-1.5">
      <button
        aria-label={enabled ? "Open Sentry AI" : upgrade ? "Sentry AI (available on paid plans)" : "Sentry AI"}
        title={enabled || !upgrade ? "Sentry AI" : "Sentry AI · paid plans"}
        aria-current={onChat ? "page" : undefined}
        disabled={access.status === "loading"}
        onClick={open}
        className={`${btn("ghost", "md", true)} min-h-0 min-w-0 ${onChat ? "bg-fill text-text" : ""}`}
      >
        <AnimatedIcon icon={SparklesIcon} />
      </button>
      {showIntro && (
        <div
          role="status"
          aria-label="Meet Sentry AI"
          className="absolute right-0 top-full z-30 mt-3 w-72 rounded-xl border border-accent-step-4 bg-info-surface p-3.5 pr-9 shadow-popover"
        >
          <span aria-hidden className="absolute -top-1.5 right-[13px] size-3 rotate-45 border-l border-t border-accent-step-4 bg-info-surface" />
          <p className="text-sm text-text">
            <span className="font-medium">Meet Sentry AI.</span> Click here to start exploring your intelligent maintenance assistant.
          </p>
          <button aria-label="Dismiss" onClick={dismiss} className={`${btn("ghost", "xs", true)} absolute right-1.5 top-1.5`}>
            <AnimatedIcon icon={XIcon} />
          </button>
        </div>
      )}
    </span>
  );
}
