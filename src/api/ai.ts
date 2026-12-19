import { api, apiUrl, getToken } from "./client";
import type { UIMessage } from "ai";

/** What the server says about Sentry AI for one organization. The server decides; the interface only reflects it. */
export interface AiAccess {
  enabled: boolean;
  /** The organization's plan includes the AI chat. */
  entitled: boolean;
  /** The server has its AI provider configured. */
  configured: boolean;
  plan: { id: string; name: string };
  role: string;
  reason?: "plan" | "not_configured";
  canPropose: { engineer_note: boolean; work_order: boolean; open_investigation: boolean };
}
export interface AiThread { id: string; title: string; updatedAt: string }
export interface AiProposalCard {
  id: string;
  kind: "engineer_note" | "work_order" | "open_investigation";
  title: string;
  details: { label: string; value: string }[];
  expiresAt: string;
}
export interface AiProposalState { id: string; status: "pending" | "executed" | "dismissed" | "failed" | "expired"; result?: string; error?: string }

const o = (orgId: string) => `/orgs/${orgId}/ai`;

export const aiApi = {
  access: (orgId: string) => api<AiAccess>("GET", `${o(orgId)}/access`),
  threads: (orgId: string) => api<{ threads: AiThread[] }>("GET", `${o(orgId)}/threads`).then((r) => r.threads),
  messages: (orgId: string, threadId: string) =>
    api<{ messages: UIMessage[]; proposals: AiProposalState[] }>("GET", `${o(orgId)}/threads/${threadId}/messages`),
  rename: (orgId: string, threadId: string, title: string) => api<{ ok: true }>("PATCH", `${o(orgId)}/threads/${threadId}`, { title }),
  remove: (orgId: string, threadId: string) => api<{ ok: true }>("DELETE", `${o(orgId)}/threads/${threadId}`),
  proposals: (orgId: string) =>
    api<{ proposals: (AiProposalState & { title: string })[] }>("GET", `${o(orgId)}/proposals`).then((r) => r.proposals),
  dismiss: (orgId: string, id: string) => api<{ proposal: AiProposalState }>("POST", `${o(orgId)}/proposals/${id}/dismiss`),
};

/** Streaming chat endpoint and the signed-in header. The token never leaves the browser's own storage and is only sent to the Sentry API. */
export const chatEndpoint = (orgId: string) => apiUrl(`${o(orgId)}/chat`);
export const authHeaders = (): Record<string, string> => {
  const t = getToken();
  return t ? { authorization: `Bearer ${t}` } : {};
};
export const confirmPath = (id: string) => `/ai/proposals/${id}/confirm`;
