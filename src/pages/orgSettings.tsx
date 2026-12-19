import { useState } from "react";
import AnimatedIcon from "../components/AnimatedIcon";
import { MonitorIcon, MoonIcon, SunIcon } from "../components/animatedIcons";
import type { AnimatedIconComponent } from "../components/AnimatedIcon";
import { useTheme, type ThemePref } from "../app/theme";
import { Link, useNavigate } from "react-router-dom";
import {
  Alert,
  Badge,
  btn,
  Card,
  compactCls,
  inputCls,
  labelCls,
  PageHeader,
  rowHover,
  segCls,
  segTrackCls,
  tabCls,
  tabListCls,
  tdCls,
  thCls,
  Mono,
} from "../components/ui";
import Select, { toOptions } from "../components/Select";
import SlidingThumb from "../components/SlidingThumb";
import Modal, { ModalFooter } from "../components/Modal";
import { ModalIllustration } from "../components/ModalIllustration";
import ResetPasswordFlow from "../components/ResetPasswordFlow";
import { useWorkspace } from "../app/workspace";
import { useToast } from "../components/Toast";
import RoleConfirmModal from "../components/RoleConfirmModal";
import {
  RemoveMemberModal,
  TeamMemberModal,
} from "../components/TeamMemberModals";
import { INDUSTRIES } from "../data/equipment";
import { isValidTimeZone, TIMEZONES } from "../utils/time";
import { ROLES, type OrgUser, type Organization, type Role } from "../types";
import { formatLimit, hasRoom } from "../data/plans";

const inp = inputCls,
  lab = `block ${labelCls}`;

const themeOptions: {
  v: ThemePref;
  label: string;
  detail: string;
  icon: AnimatedIconComponent;
}[] = [
  {
    v: "light",
    label: "Light",
    detail: "Always use the light theme",
    icon: SunIcon,
  },
  {
    v: "dark",
    label: "Dark",
    detail: "Always use the dark theme",
    icon: MoonIcon,
  },
  {
    v: "system",
    label: "System",
    detail: "Match your device setting",
    icon: MonitorIcon,
  },
];

function Usage({
  label,
  used,
  limit,
}: {
  label: string;
  used: number;
  limit: number | null;
}) {
  const full = !hasRoom(limit, used);

  return (
    <div className="min-w-[200px] flex-1">
      <div className="flex items-baseline justify-between gap-3 text-sm">
        <span className="text-text-secondary">{label}</span>
        <span className="font-medium tabular-nums text-text">
          {used} of {formatLimit(limit)}
        </span>
      </div>

      {limit !== null && (
        <div
          role="progressbar"
          aria-label={label}
          aria-valuemin={0}
          aria-valuemax={limit}
          aria-valuenow={Math.min(used, limit)}
          className="mt-2 h-1.5 overflow-hidden rounded-full bg-fill-pressed"
        >
          <div
            className={`h-full rounded-full ${full ? "bg-fill" : "bg-fill"}`}
            style={{ width: `${Math.min(100, (used / limit) * 100)}%` }}
          />
        </div>
      )}
    </div>
  );
}

