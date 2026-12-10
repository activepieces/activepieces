import { StoreScope } from '@activepieces/pieces-framework'
import { StorageError, StorageInvalidKeyError, StorageLimitError, STORE_KEY_MAX_LENGTH, STORE_VALUE_MAX_SIZE } from '@activepieces/shared'
import { createContextStore, createInMemoryStore } from '../../src/lib/piece-context/store'

const STORE_PARAMS = {
    apiUrl: 'http://localhost:3000/',
    prefix: 'test_',
    flowId: 'flow-123',
    engineToken: 'test-token',
}

describe('store service', () => {

    beforeEach(() => {
        vi.restoreAllMocks()
    })

    describe('createContextStore get()', () => {
        it('returns value when store entry exists', async () => {
            const storeEntry = { key: 'test_flow_flow-123/myKey', value: { foo: 'bar' } }
            vi.spyOn(global, 'fetch').mockResolvedValue(new Response(
                JSON.stringify(storeEntry),
                { status: 200, headers: { 'Content-Type': 'application/json' } },
            ))

            const store = createContextStore(STORE_PARAMS)
            const result = await store.get('myKey')

            expect(result).toEqual({ foo: 'bar' })
        })

        it('returns null when store entry is not found (404)', async () => {
            vi.spyOn(global, 'fetch').mockResolvedValue(new Response(null, { status: 404 }))

            const store = createContextStore(STORE_PARAMS)
            const result = await store.get('missingKey')

            expect(result).toBeNull()
        })

        it('throws StorageInvalidKeyError for empty key', async () => {
            const store = createContextStore(STORE_PARAMS)
            await expect(store.get('')).rejects.toThrow(StorageInvalidKeyError)
        })

        it('throws StorageError on server 500', async () => {
            vi.spyOn(global, 'fetch').mockResolvedValue(new Response('Internal Server Error', { status: 500 }))

            const store = createContextStore(STORE_PARAMS)
            await expect(store.get('myKey')).rejects.toThrow(StorageError)
        })

        it('throws StorageInvalidKeyError when key exceeds max length', async () => {
            const store = createContextStore(STORE_PARAMS)
            const longKey = 'a'.repeat(STORE_KEY_MAX_LENGTH + 1)
            await expect(store.get(longKey)).rejects.toThrow(StorageInvalidKeyError)
        })
    })

    describe('createContextStore put()', () => {
        it('puts value and returns it', async () => {
            const storeEntry = { key: 'test_flow_flow-123/myKey', value: 'hello' }
            vi.spyOn(global, 'fetch').mockResolvedValue(new Response(
                JSON.stringify(storeEntry),
                { status: 200, headers: { 'Content-Type': 'application/json' } },
            ))

            const store = createContextStore(STORE_PARAMS)
            const result = await store.put('myKey', 'hello')

            expect(result).toBe('hello')
        })

        it('throws StorageLimitError when value exceeds max size (no fetch call)', async () => {
            const fetchSpy = vi.spyOn(global, 'fetch')
            const largeValue = 'x'.repeat(STORE_VALUE_MAX_SIZE + 1)

            const store = createContextStore(STORE_PARAMS)
            await expect(store.put('myKey', largeValue)).rejects.toThrow(StorageLimitError)
            expect(fetchSpy).not.toHaveBeenCalled()
        })

        it('throws StorageLimitError on 413 response', async () => {
            vi.spyOn(global, 'fetch').mockResolvedValue(new Response(null, { status: 413 }))

            const store = createContextStore(STORE_PARAMS)
            await expect(store.put('myKey', 'small value')).rejects.toThrow(StorageLimitError)
        })
    })

    describe('createContextStore delete()', () => {
        it('deletes entry and returns void', async () => {
            vi.spyOn(global, 'fetch').mockResolvedValue(new Response(null, { status: 200 }))

            const store = createContextStore(STORE_PARAMS)
            await expect(store.delete('myKey')).resolves.toBeUndefined()
        })

        it('throws StorageInvalidKeyError for empty key', async () => {
            const store = createContextStore(STORE_PARAMS)
            await expect(store.delete('')).rejects.toThrow(StorageInvalidKeyError)
        })
    })

    describe('key scoping', () => {
        it('FLOW scope prefixes key with flow id', async () => {
            const fetchSpy = vi.spyOn(global, 'fetch').mockResolvedValue(new Response(
                JSON.stringify({ key: 'k', value: null }),
                { status: 200, headers: { 'Content-Type': 'application/json' } },
            ))

            const store = createContextStore(STORE_PARAMS)
            await store.get('myKey', StoreScope.FLOW)

            const calledUrl = fetchSpy.mock.calls[0][0].toString()
            expect(calledUrl).toContain('test_flow_flow-123%2FmyKey')
        })

        it('PROJECT scope prefixes key without flow id', async () => {
            const fetchSpy = vi.spyOn(global, 'fetch').mockResolvedValue(new Response(
                JSON.stringify({ key: 'k', value: null }),
                { status: 200, headers: { 'Content-Type': 'application/json' } },
            ))

            const store = createContextStore(STORE_PARAMS)
            await store.get('myKey', StoreScope.PROJECT)

            const calledUrl = fetchSpy.mock.calls[0][0].toString()
            expect(calledUrl).toContain('test_myKey')
            expect(calledUrl).not.toContain('flow_')
        })

        it('default scope is FLOW', async () => {
            const fetchSpy = vi.spyOn(global, 'fetch').mockResolvedValue(new Response(
                JSON.stringify({ key: 'k', value: null }),
                { status: 200, headers: { 'Content-Type': 'application/json' } },
            ))

            const store = createContextStore(STORE_PARAMS)
            await store.get('myKey')

            const calledUrl = fetchSpy.mock.calls[0][0].toString()
            expect(calledUrl).toContain('flow_flow-123')
        })
    })

    describe('createInMemoryStore', () => {
        it('returns what the same store put, without a fetch call', async () => {
            const fetchSpy = vi.spyOn(global, 'fetch')
            const store = createInMemoryStore({ flowId: 'flow-123' })

            await store.put('myKey', { foo: 'bar' })

            expect(await store.get('myKey')).toEqual({ foo: 'bar' })
            expect(fetchSpy).not.toHaveBeenCalled()
        })

        it('returns null for a missing key and after a delete', async () => {
            const store = createInMemoryStore({ flowId: 'flow-123' })
            expect(await store.get('missingKey')).toBeNull()

            await store.put('myKey', 'hello')
            await store.delete('myKey')

            expect(await store.get('myKey')).toBeNull()
        })

        it('starts empty for every new store', async () => {
            const first = createInMemoryStore({ flowId: 'flow-123' })
            await first.put('myKey', 'hello')

            const second = createInMemoryStore({ flowId: 'flow-123' })

            expect(await second.get('myKey')).toBeNull()
        })

        it('returns a JSON copy, like the API store', async () => {
            const store = createInMemoryStore({ flowId: 'flow-123' })
            const value = { list: ['a'], at: new Date('2026-01-01T00:00:00.000Z'), missing: undefined }

            await store.put('myKey', value)
            value.list.push('b')

            expect(await store.get('myKey')).toEqual({ list: ['a'], at: '2026-01-01T00:00:00.000Z' })
        })

        it('keeps FLOW and PROJECT scope apart', async () => {
            const store = createInMemoryStore({ flowId: 'flow-123' })

            await store.put('myKey', 'flow value', StoreScope.FLOW)
            await store.put('myKey', 'project value', StoreScope.PROJECT)

            expect(await store.get('myKey')).toBe('flow value')
            expect(await store.get('myKey', StoreScope.PROJECT)).toBe('project value')
        })

        it('throws StorageLimitError when value exceeds max size', async () => {
            const store = createInMemoryStore({ flowId: 'flow-123' })
            await expect(store.put('myKey', 'x'.repeat(STORE_VALUE_MAX_SIZE + 1))).rejects.toThrow(StorageLimitError)
        })

        it('throws StorageInvalidKeyError for an empty or too long key', async () => {
            const store = createInMemoryStore({ flowId: 'flow-123' })
            await expect(store.get('')).rejects.toThrow(StorageInvalidKeyError)
            await expect(store.put('a'.repeat(STORE_KEY_MAX_LENGTH + 1), 'v')).rejects.toThrow(StorageInvalidKeyError)
        })

        it('throws StorageInvalidKeyError when the scoped key is longer than the API allows', async () => {
            const store = createInMemoryStore({ flowId: 'flow-123' })
            const longestAllowedKey = 'a'.repeat(STORE_KEY_MAX_LENGTH - 'flow_flow-123/'.length)

            await expect(store.put(longestAllowedKey, 'v')).resolves.toBe('v')
            await expect(store.put(`${longestAllowedKey}a`, 'v')).rejects.toThrow(StorageInvalidKeyError)
        })
    })
})
