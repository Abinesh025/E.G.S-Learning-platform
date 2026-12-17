/**
 * Lightweight Map-backed LRU + TTL Cache with Single-Flight Promise Coalescing.
 * Provides O(1) lookups, bounded memory capacity, and concurrent request deduplication
 * so parallel requests for the same key share a single database round-trip.
 */
class TTLCache {
  constructor({ defaultTtlMs = 60000, maxEntries = 1000 } = {}) {
    this.defaultTtlMs = defaultTtlMs
    this.maxEntries = maxEntries
    this.store = new Map()
    this.inFlight = new Map()
  }

  get(key) {
    const entry = this.store.get(key)
    if (!entry) return undefined

    if (entry.expiresAt <= Date.now()) {
      this.store.delete(key)
      return undefined
    }

    // LRU promotion: move accessed entry to the end of Map in O(1)
    this.store.delete(key)
    this.store.set(key, entry)
    return entry.value
  }

  set(key, value, ttlMs = this.defaultTtlMs) {
    if (this.store.has(key)) {
      this.store.delete(key)
    } else if (this.store.size >= this.maxEntries) {
      // Evict least-recently-used (oldest) key in O(1)
      const oldestKey = this.store.keys().next().value
      if (oldestKey !== undefined) {
        this.store.delete(oldestKey)
      }
    }

    this.store.set(key, {
      value,
      expiresAt: Date.now() + ttlMs,
    })
    return value
  }

  async getOrLoad(key, loader, ttlMs = this.defaultTtlMs) {
    const cached = this.get(key)
    if (cached !== undefined) {
      return cached
    }

    const pending = this.inFlight.get(key)
    if (pending) {
      return pending
    }

    const loadPromise = Promise.resolve()
      .then(loader)
      .then((result) => {
        if (result !== undefined) {
          this.set(key, result, ttlMs)
        }
        return result
      })
      .finally(() => {
        this.inFlight.delete(key)
      })

    this.inFlight.set(key, loadPromise)
    return loadPromise
  }

  delete(key) {
    this.inFlight.delete(key)
    return this.store.delete(key)
  }

  invalidatePrefix(prefix) {
    for (const key of this.store.keys()) {
      if (String(key).startsWith(prefix)) {
        this.store.delete(key)
      }
    }
    for (const key of this.inFlight.keys()) {
      if (String(key).startsWith(prefix)) {
        this.inFlight.delete(key)
      }
    }
  }

  clear() {
    this.store.clear()
    this.inFlight.clear()
  }
}

module.exports = TTLCache
