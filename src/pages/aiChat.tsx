import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Ellipsis } from "lucide-react";
import { Link, Navigate, useNavigate, useSearchParams } from "react-router-dom";
import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport, getToolName, isToolUIPart, type UIMessage } from "ai";
import AnimatedIcon from "../components/AnimatedIcon";
import { ArrowUpIcon, CheckIcon, CopyIcon, PencilIcon, RefreshCwIcon, SearchIcon, SparklesIcon, SquarePenIcon, Trash2Icon } from "../components/animatedIcons";
import AiMarkdown from "../components/AiMarkdown";
import { tidyAiText } from "../analysis/aiText";
import { btn, compactCls } from "../components/ui";
import Modal, { ModalFooter } from "../components/Modal";
import { AiChatSkeleton, AiConversationSkeleton, AiThreadListSkeleton } from "../components/PageSkeletons";
import { useToast } from "../components/Toast";
import { aiApi, authHeaders, chatEndpoint, confirmPath, type AiProposalCard, type AiProposalState, type AiThread } from "../api/ai";
import { aiEnabled, useAiAccess } from "../app/aiAccess";
import { useWorkspace } from "../app/workspace";

const MAX_CHARS = 8000;
const SUGGESTIONS = [
  { title: "Which assets need attention first?", body: "Rank the assets that are showing unusual changes in their readings." },
  { title: "Analyse an asset", body: "Analyse the current condition of my most critical asset and compare it with its history." },
  { title: "Troubleshoot a symptom", body: "What could be causing rising vibration on a pump, and how would I narrow it down?" },
  { title: "Summarise maintenance", body: "Summarise our open work orders and the investigations that are still unresolved." },
];
const newId = () => crypto.randomUUID();

/** Friendly names for what the assistant looked at: the evidence trail shown under an answer. */
const LOOKUPS: Record<string, string> = {
  get_workspace_overview: "Workspace overview",
  list_assets: "Assets",
  get_asset: "Asset details",
  get_readings: "Readings",
  rank_assets_by_attention: "Attention ranking",
  get_recent_changes: "Recent changes",
  list_investigations: "Investigations",
  get_investigation: "Investigation notes",
  list_work_orders: "Work orders",
  search_notes: "Notes search",
  list_team: "Team",
};

interface Hit { id: string; title: string; sources: { name: string; publisher: string; url?: string; documentRef?: string; retrievedAt: string; section?: string }[] }

/** Turns a failed request into words. The API answers with JSON { error, code }; the stream transport hands us that text. */
function describeError(e: Error | undefined): { text: string; upgrade?: boolean } {
  if (!e) return { text: "" };
  try {
    const j = JSON.parse(e.message) as { error?: string; code?: string };
    return { text: j.error ?? e.message, upgrade: j.code === "ai_plan_required" };
  } catch {
    return { text: /fetch|network/i.test(e.message) ? "Could not reach Sentry. Check your connection and try again." : e.message || "Something went wrong. Please try again." };
  }
}

