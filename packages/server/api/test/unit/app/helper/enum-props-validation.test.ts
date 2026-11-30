import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('../../../../src/app/file/s3-helper', () => ({
    s3Helper: vi.fn(),
}))

import { validateEnumPropsOnStartup } from '../../../../src/app/helper/system-validator'

const NAMES = ['AP_EXECUTION_MODE', 'AP_DB_TYPE', 'AP_REDIS_TYPE']
const original = NAMES.map((name) => ({ name, value: process.env[name] }))

function setEnv({ name, value }: { name: string, value: string | undefined }): void {
    if (value === undefined) {
        delete process.env[name]
        return
    }
    process.env[name] = value
}

describe('validateEnumPropsOnStartup', () => {
    afterEach(() => {
        original.forEach(setEnv)
    })

    it('accepts valid values', () => {
        setEnv({ name: 'AP_EXECUTION_MODE', value: 'SANDBOX_PROCESS' })
        setEnv({ name: 'AP_DB_TYPE', value: 'PGLITE' })
        setEnv({ name: 'AP_REDIS_TYPE', value: 'MEMORY' })
        expect(() => validateEnumPropsOnStartup()).not.toThrow()
    })

    it('accepts unset values, which use the defaults', () => {
        NAMES.forEach((name) => setEnv({ name, value: undefined }))
        expect(() => validateEnumPropsOnStartup()).not.toThrow()
    })

    it('refuses the retired AP_EXECUTION_MODE=SANDBOXED', () => {
        setEnv({ name: 'AP_EXECUTION_MODE', value: 'SANDBOXED' })
        expect(() => validateEnumPropsOnStartup()).toThrow('AP_EXECUTION_MODE=SANDBOXED')
    })

    it('refuses the retired AP_DB_TYPE=SQLITE3', () => {
        setEnv({ name: 'AP_DB_TYPE', value: 'SQLITE3' })
        expect(() => validateEnumPropsOnStartup()).toThrow('AP_DB_TYPE=SQLITE3')
    })

    it('refuses an unknown AP_REDIS_TYPE', () => {
        setEnv({ name: 'AP_REDIS_TYPE', value: 'CLUSTER' })
        expect(() => validateEnumPropsOnStartup()).toThrow('AP_REDIS_TYPE=CLUSTER')
    })
})
