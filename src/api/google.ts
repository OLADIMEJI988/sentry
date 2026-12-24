import { api, ApiError, apiUrl } from "./client";

/** Browser side of "Continue with Google" (see server/google.ts). The verifier stays in this tab and proves that the
 *  browser coming back from Google is the one that started. */
const KEY = "sentinel.google.verifier";
const b64url = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");

export async function startGoogleSignIn(
  go: (url: string) => void = (url) => window.location.assign(url),
) {
  // Ask first, so an unreachable or unconfigured server is a notification here rather than a blank error page.
  const { enabled } = await api<{ enabled: boolean }>(
    "GET",
    "/auth/google/config",
  );
  if (!enabled)
    throw new ApiError("Google sign-in is not set up on this server yet.", 404);
  const verifier = b64url(crypto.getRandomValues(new Uint8Array(32)));
  const challenge = b64url(
    new Uint8Array(
      await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier)),
    ),
  );
  sessionStorage.setItem(KEY, verifier);
  go(apiUrl(`/auth/google/start?challenge=${challenge}`));
}

export const googleVerifier = () => {
  try {
    return sessionStorage.getItem(KEY) ?? "";
  } catch {
    return "";
  }
};

export const GOOGLE_ERRORS: Record<string, string> = {
  cancelled: "Google sign-in was cancelled.",
  expired: "Your Google sign-in expired. Please try again.",
  unverified:
    "Google hasn't verified that email address, so it can't be used to sign in.",
  conflict:
    "That email address already belongs to a Sentry account that is linked to a different Google account.",
  busy: "Too many attempts. Wait a few minutes and try again.",
  failed: "Google sign-in didn't work. Please try again.",
};

/** What the server put in the address fragment on the way back, if anything. Reading does not change the address. */
export function readGoogleReturn() {
  const p = new URLSearchParams(window.location.hash.slice(1));
  const code = p.get("google_code"),
    error = p.get("google_error");
  return code || error ? { code, error } : null;
}
