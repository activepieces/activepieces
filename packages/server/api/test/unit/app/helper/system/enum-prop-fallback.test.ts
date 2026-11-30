import { afterEach, describe, expect, it } from 'vitest'
import { system } from '../../../../../src/app/helper/system/system'
import { AppSystemProp } from '../../../../../src/app/helper/system/system-props'

const NAMES = ['AP_EXECUTION_MODE', 'AP_DB_TYPE', 'AP_REDIS_TYPE']
const original = NAMES.map((name) => ({ name, value: process.env[name] }))

function setEnv({ name, value }: { name: string, value: string | undefined }): void {
    if (value === undefined) {
        delete process.env[name]
        return
    }
    process.env[name] = value
}

describe('enum-valued env props', () => {
    afterEach(() => {
        original.forEach(setEnv)
    })

    it('falls back to the default execution mode for the retired SANDBOXED value', () => {
        setEnv({ name: 'AP_EXECUTION_MODE', value: 'SANDBOXED' })
        expect(system.get(AppSystemProp.EXECUTION_MODE)).toBe('UNSANDBOXED')
    })

    it('falls back to the default database type for the retired SQLITE3 value', () => {
        setEnv({ name: 'AP_DB_TYPE', value: 'SQLITE3' })
        expect(system.get(AppSystemProp.DB_TYPE)).toBe('POSTGRES')
    })

    it('falls back to the default Redis type for an unknown value', () => {
        setEnv({ name: 'AP_REDIS_TYPE', value: 'CLUSTER' })
        expect(system.get(AppSystemProp.REDIS_TYPE)).toBe('STANDALONE')
    })

    it('keeps a valid value', () => {
        setEnv({ name: 'AP_EXECUTION_MODE', value: 'SANDBOX_PROCESS' })
        setEnv({ name: 'AP_DB_TYPE', value: 'PGLITE' })
        setEnv({ name: 'AP_REDIS_TYPE', value: 'MEMORY' })
        expect(system.get(AppSystemProp.EXECUTION_MODE)).toBe('SANDBOX_PROCESS')
        expect(system.get(AppSystemProp.DB_TYPE)).toBe('PGLITE')
        expect(system.get(AppSystemProp.REDIS_TYPE)).toBe('MEMORY')
    })
})
