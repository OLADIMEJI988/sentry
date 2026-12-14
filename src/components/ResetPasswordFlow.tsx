import { useEffect, useId, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { useNavigate } from "react-router-dom";
import { useWorkspace } from "../app/workspace";
import { PASSWORD_HINT, passwordProblem } from "../data/passwordPolicy";
import Modal, { ModalFooter } from "./Modal";
import { ModalIllustration } from "./ModalIllustration";
import PasswordField from "./PasswordField";
import { useToast } from "./Toast";
import { btn } from "./ui";

type Stage = "confirm" | "form" | "success";
/** Seconds the success notice stays up before the account is signed out. It reads 5, 4, 3, 2, 1, then signs out. */
const COUNTDOWN = 5;

/** Counts down on screen, one number per second, and calls onDone one second after "1". */
function Countdown({ onDone }: { onDone: () => void }) {
  const [n, setN] = useState(COUNTDOWN),
    done = useRef(onDone);
  done.current = onDone;
  useEffect(() => {
    const t = setTimeout(() => (n > 1 ? setN(n - 1) : done.current()), 1000);
    return () => clearTimeout(t);
  }, [n]);
  return (
    <p className="mt-4 text-sm tabular-nums text-text-muted">
      Redirecting in {n}...
    </p>
  );
}

/**
 * Settings > Reset Password. One dialog that changes its content in place: confirmation, then the form, then the
 * success notice. The password is changed by the server (POST /api/auth/change-password, which checks the current
 * password); nothing here pretends. The success stage only appears after the server has saved the new password,
 * and it ends in a sign-out.
 */
export default function ResetPasswordFlow({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const ws = useWorkspace(),
    nav = useNavigate(),
    uid = useId(),
    toast = useToast(),
    reduce = useReducedMotion(),
    [stage, setStage] = useState<Stage>("confirm"),
    [busy, setBusy] = useState(false),
    [v, setV] = useState({ current: "", next: "", confirm: "" }),
    [err, setErr] = useState<{
      current?: string;
      next?: string;
      confirm?: string;
    }>({}),
    currentRef = useRef<HTMLInputElement>(null),
    nextRef = useRef<HTMLInputElement>(null),
    confirmRef = useRef<HTMLInputElement>(null);

  // Every time the dialog opens it starts from the confirmation, with an empty form.
  useEffect(() => {
    if (!open) return;
    setStage("confirm");
    setBusy(false);
    setV({ current: "", next: "", confirm: "" });
    setErr({});
  }, [open]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    const next: typeof err = {};
    if (!v.current) next.current = "Enter your current password.";
    const problem = passwordProblem(v.next);
    if (problem) next.next = `${problem}.`;
    else if (v.next === v.current)
      next.next = "Choose a password different from your current one.";
    if (!next.next && v.confirm !== v.next)
      next.confirm = "Passwords don't match.";
    setErr(next);
    if (next.current) return currentRef.current?.focus();
    if (next.next) return nextRef.current?.focus();
    if (next.confirm) return confirmRef.current?.focus();
    setBusy(true);
    const r = await ws.changePassword(v.current, v.next);
    setBusy(false);
    if (r.ok) return setStage("success"); // only after the server has stored the new password
    if (r.status === 403) {
      setErr({ current: r.message });
      return currentRef.current?.focus();
    }
    toast.error(r.message);
  };

  const finish = () => {
    ws.logout(); // clears the token and the signed-in state on this device
    nav("/login", { replace: true });
  };

  const move = reduce ? 0 : 6,
    dur = reduce ? 0 : 0.18;
  return (
    <Modal
      open={open}
      title="Reset Password"
      onClose={onClose}
      dismissible={stage !== "success" && !busy}
    >
      <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={stage}
          initial={{ opacity: 0, y: move }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -move }}
          transition={{ duration: dur }}
        >
          {stage === "confirm" && (
            <>
              <ModalIllustration name="reset-password" className="mb-3" />
              <p className="mx-auto max-w-92.5 text-center text-sm text-text-secondary">
                Are you sure you want to reset your Sentry password? You will
                need your current password, and you will be signed out once the
                new one is saved.
              </p>
              <ModalFooter>
                <button
                  onClick={() => setStage("form")}
                  className={btn("primary")}
                >
                  Reset Password
                </button>
                <button onClick={onClose} className={btn("outline")}>
                  Cancel
                </button>
              </ModalFooter>
            </>
          )}

          {stage === "form" && (
            <form onSubmit={submit} noValidate>
              <div className="space-y-3">
                <PasswordField
                  id={`${uid}-current`}
                  label="Current password"
                  autoComplete="current-password"
                  value={v.current}
                  onChange={(x) => setV({ ...v, current: x })}
                  error={err.current}
                  disabled={busy}
                  autoFocus
                  inputRef={currentRef}
                />
                <PasswordField
                  id={`${uid}-new`}
                  label="New password"
                  autoComplete="new-password"
                  value={v.next}
                  onChange={(x) => setV({ ...v, next: x })}
                  error={err.next}
                  hint={PASSWORD_HINT}
                  disabled={busy}
                  inputRef={nextRef}
                />
                <PasswordField
                  id={`${uid}-confirm`}
                  label="Confirm new password"
                  autoComplete="new-password"
                  value={v.confirm}
                  onChange={(x) => setV({ ...v, confirm: x })}
                  error={err.confirm}
                  disabled={busy}
                  inputRef={confirmRef}
                />
              </div>
              <ModalFooter>
                <button disabled={busy} className={btn("primary")}>
                  {busy ? "Please wait…" : "Reset Password"}
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={onClose}
                  className={btn("outline")}
                >
                  Cancel
                </button>
              </ModalFooter>
            </form>
          )}

          {stage === "success" && (
            <div className="text-center">
              <ModalIllustration
                name="reset-success"
                className="mx-auto mb-3"
              />
              <div role="status">
                <p className="text-md font-medium text-text">
                  Password reset successful
                </p>
                <p className="mx-auto mt-1 max-w-92.5 text-sm text-text-secondary">
                  Please note that you will be required to sign in to Sentry
                  again.
                </p>
              </div>
              <Countdown onDone={finish} />
            </div>
          )}
        </motion.div>
      </AnimatePresence>
    </Modal>
  );
}
