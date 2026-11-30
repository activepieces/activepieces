import { describe, expect, it } from 'vitest'
import { retiredEnvValues } from '../src/retired-env-values'

describe('retiredEnvValues', () => {
    it('accepts an environment with current values', () => {
        expect(() => retiredEnvValues.assertNoneSet({ env: { AP_EXECUTION_MODE: 'SANDBOX_PROCESS', AP_DB_TYPE: 'PGLITE', AP_REDIS_TYPE: 'MEMORY' } })).not.toThrow()
    })

    it('rejects AP_EXECUTION_MODE=SANDBOXED and names the replacement', () => {
        expect(() => retiredEnvValues.assertNoneSet({ env: { AP_EXECUTION_MODE: 'SANDBOXED' } })).toThrow('AP_EXECUTION_MODE=SANDBOX_PROCESS')
    })

    it('rejects AP_DB_TYPE=SQLITE3 and names the replacement', () => {
        expect(() => retiredEnvValues.assertNoneSet({ env: { AP_DB_TYPE: 'SQLITE3' } })).toThrow('AP_DB_TYPE=PGLITE')
    })

    it('rejects AP_QUEUE_MODE=MEMORY when AP_REDIS_TYPE is not MEMORY', () => {
        expect(() => retiredEnvValues.assertNoneSet({ env: { AP_QUEUE_MODE: 'MEMORY' } })).toThrow('AP_REDIS_TYPE=MEMORY')
    })

    it('ignores a leftover AP_QUEUE_MODE=MEMORY when AP_REDIS_TYPE is already MEMORY', () => {
        expect(retiredEnvValues.find({ env: { AP_QUEUE_MODE: 'MEMORY', AP_REDIS_TYPE: 'MEMORY' } })).toEqual([])
    })

    it('ignores AP_QUEUE_MODE=REDIS, which never had an effect', () => {
        expect(retiredEnvValues.find({ env: { AP_QUEUE_MODE: 'REDIS' } })).toEqual([])
    })

    it('reports every retired value at once', () => {
        expect(retiredEnvValues.find({ env: { AP_EXECUTION_MODE: 'SANDBOXED', AP_DB_TYPE: 'SQLITE3' } })).toHaveLength(2)
    })
})
