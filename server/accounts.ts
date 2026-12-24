import { passwordProblem } from "../src/data/passwordPolicy";
import { hashPassword, verifyPassword } from "./auth";
import { AttemptLimiter } from "./rateLimit";
import { HttpError } from "./service";
import type { Persistence, User } from "./store";

/**
 * Password changes. Two ways in, one way to write:
 *  - changePassword: the person is signed in and proves it is them with their CURRENT password.
 *  - resetPassword: the person is signed out and has forgotten the password. This needs some other proof of
 *    ownership, supplied as a `RecoveryProof`. See the note on that type.
 * Both end in commitPassword, which stores the new hash and signs every existing session out.
 */

/**
 * How a signed-out reset proves that the caller owns the account.
 *
 * Today there is no way to prove it: the app has no email delivery yet, and a typed email address is not proof of
 * anything. So the only proof available is `inAppRecovery` below, which accepts everybody and is therefore only
 * allowed where `inAppResetEnabled()` says so (local development and staging, never production by default).
 *
 * When email recovery is built, replace the proof, not the flow: a verifier that checks a single-use, time-limited
 * token that was emailed to `user.email` (and burns it). `resetPassword`, the endpoint, the forms and the session
 * invalidation stay exactly as they are.
 */
export type RecoveryProof = (
  user: User,
  body: Record<string, unknown>,
) => boolean | Promise<boolean>;
export const inAppRecovery: RecoveryProof = () => true;

/** SENTINEL_INAPP_RESET=1|0 decides. Unset: on everywhere except NODE_ENV=production. */
export function inAppResetEnabled(env: NodeJS.ProcessEnv = process.env) {
  const v = (env.SENTINEL_INAPP_RESET ?? "").trim().toLowerCase();
  if (v === "1" || v === "true") return true;
  if (v === "0" || v === "false") return false;
  return env.NODE_ENV !== "production";
}

export const TOO_MANY = "Too many attempts. Wait a few minutes and try again.";
const WINDOW = 15 * 60_000;
/** Created per app instance (tests build many apps; each gets fresh counters). */
export const newLimiters = () => ({
  wrongCurrent: new AttemptLimiter(5, WINDOW), // failed "current password" checks, per account
  resetByEmail: new AttemptLimiter(5, WINDOW), // reset attempts, per email address
  resetByIp: new AttemptLimiter(30, WINDOW), // reset attempts, per client address
});
export type Limiters = ReturnType<typeof newLimiters>;

const str = (v: unknown) => (typeof v === "string" ? v : "");

/** Stores the new password and signs every existing session out. If it cannot be saved, memory is put back so it never disagrees with the database. */
async function commitPassword(store: Persistence, u: User, pw: string) {
  const before = {
    salt: u.salt,
    hash: u.hash,
    sessionVersion: u.sessionVersion,
  };
  Object.assign(u, hashPassword(pw), {
    sessionVersion: (u.sessionVersion ?? 0) + 1,
  });
  try {
    await store.save();
  } catch (e) {
    Object.assign(u, before);
    throw e;
  }
}

export async function changePassword(
  store: Persistence,
  limits: Limiters,
  userId: string,
  body: Record<string, unknown>,
) {
  const u = store.db.users.find((x) => x.id === userId);
  if (!u) throw new HttpError(401, "Sign in required");
  const current = str(body.currentPassword),
    next = str(body.newPassword);
  if (limits.wrongCurrent.blocked(userId)) throw new HttpError(429, TOO_MANY);
  if (!u.hash && u.googleSub)
    throw new HttpError(
      400,
      "This account signs in with Google and has no password to change",
    );
  if (!current) throw new HttpError(400, "Enter your current password");
  if (!verifyPassword(current, u.salt, u.hash)) {
    limits.wrongCurrent.hit(userId);
    throw new HttpError(403, "Current password is incorrect");
  }
  limits.wrongCurrent.clear(userId);
  const problem = passwordProblem(next);
  if (problem) throw new HttpError(400, problem);
  if (next === current)
    throw new HttpError(
      400,
      "Choose a password different from your current one",
    );
  await commitPassword(store, u, next);
}

export async function resetPassword(
  store: Persistence,
  limits: Limiters,
  ip: string,
  body: Record<string, unknown>,
  proof: RecoveryProof,
) {
  const email = str(body.email).trim().toLowerCase(),
    next = str(body.newPassword),
    byEmail = `e:${email}`,
    byIp = `i:${ip}`;
  if (limits.resetByEmail.blocked(byEmail) || limits.resetByIp.blocked(byIp))
    throw new HttpError(429, TOO_MANY);
  limits.resetByEmail.hit(byEmail);
  limits.resetByIp.hit(byIp);
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email))
    throw new HttpError(400, "Enter a valid email address");
  const problem = passwordProblem(next);
  if (problem) throw new HttpError(400, problem);
  const u = store.db.users.find((x) => x.email === email);
  // One message for "no such account" and "proof refused", so the response does not say which addresses have accounts. Hashing anyway keeps the timing similar.
  const refuse = () =>
    new HttpError(
      400,
      "We couldn't reset the password for that email address. Check it and try again.",
    );
  // An account created with Google has no password, and the unproven reset must not be able to give it one.
  if (!u || (!u.hash && u.googleSub)) {
    hashPassword(next);
    throw refuse();
  }
  if (!(await proof(u, body))) throw refuse();
  await commitPassword(store, u, next);
  limits.resetByEmail.clear(byEmail);
}
