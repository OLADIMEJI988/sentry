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
    throw new ApiError(
      "Cannot reach the Sentry server. Check that it is running (npm run server).",
      0,
    );
  }
  const json = (await res.json().catch(() => ({}))) as { error?: string };
  if (!res.ok)
    throw new ApiError(
      json.error ?? `Request failed (${res.status})`,
      res.status,
    );
  return json as T;
}
