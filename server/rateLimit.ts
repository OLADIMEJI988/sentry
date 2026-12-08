/** Sliding-window attempt counter, kept in memory (one server process, like the rest of the API's working state). */
export class AttemptLimiter {
  private hits = new Map<string, number[]>()
  constructor(private max: number, private windowMs: number, private now: () => number = Date.now) {}
  private live(key: string) {
    const t = this.now() - this.windowMs, kept = (this.hits.get(key) ?? []).filter(x => x > t)
    if (kept.length) this.hits.set(key, kept); else this.hits.delete(key)
    return kept
  }
  /** True once `max` attempts were recorded inside the window. */
  blocked(key: string) { return this.live(key).length >= this.max }
  hit(key: string) {
    if (this.hits.size > 10_000) for (const k of [...this.hits.keys()]) this.live(k) // sweep stale keys so the map cannot grow without bound
    this.hits.set(key, [...this.live(key), this.now()])
  }
  clear(key: string) { this.hits.delete(key) }
}