export function AiChat() {
  const ws = useWorkspace(),
    access = useAiAccess(),
    nav = useNavigate(),
    [search] = useSearchParams(),
    cParam = search.get("c") ?? "",
    threadId = /^[0-9a-f-]{36}$/i.test(cParam) ? cParam : undefined,
    orgId = ws.org?.id ?? "",
    [threads, setThreads] = useState<AiThread[] | null>(null),
    [draft, setDraft] = useState(newId),
    [filter, setFilter] = useState(""),
    [listOpen, setListOpen] = useState(false),
    activeId = threadId ?? draft;

  const reload = useCallback(() => {
    if (orgId) aiApi.threads(orgId).then(setThreads, () => setThreads((t) => t ?? []));
  }, [orgId]);
  useEffect(reload, [reload]);
  useEffect(() => setListOpen(false), [threadId]);

  if (!ws.user || ws.mode === "demo") return <Navigate to="/" replace />;
  if (access.status === "loading" || (access.status === "unavailable" && ws.loading)) return <AiChatSkeleton />;
  if (access.status === "ready" && !access.access.entitled) return <Navigate to="/billing" replace />;
  if (access.status === "ready" && !access.access.configured)
    return (
      <div className="mx-auto max-w-md rounded-2xl border border-border bg-bg p-6 text-center">
        <h1 className="text-md font-medium text-text">Sentry AI isn't set up yet</h1>
        <p className="mt-1 text-sm text-text-secondary">The server doesn't have its AI provider key. Ask the person who runs this Sentry server to add it, then reload.</p>
      </div>
    );
  if (!aiEnabled(access)) return access.status === "error" ? (
    <div className="mx-auto max-w-md rounded-2xl border border-border bg-bg p-6 text-center">
      <h1 className="text-md font-medium text-text">Couldn't open Sentry AI</h1>
      <p className="mt-1 text-sm text-text-secondary">Sentry couldn't be reached.</p>
      <button className={`${btn("outline", "sm")} mt-3`} onClick={access.recheck}>Try again</button>
    </div>
  ) : <Navigate to="/" replace />;

  const shown = (threads ?? []).filter((t) => t.title.toLowerCase().includes(filter.trim().toLowerCase()));
  const startNew = () => { setDraft(newId()); nav("/ai"); setListOpen(false); };

  return (
    <div className="flex h-[calc(100dvh-8rem)] min-h-[520px] overflow-hidden rounded-2xl border border-border bg-bg">
      <aside className={`${listOpen ? "flex" : "hidden"} absolute inset-y-0 left-0 z-20 w-72 shrink-0 flex-col border-r border-border bg-bg-subtle lg:static lg:flex lg:w-64`} aria-label="Conversations">
        <div className="space-y-3 px-3 pb-5 pt-3">
          <button onClick={startNew} className={`${btn("outline", "md")} min-h-0 w-full justify-start gap-2`}>
            <AnimatedIcon icon={SquarePenIcon} className="size-icon-sm" /> New chat
          </button>
          <label className="relative block">
            <span className="sr-only">Search conversations</span>
            <AnimatedIcon icon={SearchIcon} className="pointer-events-none absolute left-2.5 top-1/2 size-icon-sm -translate-y-1/2 text-icon" />
            <input value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Search" className={`${compactCls} min-h-0 w-full pl-8`} />
          </label>
        </div>
        <div className="px-4 pb-1 text-xs font-semibold uppercase text-text-secondary">Recent Chats</div>
        <nav className="flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto px-2 pb-3" aria-label="Recent chats">
          {threads === null ? <AiThreadListSkeleton /> : shown.length === 0 ? (
            <p className="px-2 py-3 text-sm text-text-muted">{filter ? "No conversations match." : "No conversations yet. Ask your first question."}</p>
          ) : shown.map((t) => (
            <ThreadRow key={t.id} t={t} active={t.id === activeId} orgId={orgId} onOpen={() => nav(`/ai?c=${t.id}`)} onChanged={reload} onDeleted={() => { reload(); if (t.id === activeId) startNew(); }} />
          ))}
        </nav>
      </aside>
      {listOpen && <button aria-label="Close conversations" className="absolute inset-0 z-10 bg-scrim lg:hidden" onClick={() => setListOpen(false)} />}
      <section className="flex min-w-0 flex-1 flex-col" aria-label="Sentry AI chat">
        <div className="flex h-12 shrink-0 items-center gap-2 border-b border-border px-4">
          <button className={`${btn("ghost", "sm")} lg:hidden`} onClick={() => setListOpen(true)}>Chats</button>
          <AnimatedIcon icon={SparklesIcon} className="size-4 text-icon" />
          <h1 className="truncate text-sm font-medium text-text">{threads?.find((t) => t.id === activeId)?.title ?? "New conversation"}</h1>
        </div>
        <Thread key={`${orgId}:${activeId}`} orgId={orgId} threadId={activeId} existing={Boolean(threadId)} onTurn={(id) => { reload(); if (!threadId) nav(`/ai?c=${id}`, { replace: true }); }} canUpgrade={() => nav("/billing")} />
      </section>
    </div>
  );
}

/**
 * Per-conversation actions. The trigger is always visible; the menu is portaled to <body> and positioned with fixed
 * coordinates (same approach as Select), so the scrolling list can't clip it. Closes on outside press, scroll, resize,
 * Escape and Tab. Each row owns its own menu, and an outside press closes whichever other one is open.
 */
