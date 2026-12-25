// A trailing slash on VITE_API_URL ("https://api.example.com/") is tolerated, so the request path never becomes "//api".
let base = `${String(import.meta.env?.VITE_API_URL ?? "").replace(/\/+$/, "")}/api`;
/** Absolute URL of an API path, for callers that cannot use `api()` (the streaming chat). */
export const apiUrl = (path: string) => base + path;
export const setApiBase = (url: string) => {
  base = url;
};
const TOKEN = "sentinel.token";
export const getToken = () => {
  try {
    return localStorage.getItem(TOKEN);
  } catch {
    return null;
  }
};
export const setToken = (t: string | null) => {
  try {
    t ? localStorage.setItem(TOKEN, t) : localStorage.removeItem(TOKEN);
  } catch {
    /* storage unavailable */
  }
};
export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
  }
}
export const OFFLINE_MESSAGE =
  "You’re not connected to the internet. Check your connection and try again.";
export const UNREACHABLE_MESSAGE =
  "We ran into an issue on our end. Please try again shortly.";
/** The browser only says "offline" reliably, so anything else counts as a problem reaching the server. */
const connectionMessage = () =>
  typeof navigator !== "undefined" && navigator.onLine === false
    ? OFFLINE_MESSAGE
    : UNREACHABLE_MESSAGE;

export async function api<T>(
  method: string,
  path: string,
  body?: unknown,
): Promise<T> {
  const token = getToken();
  let res: Response;
  try {
    res = await fetch(base + path, {
      method,
      headers: {
        "content-type": "application/json",
        ...(token ? { authorization: `Bearer ${token}` } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(connectionMessage(), 0);
  }
  const json = (await res.json().catch(() => ({}))) as { error?: string };
  if (!res.ok)
    throw new ApiError(
      // A 5xx with no message of ours is a proxy or host saying the server is not answering.
      json.error ??
        (res.status >= 500
          ? UNREACHABLE_MESSAGE
          : `Request failed (${res.status})`),
      res.status,
    );
  return json as T;
}
