import { useRef } from "react";
import { Check, X } from "lucide-react";
import Modal, { ModalFooter } from "./Modal";
import { btn } from "./ui";
import { roleSummary } from "../data/permissions";
import type { Role } from "../types";

/**
 * Shown before a team member is added: what the chosen role can and cannot do. Cancel returns to the form (nothing is
 * granted or sent); Assign runs the normal add-member action. The wording comes from the permission table the API enforces.
 */
export default function RoleConfirmModal({
  pending,
  onCancel,
  onAssign,
}: {
  pending: { who: string; role: Role } | null;
  onCancel: () => void;
  onAssign: () => void;
}) {
  // Keep the last request while the dialog animates out, so its text does not blank during the exit.
  const last = useRef(pending);
  if (pending) last.current = pending;
  const shown = pending ?? last.current;
  const s = shown ? roleSummary(shown.role) : null;
  return (
    <Modal open={!!pending} title="Confirm role" onClose={onCancel}>
      {s && shown && (
        <>
          <p className="text-sm text-text-secondary">
            You're adding{" "}
            <span className="font-medium text-text">{shown.who}</span> as{" "}
            <span className="font-medium text-text">{s.role}</span>. {s.purpose}
          </p>
          <div className="mt-4 grid gap-4 text-sm">
            <section aria-label={`What a ${s.role} can do`}>
              <h3 className="mb-1.5 text-xs font-medium uppercase tracking-wide text-text-muted">
                Can
              </h3>
              <ul className="space-y-1.5">
                {s.can.map((t) => (
                  <li key={t} className="flex gap-2">
                    <Check
                      className="mt-0.5 size-4 shrink-0 text-success"
                      aria-hidden
                    />
                    <span>{t}</span>
                  </li>
                ))}
              </ul>
            </section>
            {s.cannot.length > 0 && (
              <section aria-label={`What a ${s.role} cannot do`}>
                <h3 className="mb-1.5 text-xs font-medium uppercase tracking-wide text-text-muted">
                  Cannot
                </h3>
                <ul className="space-y-1.5 text-text-secondary">
                  {s.cannot.map((t) => (
                    <li key={t} className="flex gap-2">
                      <X
                        className="mt-0.5 size-4 shrink-0 text-text-muted"
                        aria-hidden
                      />
                      <span>{t}</span>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </div>
          <ModalFooter>
            <button type="button" onClick={onCancel} className={btn("outline")}>
              Cancel
            </button>
            <button type="button" onClick={onAssign} className={btn("primary")}>
              Assign
            </button>
          </ModalFooter>
        </>
      )}
    </Modal>
  );
}