function ThreadMenu({ title, open, setOpen, onEdit, onDelete }: { title: string; open: boolean; setOpen: (v: boolean) => void; onEdit: () => void; onDelete: () => void }) {
  const trigger = useRef<HTMLButtonElement>(null),
    list = useRef<HTMLDivElement>(null),
    id = useId(),
    [pos, setPos] = useState<{ top?: number; bottom?: number; left: number } | null>(null);
  const place = () => {
    const r = trigger.current!.getBoundingClientRect(), W = 144, flip = window.innerHeight - r.bottom < 100;
    setPos({ left: Math.max(8, Math.min(r.right - W, window.innerWidth - W - 8)), ...(flip ? { bottom: window.innerHeight - r.top + 4 } : { top: r.bottom + 4 }) });
  };
  const close = (refocus = false) => { setOpen(false); if (refocus) trigger.current?.focus(); };
  useEffect(() => {
    if (!open) return;
    const down = (e: MouseEvent) => { const t = e.target as Node; if (!trigger.current?.contains(t) && !list.current?.contains(t)) setOpen(false); };
    const away = () => setOpen(false);
    document.addEventListener("mousedown", down); window.addEventListener("scroll", away, true); window.addEventListener("resize", away);
    list.current?.querySelector<HTMLElement>("button")?.focus();
    return () => { document.removeEventListener("mousedown", down); window.removeEventListener("scroll", away, true); window.removeEventListener("resize", away); };
  }, [open, pos]); // eslint-disable-line react-hooks/exhaustive-deps
  const key = (e: React.KeyboardEvent) => {
    const items = [...(list.current?.querySelectorAll<HTMLElement>("button") ?? [])], i = items.indexOf(document.activeElement as HTMLElement);
    if (e.key === "Escape") { e.preventDefault(); close(true); }
    else if (e.key === "Tab") close();
    else if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); items[(i + (e.key === "ArrowDown" ? 1 : -1) + items.length) % items.length]?.focus(); }
  };
  const item = "flex h-control-md w-full cursor-pointer items-center gap-2 rounded-sm px-2 text-left text-sm hover:bg-fill focus-visible:bg-fill focus-visible:outline-none";
  return (
    <>
      <button ref={trigger} type="button" aria-label={`More actions for ${title}`} aria-haspopup="menu" aria-expanded={open} aria-controls={open ? id : undefined}
        className={`${btn("ghost", "xs", true)} mr-1 shrink-0 cursor-pointer [&_svg]:text-icon`}
        onClick={() => { if (open) close(); else { place(); setOpen(true); } }}>
        <Ellipsis aria-hidden className="size-icon-lg" />
      </button>
      {open && pos && createPortal(
        <div ref={list} id={id} role="menu" aria-label={`Actions for ${title}`} onKeyDown={key} style={{ position: "fixed", width: 144, ...pos }}
          className="z-[60] rounded-xl border border-border bg-bg p-1 shadow-popover">
          <button role="menuitem" type="button" className={`${item} text-text`} onClick={() => { close(); onEdit(); }}><AnimatedIcon icon={PencilIcon} className="size-icon text-icon" />Edit</button>
          <button role="menuitem" type="button" className={`${item} text-error`} onClick={() => { close(); onDelete(); }}><AnimatedIcon icon={Trash2Icon} className="size-icon" />Delete</button>
        </div>, document.body)}
    </>
  );
}

/**
 * One conversation in the list. Every state (idle, hover, active, menu open, renaming) is the same 28px box, so
 * nothing around it moves: renaming only draws a border (an inset ring, which takes no space) around that box.
 * The gap between rows belongs to the list (`gap-1` on the <nav>), not to the rows.
 */
