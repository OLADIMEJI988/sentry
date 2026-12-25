import { afterEach, describe, expect, it, vi } from 'vitest'
import { api, OFFLINE_MESSAGE, UNREACHABLE_MESSAGE } from './api/client'

afterEach(() => vi.unstubAllGlobals())
const failing = (online: boolean) => {
  vi.stubGlobal('navigator', { onLine: online })
  vi.stubGlobal('fetch', () => Promise.reject(new TypeError('Failed to fetch')))
}
const answering = (status: number, body: string) => vi.stubGlobal('fetch', () => Promise.resolve(new Response(body, { status })))
const call = () => api('PUT', '/plan', { plan: 'pro' })

describe('connection error messages', () => {
  it('offline', async () => { failing(false); await expect(call()).rejects.toMatchObject({ message: OFFLINE_MESSAGE, status: 0 }) })
  it('online but unreachable', async () => { failing(true); await expect(call()).rejects.toMatchObject({ message: UNREACHABLE_MESSAGE, status: 0 }) })
  it('gateway error', async () => { answering(502, '<html>Bad gateway</html>'); await expect(call()).rejects.toMatchObject({ message: UNREACHABLE_MESSAGE, status: 502 }) })
  it('keeps the server’s own messages', async () => { answering(409, '{"error":"Remove members first"}'); await expect(call()).rejects.toMatchObject({ message: 'Remove members first', status: 409 }) })
})