export function OrgSettings() {
  const ws = useWorkspace(),
    nav = useNavigate(),
    { pref, setPref } = useTheme();

  const [f, setF] = useState<Organization | null>(ws.org),
    toast = useToast(),
    [u, setU] = useState<{ name: string; role: Role }>({
      name: "",
      role: "Technician",
    }),
    // Set when the Owner presses "Add member": nothing is granted until they confirm the role in the dialog.
    [assigning, setAssigning] = useState<{ who: string; role: Role } | null>(
      null,
    ),
    // Team member dialogs (Owner/Admin): the details dialog, then the separate removal confirmation.
    [selected, setSelected] = useState<OrgUser | null>(null),
    [removing, setRemoving] = useState<OrgUser | null>(null),
    [confirm, setConfirm] = useState(false),
    [resetPw, setResetPw] = useState(false),
    [confirmReset, setConfirmReset] = useState(false),
    [confirmDelete, setConfirmDelete] = useState(false),
    [typed, setTyped] = useState(""),
    [tzErr, setTzErr] = useState(false);

  if (!f || !ws.org)
    return (
      <div className="flex w-full justify-center">
        <div className="w-full max-w-2xl">
          <PageHeader title="Settings" />
          <p className="text-sm text-text-secondary">
            Create your organization first.{" "}
            <Link className="underline underline-offset-2" to="/">
              Go to setup
            </Link>
          </p>
        </div>
      </div>
    );

  // The dialogs show the member as the server last reported them: someone removed or reassigned elsewhere closes or updates here.
  const liveSelected = selected
      ? (ws.users.find((x) => x.id === selected.id) ?? null)
      : null,
    liveRemoving = removing
      ? (ws.users.find((x) => x.id === removing.id) ?? null)
      : null;

  const set =
    (k: keyof Organization) =>
    (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
      setF({ ...f, [k]: e.target.value });
    };

  return (
    <div className="flex w-full justify-center">
      <div className="w-full max-w-2xl">
        <PageHeader
          title="Settings"
          meta={<span>Organization, team and data</span>}
        />

        <div className="grid gap-4">
          <Card
            title="Current plan"
            titleId="current-plan"
            sub={`${ws.planInfo.name}: ${ws.planInfo.tagline}`}
            actions={<Badge tone="success">{ws.planInfo.name}</Badge>}
          >
            <div className="flex flex-wrap gap-x-10 gap-y-4">
              <Usage
                label="Organizations you own"
                used={ws.usage.organizations}
                limit={ws.planInfo.limits.organizations}
              />

              {ws.org && (
                <Usage
                  label={`People in ${ws.org.name}`}
                  used={ws.usage.members}
                  limit={ws.usage.memberPlan.limits.members}
                />
              )}
            </div>

            <Link to="/billing" className={`${btn("outline")} mt-4`}>
              Upgrade plan
            </Link>
          </Card>

          <section className="card p-5">
            <h2 className="text-md font-medium">Appearance</h2>
            <p className="mb-3 text-xs text-text-muted">
              Choose how Sentry looks on this device. This preference is stored
              in your browser, not synced to your account.
            </p>

            <div
              role="radiogroup"
              aria-label="Theme"
              className={`${segTrackCls} w-full sm:w-auto`}
            >
              <SlidingThumb className="rounded-sm border border-border bg-bg" />
              {themeOptions.map(({ v, label, detail, icon: Icon }) => (
                <button
                  key={v}
                  type="button"
                  role="radio"
                  aria-checked={pref === v}
                  title={detail}
                  onClick={() => setPref(v)}
                  className={`${segCls(pref === v)} relative cursor-pointer flex flex-1 items-center justify-center gap-1.5 !border-transparent !bg-transparent sm:flex-initial`}
                >
                  <AnimatedIcon icon={Icon} className="relative size-icon-sm" />
                  <span className="relative">{label}</span>
                </button>
              ))}
            </div>
          </section>

          <form
            onSubmit={(e) => {
              e.preventDefault();

              if (!isValidTimeZone(f.timezone)) return setTzErr(true);

              setTzErr(false);
              ws.updateOrg(f);
              toast.success("Organization settings saved.");
            }}
            className="space-y-3 card p-5"
          >
            <h2 className="text-md font-medium">Organization</h2>

            <label className={lab}>
              Organization name
              <input
                required
                value={f.name}
                onChange={set("name")}
                className={inp}
              />
            </label>

            <label className={lab}>
              Industry
              <Select
                value={f.industry}
                onChange={(v) => setF({ ...f, industry: v })}
                options={toOptions(INDUSTRIES)}
                className="mt-2 w-full"
              />
            </label>

            <label className={lab}>
              Facility / location
              <input
                value={f.location}
                onChange={set("location")}
                className={inp}
              />
            </label>

            <label className={lab}>
              Timezone
              <input
                list="tz-list"
                value={f.timezone}
                onChange={set("timezone")}
                className={inp}
              />
            </label>

            <datalist id="tz-list">
              {TIMEZONES.map((z) => (
                <option key={z} value={z} />
              ))}
            </datalist>

            {tzErr && (
              <p role="alert" className="text-xs text-error">
                Unknown timezone. Pick one from the list, for example
                America/New_York.
              </p>
            )}

            <label className={lab}>
              Default reading time
              <input
                type="time"
                value={f.readingTime ?? ""}
                onChange={set("readingTime")}
                className={`${inp} time-input-icon`}
              />
              <span className="mt-1 block">
                Scheduled readings are set for this time of day. Leave blank to
                keep the time of the last reading.
              </span>
            </label>

            <div className="flex items-center gap-3">
              <button className={btn("primary")}>Save changes</button>
            </div>
          </form>

          <section className="card p-5">
            <div className="flex items-baseline justify-between gap-3">
              <h2 className="text-md font-medium">Team</h2>
              <span className="text-xs tabular-nums text-text-muted">
                {ws.usage.members} of{" "}
                {formatLimit(ws.usage.memberPlan.limits.members)} people
              </span>
            </div>
            <p className="mb-2 text-xs text-text-muted">
              {ws.remote
                ? "A member's role controls what they can do in this workspace."
                : "Roles are recorded now; permissions will apply once accounts are connected to a backend."}
            </p>

            <ul className="mb-3 divide-y divide-border text-sm">
              {ws.users.map((x) => (
                <li key={x.id} className="flex justify-between py-1.5">
                  <span className="flex min-w-0 items-center gap-2">
                    {ws.can("org") ? (
                      <button
                        type="button"
                        onClick={() => setSelected(x)}
                        title={`Manage ${x.name}`}
                        className="cursor-pointer text-left underline-offset-2 hover:underline focus-visible:underline"
                      >
                        {x.name}
                      </button>
                    ) : (
                      <span>{x.name}</span>
                    )}
                    {/* Identity, not role or position: the signed-in account's id matches this member's id. */}
                    {/* {ws.user?.id === x.id && <Badge tone="success">You</Badge>} */}
                  </span>
                  <span className="text-xs text-text-muted">{x.role}</span>
                </li>
              ))}

              {!ws.users.length && (
                <li className="py-1.5 text-xs text-text-muted">
                  No team members yet.
                </li>
              )}
            </ul>

            {/* {!ws.canAddMember && (
              <Alert tone="warning" className="mb-3">
                The {ws.usage.memberPlan.name} plan allows{" "}
                {ws.usage.memberPlan.limits.members} people per organization,
                including the owner.{" "}
                <Link to="/billing" className="font-medium underline underline-offset-2">
                  Upgrade to add more
                </Link>
                .
              </Alert>
            )} */}

            {!ws.can("org") ? (
              <p className="text-xs text-text-muted">
                Only an Owner or Admin can add team members.
              </p>
            ) : (
              <form
                onSubmit={(e) => {
                  e.preventDefault();

                  if (u.name.trim() && ws.canAddMember)
                    setAssigning({ who: u.name.trim(), role: u.role });
                }}
                className="flex flex-wrap items-end gap-2"
              >
                <label className={`${lab} flex-1 min-w-0`}>
                  {ws.remote ? "Member email" : "Member name"}
                  <input
                    value={u.name}
                    onChange={(e) => setU({ ...u, name: e.target.value })}
                    className={`${inp} w-full`}
                  />
                </label>

                <label className={lab}>
                  Role
                  <Select
                    value={u.role}
                    onChange={(v) => setU({ ...u, role: v as Role })}
                    options={toOptions(ROLES)}
                    className="mt-2 w-full"
                  />
                </label>

                <button disabled={!ws.canAddMember} className={btn("outline")}>
                  Add member
                </button>
              </form>
            )}
          </section>

          {/* Signed in: changes the account password (current password required). Ends in a sign-out. */}
          {ws.user && (
            <section className="rounded-3xl border border-error/30 p-5">
              <h2 className="text-md font-medium">Reset password</h2>
              <p className="mb-3 text-xs text-text-muted">
                Change the password you use to sign in. You will be signed out
                afterwards.
              </p>
              <button
                onClick={() => setResetPw(true)}
                className={`${btn("outline")} !text-error`}
              >
                Reset Password
              </button>
            </section>
          )}

          {ws.user && (
            <section className="rounded-3xl border border-error/30 p-5">
              <h2 className="text-md font-medium">
                Logout from your workspace
              </h2>
              <p className="mb-3 text-xs text-text-muted">
                Securely sign out of your account on this device.
              </p>
              <button
                onClick={() => setConfirm(true)}
                className={`${btn("outline")} !text-error`}
              >
                Logout
              </button>
            </section>
          )}

          {/* Signed in, Owner only: deletes the organization on the server (the API enforces Owner). Other organizations stay. */}
          {ws.user && ws.role === "Owner" && (
            <section className="rounded-3xl border border-error/30 p-5">
              <h2 className="text-md font-medium">Delete organization</h2>
              <p className="mb-3 text-xs text-text-muted">
                Permanently delete {ws.org.name} with all its assets, readings,
                investigations and team access. This cannot be undone.
              </p>
              <button
                onClick={() => {
                  setTyped("");
                  setConfirmDelete(true);
                }}
                className={`${btn("outline")} !text-error`}
              >
                Delete organization
              </button>
            </section>
          )}

          {/* Local Mode only: the complement of Logout above. Signed-in users never see it, because there ws.reset
              is the server-side organization delete, not the local reset. */}
          {!ws.user && (
            <section className="rounded-3xl border border-error/30 p-5">
              <h2 className="text-md font-medium">Delete organization</h2>
              <p className="mb-3 text-xs text-text-muted">
                Erase {ws.org.name} from this browser. Your other organizations
                are kept.
              </p>
              <button
                onClick={() => setConfirmReset(true)}
                className={`${btn("outline")} !text-error`}
              >
                Delete organization
              </button>
            </section>
          )}
        </div>
      </div>

      <Modal
        open={confirm}
        title="Confirm Logout"
        onClose={() => setConfirm(false)}
      >
        <ModalIllustration name="logout" className="mb-3" />
        <p className="text-sm text-text-secondary max-w-92.5 text-center mx-auto">
          Are you sure you want to log out of your Sentry account? You will need
          to sign in again to access your workspace.
        </p>

        <ModalFooter>
          <button
            onClick={() => {
              setConfirm(false);
              ws.logout();
              nav("/login");
            }}
            className={btn("danger")}
          >
            Logout
          </button>
          <button onClick={() => setConfirm(false)} className={btn("outline")}>
            Cancel
          </button>
        </ModalFooter>
      </Modal>

      {ws.can("org") && (
        <>
          <TeamMemberModal
            member={liveSelected}
            actor={{ id: ws.user?.id ?? "", role: ws.role }}
            onClose={() => setSelected(null)}
            onRemove={setRemoving}
            onReassign={(m, role) => ws.setUserRole(m.id, role, m.role)}
          />
          <RemoveMemberModal
            member={liveRemoving}
            workspaceName={ws.org.name}
            onCancel={() => setRemoving(null)}
            onConfirm={(m) => ws.removeUser(m.id, m.role)}
          />
        </>
      )}

      {ws.user && (
        <ResetPasswordFlow open={resetPw} onClose={() => setResetPw(false)} />
      )}

      <RoleConfirmModal
        pending={assigning}
        onCancel={() => setAssigning(null)}
        onAssign={() => {
          if (!assigning) return;
          ws.addUser(assigning.who, assigning.role);
          setU({ name: "", role: assigning.role });
          setAssigning(null);
        }}
      />

      {ws.user && ws.role === "Owner" && (
        <Modal
          open={confirmDelete}
          title="Delete organization"
          onClose={() => setConfirmDelete(false)}
        >
          <ModalIllustration name="delete" className="mb-3" />
          <p className="text-sm text-text-secondary mb-5 max-w-92.5 text-center mx-auto">
            This permanently deletes <strong>{ws.org.name}</strong> and
            everything in it for every member. Type the organization name to
            confirm.
          </p>
          <input
            aria-label="Organization name to confirm"
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            placeholder={ws.org.name}
            className={inp}
          />
          <ModalFooter>
            <button
              disabled={typed.trim() !== ws.org.name}
              onClick={() => {
                setConfirmDelete(false);
                ws.reset();
                nav("/");
              }}
              className={btn("danger")}
            >
              Delete organization
            </button>
            <button
              onClick={() => setConfirmDelete(false)}
              className={btn("outline")}
            >
              Cancel
            </button>
          </ModalFooter>
        </Modal>
      )}

      {!ws.user && (
        <Modal
          open={confirmReset}
          title="Confirm Delete"
          onClose={() => setConfirmReset(false)}
        >
          <ModalIllustration name="delete" className="mb-3" />
          <p className="text-sm text-text-secondary max-w-92.5 text-center mx-auto">
            This permanently erases <strong>{ws.org.name}</strong>: its assets,
            readings, investigations and team. This cannot be undone.
          </p>

          <ModalFooter>
            <button
              onClick={() => setConfirmReset(false)}
              className={btn("outline")}
            >
              Cancel
            </button>
            <button
              onClick={() => {
                setConfirmReset(false);
                ws.reset();
                nav("/");
              }}
              className={btn("danger")}
            >
              Delete organization
            </button>
          </ModalFooter>
        </Modal>
      )}
    </div>
  );
}
