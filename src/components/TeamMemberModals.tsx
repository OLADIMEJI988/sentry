import { useRef, useState } from "react";
import { Check, X } from "lucide-react";
import Modal, { ModalFooter } from "./Modal";
import { ModalIllustration } from "./ModalIllustration";
import Select, { toOptions } from "./Select";
import { btn, Badge } from "./ui";
import {
  assignableRoles,
  memberManageProblem,
  roleChange,
  roleSummary,
} from "../data/permissions";
import type { OrgUser, Role } from "../types";

/** Keeps the last value while a dialog animates out, so its text does not blank during the exit. */
function useLast<T>(v: T | null) {
  const last = useRef(v);
  if (v) last.current = v;
  return v ?? last.current;
}

const CanList = ({ role }: { role: Role }) => {
  const s = roleSummary(role);
  return (
    <ul className="space-y-1.5 text-sm" aria-label={`What a ${role} can do`}>
      {s.can.map((t) => (
        <li key={t} className="flex gap-2">
          <Check className="mt-0.5 size-4 shrink-0 text-success" aria-hidden />
          <span>{t}</span>
        </li>
      ))}
    </ul>
  );
};

/**
 * Opens from a name in Settings > Team (Owner and Admin only). Three steps, each its own dialog:
 * details (who, role, what it allows) -> choose a new role -> confirm what changes. Remove member leads to RemoveMemberModal.
 * Actions are offered only where the shared hierarchy rules allow them (memberManageProblem) and the role list is what the
 * actor may assign (assignableRoles); the API applies the same rules, so this is guidance, not the security boundary.
 * Nothing is sent until "Confirm reassignment". Cancel on the confirmation returns to the chooser; closing a dialog never submits.
 */
export function TeamMemberModal({
  member,
  actor,
  onClose,
  onRemove,
  onReassign,
}: {
  member: OrgUser | null;
  actor: { id: string; role: string };
  onClose: () => void;
  onRemove: (m: OrgUser) => void;
  onReassign: (m: OrgUser, role: Role) => Promise<boolean>;
}) {
  const shown = useLast(member);
  const [step, setStep] = useState<"view" | "choose" | "confirm">("view");
  const [role, setRole] = useState<Role | null>(null);
  const [busy, setBusy] = useState(false);
  const problem = shown ? memberManageProblem(actor, shown) : null;
  const options = assignableRoles(actor.role).filter((r) => r !== shown?.role);
  const current = shown?.role as Role | undefined;
  const reset = () => {
    setStep("view");
    setRole(null);
  };
  const close = () => {
    if (busy) return;
    onClose();
    reset();
  };
  // A different person, or the same person whose role changed underneath us (someone else reassigned them): start over rather than act on stale information.
  const key = shown ? `${shown.id}:${shown.role}` : "";
  const seen = useRef(key);
  if (seen.current !== key) {
    seen.current = key;
    if (step !== "view" || role) reset();
  }
  const picked = role && options.includes(role) ? role : null;
  const diff = current && picked ? roleChange(current, picked) : null;

  return (
    <>
      <Modal
        open={!!member && step === "view"}
        title="Team member"
        onClose={close}
      >
        {shown && current && (
          <>
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="truncate text-sm font-medium text-text">
                  {shown.name}
                  {shown.id === actor.id && (
                    <span className="font-normal text-text-muted"> (you)</span>
                  )}
                </p>
                {shown.email && (
                  <p className="truncate text-xs text-text-muted">
                    {shown.email}
                  </p>
                )}
              </div>
              <Badge tone={current === "Owner" ? "success" : "neutral"}>
                {current}
              </Badge>
            </div>
            <p className="mt-4 text-sm text-text-secondary">
              {roleSummary(current).purpose}
            </p>
            <h3 className="mb-1.5 mt-4 text-xs font-medium uppercase tracking-wide text-text-muted">
              This role can
            </h3>
            <CanList role={current} />
            {problem && (
              <p role="note" className="mt-4 text-xs text-text-muted">
                {problem}.
              </p>
            )}
            <ModalFooter>
              <button
                type="button"
                disabled={!!problem}
                onClick={() => {
                  onClose();
                  onRemove(shown);
                }}
                className={`${btn("outline")} !text-error`}
              >
                Remove member
              </button>
              <button
                type="button"
                disabled={!!problem || !options.length}
                onClick={() => {
                  setRole(options[0] ?? null);
                  setStep("choose");
                }}
                className={btn("outline")}
              >
                Reassign role
              </button>
            </ModalFooter>
          </>
        )}
      </Modal>

      <Modal
        open={!!member && step === "choose"}
        title="Reassign role"
        onClose={close}
      >
        {shown && current && (
          <>
            <p className="text-sm text-text-secondary">
              <span className="font-medium text-text">{shown.name}</span> is
              currently <span className="font-medium text-text">{current}</span>
              . {roleSummary(current).purpose}
            </p>
            <h3 className="mb-1.5 mt-3 text-xs font-medium uppercase tracking-wide text-text-muted">
              Current role can
            </h3>
            <CanList role={current} />
            <label className="field-label mt-5 block">
              New role
              <Select
                value={picked ?? ""}
                onChange={(v) => setRole(v as Role)}
                options={toOptions(options)}
                className="mt-2 w-full"
              />
            </label>
            {picked && (
              <>
                <p className="mt-3 text-sm text-text-secondary">
                  {roleSummary(picked).purpose}
                </p>
                <h3 className="mb-1.5 mt-3 text-xs font-medium uppercase tracking-wide text-text-muted">
                  A {picked} can
                </h3>
                <CanList role={picked} />
              </>
            )}
            <ModalFooter>
              <button
                type="button"
                onClick={() => setStep("view")}
                className={btn("outline")}
              >
                Back
              </button>
              <button
                type="button"
                disabled={!picked}
                onClick={() => setStep("confirm")}
                className={btn("primary")}
              >
                Continue
              </button>
            </ModalFooter>
          </>
        )}
      </Modal>

      <Modal
        open={!!member && step === "confirm"}
        title="Confirm role change"
        onClose={close}
        dismissible={!busy}
      >
        {shown && current && picked && diff && (
          <>
            <p className="text-sm text-text-secondary">
              You're changing{" "}
              <span className="font-medium text-text">{shown.name}</span> from{" "}
              <span className="font-medium text-text">{current}</span> to{" "}
              <span className="font-medium text-text">{picked}</span>. This
              changes what they can do in this workspace, starting immediately.
              {diff.kind === "mixed" && " They gain some access and lose some."}
            </p>
            <div className="mt-4 grid gap-4 text-sm">
              {diff.gained.length > 0 && (
                <section aria-label="Access they will gain">
                  <h3 className="mb-1.5 text-xs font-medium uppercase tracking-wide text-text-muted">
                    They will gain
                  </h3>
                  <ul className="space-y-1.5">
                    {diff.gained.map((t) => (
                      <li key={t} className="flex gap-2">
                        <Check
                          className="mt-0.5 size-4 shrink-0 text-success"
                          aria-hidden
                        />
                        <span>{t}</span>
                      </li>
                    ))}
                  </ul>
                  <p className="mt-1.5 text-xs text-text-muted">
                    These restrictions are removed.
                  </p>
                </section>
              )}
              {diff.lost.length > 0 && (
                <section aria-label="Access they will lose">
                  <h3 className="mb-1.5 text-xs font-medium uppercase tracking-wide text-text-muted">
                    They will lose
                  </h3>
                  <ul className="space-y-1.5">
                    {diff.lost.map((t) => (
                      <li key={t} className="flex gap-2">
                        <X
                          className="mt-0.5 size-4 shrink-0 text-error"
                          aria-hidden
                        />
                        <span>
                          They will no longer be able to:{" "}
                          {t.charAt(0).toLowerCase() + t.slice(1)}
                        </span>
                      </li>
                    ))}
                  </ul>
                </section>
              )}
              {diff.kept.length > 0 && (
                <section aria-label="Access they keep">
                  <h3 className="mb-1.5 text-xs font-medium uppercase tracking-wide text-text-muted">
                    They keep
                  </h3>
                  <ul className="space-y-1 text-text-secondary">
                    {diff.kept.map((t) => (
                      <li key={t}>{t}</li>
                    ))}
                  </ul>
                </section>
              )}
            </div>
            <ModalFooter>
              <button
                type="button"
                disabled={busy}
                onClick={() => setStep("choose")}
                className={btn("outline")}
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={async () => {
                  if (busy) return;
                  setBusy(true);
                  const ok = await onReassign(shown, picked);
                  setBusy(false);
                  if (ok) {
                    onClose();
                    reset();
                  }
                }}
                className={btn(diff.kind === "less" ? "danger" : "primary")}
              >
                Confirm reassignment
              </button>
            </ModalFooter>
          </>
        )}
      </Modal>
    </>
  );
}