function ThreadRow({ t, active, orgId, onOpen, onChanged, onDeleted }: { t: AiThread; active: boolean; orgId: string; onOpen: () => void; onChanged: () => void; onDeleted: () => void }) {
  const toast = useToast(),
    [renaming, setRenaming] = useState(false),
    [menu, setMenu] = useState(false),
    [confirming, setConfirming] = useState(false),
    [deleting, setDeleting] = useState(false),
    [title, setTitle] = useState(t.title);
  const save = async () => {
    const v = title.trim();
    setRenaming(false);
    if (!v || v === t.title) return setTitle(t.title);
    try { await aiApi.rename(orgId, t.id, v); onChanged(); } catch { toast.error("Couldn't rename the conversation."); setTitle(t.title); }
  };
  const remove = async () => {
    setDeleting(true);
    try { await aiApi.remove(orgId, t.id); onDeleted(); } catch { toast.error("Couldn't delete the conversation."); setDeleting(false); setConfirming(false); }
  };
  return (
    <>
      {renaming ? (
        <div className="flex h-8 items-center rounded-md bg-bg ring-1 ring-inset ring-[#735ee9]/50 shadow-[0_0_0_2px_rgb(115_94_233/0.2)]">
          <input autoFocus value={title} maxLength={80} aria-label="Conversation title" onChange={(e) => setTitle(e.target.value)} onBlur={save}
            onKeyDown={(e) => { if (e.key === "Enter") void save(); if (e.key === "Escape") { setTitle(t.title); setRenaming(false); } }}
            className="h-full min-w-0 flex-1 bg-transparent px-2.5 text-sm text-text outline-none" />
        </div>
      ) : (
        <div className={`group relative flex h-8 items-center rounded-md ${active || menu ? "bg-fill" : "hover:bg-fill-hover"}`}>
          <button onClick={onOpen} aria-current={active ? "page" : undefined} className="h-full min-w-0 flex-1 truncate px-2.5 text-left text-sm text-text">{t.title}</button>
          <ThreadMenu title={t.title} open={menu} setOpen={setMenu} onEdit={() => setRenaming(true)} onDelete={() => setConfirming(true)} />
        </div>
      )}
      {createPortal(
        <Modal open={confirming} title="Delete conversation" onClose={() => setConfirming(false)} dismissible={!deleting}>
          <p className="text-sm text-text-secondary">Are you sure you want to delete <span className="font-medium text-text">{t.title}</span>? The conversation and its messages will be removed.</p>
          <ModalFooter>
            <button type="button" disabled={deleting} onClick={() => setConfirming(false)} className={btn("outline")}>Cancel</button>
            <button type="button" disabled={deleting} onClick={() => void remove()} className={btn("danger")}>Delete</button>
          </ModalFooter>
        </Modal>, document.body)}
    </>
  );
}

/** One conversation. Mounted per thread (keyed), so switching conversations never mixes their messages. */
function Thread({ orgId, threadId, existing, onTurn, canUpgrade }: { orgId: string; threadId: string; existing: boolean; onTurn: (id: string) => void; canUpgrade: () => void }) {
  // Whether to load history is decided once, when this conversation is opened. A brand-new conversation moves to its own
  // address after the first message is sent; that must not trigger a fetch (the server is only just creating it).
  const [openedExisting] = useState(existing),
    [loaded, setLoaded] = useState<{ messages: UIMessage[]; proposals: AiProposalState[] } | null>(openedExisting ? null : { messages: [], proposals: [] }),
    [loadError, setLoadError] = useState(false);
  useEffect(() => {
    if (!openedExisting) return;
    let live = true;
    aiApi.messages(orgId, threadId).then((r) => live && setLoaded(r), () => live && setLoadError(true));
    return () => { live = false; };
  }, [orgId, threadId, openedExisting]);
  if (loadError) return <div className="grid flex-1 place-items-center p-6 text-sm text-text-secondary">This conversation couldn't be opened. It may have been deleted.</div>;
  if (!loaded) return <AiConversationSkeleton />;
  return <Conversation orgId={orgId} threadId={threadId} initial={loaded.messages} proposalStates={loaded.proposals} onTurn={onTurn} canUpgrade={canUpgrade} />;
}

