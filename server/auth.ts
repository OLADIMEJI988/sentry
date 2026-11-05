import crypto from 'node:crypto'
export const hashPassword = (pw: string, salt = crypto.randomBytes(16).toString('hex')) => ({ salt, hash: crypto.scryptSync(pw, salt, 64).toString('hex') })
export function verifyPassword(pw: string, salt: string, hash: string) {
  const a = Buffer.from(crypto.scryptSync(pw, salt, 64).toString('hex')), b = Buffer.from(hash)
  return a.length === b.length && crypto.timingSafeEqual(a, b)
}
const b64 = (s: string) => Buffer.from(s).toString('base64url')
const mac = (body: string, secret: string) => crypto.createHmac('sha256', secret).update(body).digest('base64url')
export const signToken = (sub: string, secret: string, ttlMs = 7 * 864e5) => { const body = b64(JSON.stringify({ sub, exp: Date.now() + ttlMs })); return `${body}.${mac(body, secret)}` }
export function verifyToken(token: string, secret: string): { sub: string } | null {
  const [body, sig] = token.split('.'); if (!body || !sig) return null
  const want = Buffer.from(mac(body, secret)), got = Buffer.from(sig)
  if (want.length !== got.length || !crypto.timingSafeEqual(want, got)) return null
  try { const p = JSON.parse(Buffer.from(body, 'base64url').toString()); return typeof p.sub === 'string' && p.exp > Date.now() ? { sub: p.sub } : null } catch { return null }
}
