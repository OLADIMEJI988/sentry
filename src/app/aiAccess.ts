import { useCallback, useEffect, useState } from "react";
import { ApiError } from "../api/client";
import { aiApi, type AiAccess } from "../api/ai";
import { planHasAi } from "../data/plans";
import { useWorkspace } from "./workspace";

export type AiAccessState =
  | { status: "unavailable" } // demo, local mode or no organization: there is no server-side AI to ask
  | { status: "loading"; guessEntitled: boolean }
  | { status: "ready"; access: AiAccess }
  | { status: "error"; guessEntitled: boolean };

/**
 * Whether the signed-in person may use Sentry AI in the active organization.
 *
 * The answer comes from the API (which reads the organization owner's plan and the person's membership), so it cannot
 * be wrong in a way that matters: even if this hook said "yes", every AI endpoint re-checks on the server.
 * While the answer loads, the plan the app already knows is used only to avoid a flash of the wrong banner.
 */
// Last answer per organization, plan and role, so the header and the chat page share one request and neither flashes a wrong state on mount.
const cache = new Map<string, AiAccess>();
const keyOf = (orgId: string, plan: string, role: string) => `${orgId}|${plan}|${role}`;
/** Test hook: forgets cached answers (a new sign-in must never see the previous person's). */
export const clearAiAccessCache = () => cache.clear();

export function useAiAccess(): AiAccessState & { recheck: () => void } {
  const ws = useWorkspace(),
    orgId = ws.user && ws.org ? ws.org.id : null,
    plan = ws.usage.memberPlan.id,
    guessEntitled = planHasAi(ws.usage.memberPlan),
    expected = ws.mode !== "demo" && orgId !== null,
    cached = orgId ? cache.get(keyOf(orgId, plan, ws.role)) : undefined,
    [state, setState] = useState<AiAccessState>(() =>
      cached ? { status: "ready", access: cached } : expected ? { status: "loading", guessEntitled } : { status: "unavailable" },
    ),
    [tick, setTick] = useState(0),
    recheck = useCallback(() => setTick((n) => n + 1), []);
  useEffect(() => {
    if (ws.mode === "demo" || !orgId) return void setState({ status: "unavailable" });
    let live = true;
    const hit = cache.get(keyOf(orgId, plan, ws.role));
    setState((s) => (hit ? { status: "ready", access: hit } : s.status === "ready" ? s : { status: "loading", guessEntitled }));
    aiApi
      .access(orgId)
      .then((access) => {
        cache.set(keyOf(orgId, plan, ws.role), access);
        if (live) setState({ status: "ready", access });
      })
      .catch((e) => live && setState(e instanceof ApiError && e.status === 404 ? { status: "unavailable" } : { status: "error", guessEntitled }));
    return () => {
      live = false;
    };
    // Re-asked when the organization, the plan that governs it, or the person's role changes.
  }, [orgId, plan, ws.role, ws.mode, tick]); // eslint-disable-line react-hooks/exhaustive-deps
  return { ...state, recheck };
}

/** True once the server has confirmed the chat is usable here. */
export const aiEnabled = (s: AiAccessState) => s.status === "ready" && s.access.enabled;
/** True only when the server says the plan lacks the AI (so the upgrade prompt is correct), or, while loading, the known plan lacks it. */
export const aiNeedsUpgrade = (s: AiAccessState) =>
  s.status === "ready" ? !s.access.entitled : s.status === "unavailable" ? false : !s.guessEntitled;