function Conversation({ orgId, threadId, initial, proposalStates, onTurn, canUpgrade }: { orgId: string; threadId: string; initial: UIMessage[]; proposalStates: AiProposalState[]; onTurn: (id: string) => void; canUpgrade: () => void }) {
  const transport = useMemo(() => new DefaultChatTransport({
    api: chatEndpoint(orgId),
    headers: authHeaders,
    // The server owns the history. Only the newest message goes up, tagged with this conversation's id.
    prepareSendMessagesRequest: ({ id, messages }) => ({ body: { id, messages: messages.slice(-1) } }),
  }), [orgId]);
  const chat = useChat({ id: threadId, messages: initial, transport, onFinish: () => onTurn(threadId) }),
    { messages, status, error, stop, regenerate, sendMessage } = chat,
    busy = status === "submitted" || status === "streaming",
    [text, setText] = useState(""),
    scroller = useRef<HTMLDivElement>(null),
    area = useRef<HTMLTextAreaElement>(null),
    err = describeError(error);

  // Scroll-follow. `follow` is true from the moment a message is sent (wherever the reader was) until they deliberately
  // scroll away from the bottom; it comes back on when they return to the bottom. Growth of the content never lowers
  // scrollTop, so a drop in scrollTop can only be the reader (wheel, touch, keys or dragging the scrollbar).
  const follow = useRef(true),
    lastTop = useRef(0),
    content = useRef<HTMLDivElement>(null);
  const toBottom = useCallback(() => {
    const el = scroller.current;
    if (!el) return;
    el.scrollTop = el.scrollHeight; // instant: smooth animation would lag behind a streaming answer and cause repeated jumps
    lastTop.current = el.scrollTop;
  }, []);
  const onScroll = () => {
    const el = scroller.current;
    if (!el) return;
    if (el.scrollHeight - el.scrollTop - el.clientHeight < 48) follow.current = true;
    else if (el.scrollTop < lastTop.current - 1) follow.current = false;
    lastTop.current = el.scrollTop;
  };
  useEffect(() => { if (follow.current) toBottom(); }, [messages, status, toBottom]);
  useEffect(() => {
    // Late layout changes (markdown, tool chips, images, the error card) resize the content without a state change.
    const box = content.current;
    if (!box || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => { if (follow.current) toBottom(); });
    ro.observe(box);
    return () => ro.disconnect();
  }, [toBottom]);
  useEffect(() => { const a = area.current; if (a) { a.style.height = "auto"; a.style.height = `${Math.min(a.scrollHeight, 200)}px`; } }, [text]);

  const send = (t: string) => {
    const v = t.trim();
    if (!v || busy) return;
    setText("");
    follow.current = true; // sending always returns the reader to the latest part of the conversation
    void sendMessage({ text: v });
    toBottom();
    onTurn(threadId); // moves a brand-new conversation onto its own address as soon as it starts
  };
  const empty = messages.length === 0;

  return (
    <>
      <div ref={scroller} onScroll={onScroll} onWheel={(e) => { if (e.deltaY < 0) follow.current = false; }} className="chat-scroll min-h-0 flex-1 overflow-y-auto" role="log" aria-live="polite" aria-label="Conversation">
        <div ref={content} className="mx-auto w-full max-w-3xl px-5 py-6">
          {empty ? (
            <div className="pt-[8vh] text-center">
              <span className="mx-auto grid size-10 place-items-center rounded-xl bg-fill text-accent"><AnimatedIcon icon={SparklesIcon} className="size-6 text-icon" /></span>
              <h2 className="mt-4 text-lg font-medium text-text">How can Sentry AI help?</h2>
              <p className="mx-auto mt-1 max-w-md text-sm text-text-secondary">Ask about your assets, readings, trends, investigations and work orders, or how to troubleshoot equipment. Answers use your workspace's live data.</p>
              <div className="mx-auto mt-6 grid max-w-2xl gap-2 text-left sm:grid-cols-2">
                {SUGGESTIONS.map((s) => (
                  <button key={s.title} onClick={() => send(s.body)} className="cursor-pointer rounded-xl border border-border bg-bg p-3 text-left transition-colors hover:bg-bg-subtle focus-visible:outline-offset-[-2px]">
                    <div className="text-sm font-medium text-text">{s.title}</div>
                    <div className="mt-0.5 text-xs text-text-muted">{s.body}</div>
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <ul className="space-y-6">
              {messages.map((m, i) => (
                <li key={m.id}>
                  {m.role === "user" ? <UserMessage m={m} /> : <AssistantMessage m={m} proposalStates={proposalStates} streaming={busy && i === messages.length - 1} />}
                </li>
              ))}
              {status === "submitted" && <li className="text-sm text-text-muted" aria-label="Sentry AI is thinking"><Dots /> Thinking…</li>}
            </ul>
          )}
          {error && (
            <div role="alert" className="mt-5 rounded-xl border border-border bg-error-surface p-3 text-sm text-error">
              <div>{err.text}</div>
              <div className="mt-2 flex gap-2">
                {err.upgrade ? <button className={btn("outline", "xs")} onClick={canUpgrade}>See plans</button> : <button className={btn("outline", "xs")} onClick={() => void regenerate()}><AnimatedIcon icon={RefreshCwIcon} className="size-icon-sm" /> Try again</button>}
              </div>
            </div>
          )}
        </div>
      </div>
      <div className="shrink-0 border-t border-border p-3">
        <div className="mx-auto w-full max-w-3xl">
          <div className="flex items-end gap-2 rounded-2xl border border-border-strong bg-bg p-2 transition-[border-color,box-shadow] focus-within:border-accent focus-within:ring-2 focus-within:ring-accent/25">
            <textarea
              ref={area} rows={1} value={text} maxLength={MAX_CHARS} disabled={false}
              aria-label="Message Sentry AI" placeholder={empty ? "Ask about your equipment or workspace…" : "Ask a follow-up…"}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send(text); } }}
              className="field chat-input max-h-[200px] flex-1 resize-none px-2 py-2"
              data-gramm="false" data-gramm_editor="false" data-enable-grammarly="false" data-lpignore="true" data-1p-ignore
            />
            {busy ? (
              <button aria-label="Stop" onClick={() => void stop()} className={`${btn("outline", "md", true)} min-h-0 min-w-0`}><span aria-hidden className="size-2.5 rounded-[2px] bg-text" /></button>
            ) : (
              <button aria-label="Send message" disabled={!text.trim()} onClick={() => send(text)} className={`${btn("primary", "md", true)} min-h-0 min-w-0`}><AnimatedIcon icon={ArrowUpIcon} /></button>
            )}
          </div>
          <p className="mt-2 text-center text-xs text-text-muted">Sentry AI can make mistakes. Check important readings and follow the manufacturer's guidance and your site's safety procedures.</p>
        </div>
      </div>
    </>
  );
}

