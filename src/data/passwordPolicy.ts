/**
 * Password requirements, shared by the forms (instant feedback) and the API (the real check: the server never
 * trusts the browser). Sign-up has always required 8 characters; this keeps that one rule in one place.
 */
export const PASSWORD_MIN = 8
export const PASSWORD_MAX = 128 // scrypt cost grows with input size; a cap stops oversized bodies from being used to burn CPU
export const PASSWORD_HINT = `Use at least ${PASSWORD_MIN} characters.`
/** The first problem with a candidate password, or null when it is acceptable. */
export function passwordProblem(pw: string): string | null {
  if (pw.length < PASSWORD_MIN) return `Password must be at least ${PASSWORD_MIN} characters`
  if (pw.length > PASSWORD_MAX) return `Password must be ${PASSWORD_MAX} characters at most`
  return null
}
