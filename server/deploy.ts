import type { RequestHandler } from 'express'

/** "https://a.com, https://b.com/" -> ["https://a.com", "https://b.com"]. Trailing slashes are dropped because a browser's Origin header never has one. */
export const parseOrigins = (v: string | undefined) => (v ?? '').split(',').map(o => o.trim().replace(/\/+$/, '')).filter(Boolean)

/**
 * CORS for a web app and API on different addresses (e.g. two Render services). Only origins in the list get headers; the match is exact.
 * Sign-in uses an `Authorization` header, never cookies, so credentials mode is not needed (and is deliberately not enabled).
 * An empty list adds nothing: same-origin use and the Vite dev proxy are unaffected.
 */
export function cors(allowed: string[]): RequestHandler {
  const ok = new Set(allowed)
  return (req, res, next) => {
    const origin = req.headers.origin
    const allow = !!origin && ok.has(origin)
    if (allow) { res.setHeader('Access-Control-Allow-Origin', origin); res.vary('Origin') }
    if (req.method === 'OPTIONS' && origin && req.headers['access-control-request-method']) { // preflight
      if (allow) {
        res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,PATCH,DELETE,OPTIONS')
        res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization')
        res.setHeader('Access-Control-Max-Age', '600')
      }
      return void res.status(204).end()
    }
    next()
  }
}

/** TRUST_PROXY: a number of proxy hops ("1" on Render), "true"/"false", or an Express subnet name. Unset = Express default (do not trust). */
export function trustProxyOf(v: string | number | boolean | undefined): string | number | boolean | undefined {
  if (v === undefined || v === '') return undefined
  if (typeof v !== 'string') return v
  const s = v.trim().toLowerCase()
  if (/^\d+$/.test(s)) return Number(s)
  if (s === 'true') return true
  if (s === 'false') return false
  return v.trim()
}