const Dots = () => <span aria-hidden className="mr-1 inline-flex gap-0.5 align-middle">{[0, 1, 2].map((i) => <span key={i} className="size-1 animate-pulse rounded-full bg-text-muted" style={{ animationDelay: `${i * 150}ms` }} />)}</span>;

const textOf = (m: UIMessage) => m.parts.filter((p) => p.type === "text").map((p) => (p as { text: string }).text).join("");

function UserMessage({ m }: { m: UIMessage }) {
  return <div className="flex justify-end"><div className="max-w-[85%] whitespace-pre-wrap break-words rounded-2xl bg-fill px-4 py-2 text-sm text-text">{textOf(m)}</div></div>;
}

function AssistantMessage({ m, proposalStates, streaming }: { m: UIMessage; proposalStates: AiProposalState[]; streaming: boolean }) {
  const toast = useToast(),
    [copied, setCopied] = useState(false),
    toolParts = m.parts.filter(isToolUIPart) as unknown as { type: string; state: string; output?: any; toolCallId: string }[],
    looked = toolParts.filter((p) => LOOKUPS[getToolName(p as never)]),
    running = looked.some((p) => p.state !== "output-available" && p.state !== "output-error"),
    refs = toolParts.flatMap((p) => (getToolName(p as never) === "search_equipment_knowledge" && p.state === "output-available" ? ((p.output?.hits ?? []) as Hit[]) : [])),
    proposals = toolParts.flatMap((p) => (getToolName(p as never).startsWith("propose_") && p.state === "output-available" && p.output?.proposal ? [p.output.proposal as AiProposalCard] : [])),
    rejected = toolParts.filter((p) => getToolName(p as never).startsWith("propose_") && p.output?.status === "rejected"),
    labels = [...new Set(looked.map((p) => LOOKUPS[getToolName(p as never)]))],
    body = textOf(m);
  // De-duplicate references by source, keeping the order they were found.
  const seen = new Set<string>(), uniqueRefs = refs.filter((h) => { const s = h.sources[0], k = `${s.name}|${s.publisher}`; if (seen.has(k)) return false; seen.add(k); return true; });
  return (
    <div className="group/msg">
      {labels.length > 0 && (
        <div className="mb-2 flex flex-wrap items-center gap-1.5 text-xs text-text-muted">
          <span>{running ? "Looking at" : "Checked"}</span>
          {labels.map((l) => <span key={l} className="rounded-full border border-border bg-bg-subtle px-2 py-0.5">{l}</span>)}
          {running && <Dots />}
        </div>
      )}
      {body && <AiMarkdown text={body} />}
      {streaming && !body && labels.length === 0 && <span className="text-sm text-text-muted"><Dots /> Thinking…</span>}
      {proposals.map((p) => <ProposalCardView key={p.id} p={p} initial={proposalStates.find((s) => s.id === p.id)} />)}
      {rejected.length > 0 && <p className="mt-2 text-xs text-text-muted">That change couldn't be prepared: {String(rejected[0].output?.reason ?? "it isn't allowed for your role.")}</p>}
      {uniqueRefs.length > 0 && (
        <details className="mt-3 rounded-xl border border-border bg-bg-subtle px-3 py-2 text-xs text-text-secondary">
          <summary className="cursor-pointer select-none font-medium text-text-label">References ({uniqueRefs.length})</summary>
          <ul className="mt-2 space-y-1.5">
            {uniqueRefs.map((h) => { const s = h.sources[0]; return (
              <li key={h.id}>
                {s.url ? <a href={s.url} target="_blank" rel="noopener noreferrer" className="text-accent underline underline-offset-2">{s.name}</a> : <span className="text-text">{s.name}</span>}
                <span> · {s.publisher}{s.section ? ` · ${s.section}` : ""} · read {s.retrievedAt}</span>
              </li>
            ); })}
          </ul>
        </details>
      )}
      {body && !streaming && (
        <div className="mt-2 flex opacity-0 transition-opacity focus-within:opacity-100 group-hover/msg:opacity-100">
          <button aria-label="Copy answer" className={btn("ghost", "xs", true)} onClick={async () => { try { await navigator.clipboard.writeText(tidyAiText(body)); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch { toast.error("Couldn't copy to the clipboard."); } }}>
            <AnimatedIcon icon={copied ? CheckIcon : CopyIcon} />
          </button>
        </div>
      )}
    </div>
  );
}

/** A change the assistant has prepared. Nothing happens until the person presses Confirm, which runs the normal, permission-checked API call. */
function ProposalCardView({ p, initial }: { p: AiProposalCard; initial?: AiProposalState }) {
  const ws = useWorkspace(),
    toast = useToast(),
    [state, setState] = useState<AiProposalState["status"] | "working">(initial?.status ?? "pending"),
    [note, setNote] = useState<string | undefined>(initial?.result ?? initial?.error);
  const confirm = async () => {
    if (!ws.orgCall) return;
    setState("working");
    try {
      const out = await ws.orgCall<{ proposal: { status: AiProposalState["status"]; result?: string } }>("POST", confirmPath(p.id));
      setState(out.proposal.status); setNote(out.proposal.result);
      toast.success(out.proposal.result ?? "Done.");
    } catch (e) { setState("failed"); setNote(e instanceof Error ? e.message : "That change couldn't be made."); }
  };
  const dismiss = async () => {
    try { await aiApi.dismiss(ws.org!.id, p.id); setState("dismissed"); } catch { toast.error("Couldn't dismiss that."); }
  };
  const done = state === "executed";
  return (
    <div className="mt-3 rounded-xl border border-border bg-bg p-3.5" role="group" aria-label="Proposed change">
      <div className="text-xs font-semibold uppercase text-text-secondary">Proposed change · not applied yet</div>
      <div className="mt-1 text-sm font-medium text-text">{p.title}</div>
      <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
        {p.details.map((d) => <div key={d.label} className="contents"><dt className="text-text-muted">{d.label}</dt><dd className="whitespace-pre-wrap break-words text-text">{d.value}</dd></div>)}
      </dl>
      <div className="mt-3 flex items-center gap-2">
        {state === "pending" || state === "working" ? (
          <>
            <button className={btn("primary", "sm")} disabled={state === "working"} onClick={confirm}>{state === "working" ? "Applying…" : "Confirm"}</button>
            <button className={btn("ghost", "sm")} disabled={state === "working"} onClick={dismiss}>Dismiss</button>
          </>
        ) : (
          <span className={`text-sm ${done ? "text-success" : "text-text-muted"}`}>
            {done ? `✓ ${note ?? "Applied."}` : state === "dismissed" ? "Dismissed." : state === "expired" ? "Expired. Ask Sentry AI again." : note ?? "Couldn't be applied."}
          </span>
        )}
        {done && <Link to="/maintenance" className={`${btn("ghost", "sm")} ${p.kind === "work_order" ? "" : "hidden"}`}>View maintenance</Link>}
      </div>
    </div>
  );
}

export default AiChat;
