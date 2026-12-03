import { afterEach, describe, expect, it, vi } from 'vitest'
import { system, validateWorkerEnv, WorkerSystemProp } from '../../src/lib/config/configs'

describe('validateWorkerEnv', () => {
    afterEach(() => {
        vi.unstubAllEnvs()
    })

    it('passes when the worker variables are valid', () => {
        vi.stubEnv('AP_WORKER_CONCURRENCY', '5')
        vi.stubEnv('AP_REUSE_SANDBOX', 'true')
        vi.stubEnv('AP_LOG_LEVEL', 'debug')

        expect(() => validateWorkerEnv()).not.toThrow()
    })

    it.each([
        ['AP_WORKER_CONCURRENCY', '0'],
        ['AP_WORKER_CONCURRENCY', 'five'],
        ['AP_REUSE_SANDBOX', 'TRUE'],
        ['AP_LOG_PRETTY', 'true '],
        ['AP_PROJECT_WORKER', 'yes'],
        ['AP_EXECUTION_MODE', 'SANDBOX'],
        ['AP_CONTAINER_TYPE', 'worker'],
        ['AP_LOG_LEVEL', 'verbose'],
        ['AP_PORT', '70000'],
        ['AP_WORKER_GROUP_SCOPE', 'TEAM'],
    ])('refuses to start when %s is %s, and names the variable', (name, value) => {
        vi.stubEnv(name, value)

        expect(() => validateWorkerEnv()).toThrow(name)
    })

    it('treats an empty value as not set, for validation and for the reader', () => {
        vi.stubEnv('AP_WORKER_CONCURRENCY', '')

        expect(() => validateWorkerEnv()).not.toThrow()
        expect(system.get(WorkerSystemProp.WORKER_CONCURRENCY)).toBe('5')
    })

    it('still accepts the retired SANDBOXED execution mode', () => {
        vi.stubEnv('AP_EXECUTION_MODE', 'SANDBOXED')

        expect(() => validateWorkerEnv()).not.toThrow()
    })
})
