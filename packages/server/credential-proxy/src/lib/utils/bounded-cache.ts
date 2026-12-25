import { isNil } from '@activepieces/core-utils'

export function boundedCache<T>({ maxEntries }: { maxEntries: number }): BoundedCache<T> {
    const entries = new Map<string, CacheEntry<T>>()
    return {
        get(key) {
            const entry = entries.get(key)
            if (isNil(entry)) {
                return undefined
            }
            entries.delete(key)
            if (entry.expiresAt <= Date.now()) {
                return undefined
            }
            entries.set(key, entry)
            return entry.value
        },
        set({ key, value, ttlMs }) {
            entries.delete(key)
            entries.set(key, { value, expiresAt: Date.now() + ttlMs })
            const oldest = entries.keys().next()
            if (entries.size > maxEntries && !oldest.done) {
                entries.delete(oldest.value)
            }
        },
        delete(key) {
            entries.delete(key)
        },
    }
}

export type BoundedCache<T> = {
    get(key: string): T | undefined
    set(params: { key: string, value: T, ttlMs: number }): void
    delete(key: string): void
}

type CacheEntry<T> = {
    value: T
    expiresAt: number
}