/** The separate confirmation for removal. Says exactly what happens, and what does not. Cancel changes nothing. */
export function RemoveMemberModal({
  member,
  workspaceName,
  onCancel,
  onConfirm,
}: {
  member: OrgUser | null;
  workspaceName: string;
  onCancel: () => void;
  onConfirm: (m: OrgUser) => Promise<boolean>;
}) {
  const shown = useLast(member);
  const [busy, setBusy] = useState(false);
  return (
    <Modal
      open={!!member}
      title="Remove team member?"
      onClose={() => !busy && onCancel()}
      dismissible={!busy}
    >
      {shown && (
        <>
          <ModalIllustration name="delete" className="mb-3" />
          <p className="mx-auto max-w-92.5 text-sm text-text-secondary">
            You're about to remove{" "}
            <span className="font-medium text-text">{shown.name}</span> from{" "}
            <span className="font-medium text-text">{workspaceName}</span>. They
            will immediately lose access to this workspace, including its
            assets, readings, investigations, reports and other workspace
            information.
          </p>
          <ul className="mx-auto mt-3 max-w-92.5 list-disc space-y-1 pl-5 text-sm text-text-secondary">
            <li>They are removed from this workspace's team.</li>
            <li>{workspaceName} no longer appears in their workspace list.</li>
            <li>
              Their account and any other workspaces they belong to are not
              affected, and neither is anyone else on this team.
            </li>
            <li>The workspace and its data are not deleted.</li>
          </ul>
          <ModalFooter>
            <button
              type="button"
              disabled={busy}
              onClick={async () => {
                if (busy) return;
                setBusy(true);
                const ok = await onConfirm(shown);
                setBusy(false);
                if (ok) onCancel();
              }}
              className={btn("danger")}
            >
              Remove member
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={onCancel}
              className={btn("outline")}
            >
              Cancel
            </button>
          </ModalFooter>
        </>
      )}
    </Modal>
  );
}
