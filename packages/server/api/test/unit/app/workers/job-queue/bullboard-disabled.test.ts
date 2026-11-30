import { FastifyInstance } from 'fastify'
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('../../../../../src/app/flows/flow-run/flow-runs-queue', () => ({
    runsMetadataQueue: vi.fn(),
}))

vi.mock('../../../../../src/app/helper/system-jobs/system-job', () => ({
    systemJobsQueue: {},
}))

vi.mock('../../../../../src/app/workers/job-queue/job-queue', () => ({
    jobQueue: vi.fn(),
}))

import { setupBullMQBoard } from '../../../../../src/app/workers/job-queue/bullboard'

const ENV_NAMES = ['AP_QUEUE_UI_ENABLED', 'AP_QUEUE_UI_USERNAME', 'AP_QUEUE_UI_PASSWORD']
const original = ENV_NAMES.map((name) => ({ name, value: process.env[name] }))

function setEnv(values: Record<string, string | undefined>): void {
    for (const name of ENV_NAMES) {
        const value = values[name]
        if (value === undefined) {
            delete process.env[name]
        }
        else {
            process.env[name] = value
        }
    }
}

function buildApp(): { app: FastifyInstance, register: ReturnType<typeof vi.fn>, addHook: ReturnType<typeof vi.fn> } {
    const register = vi.fn()
    const addHook = vi.fn()
    const app = { log: { info: vi.fn() }, register, addHook } as unknown as FastifyInstance
    return { app, register, addHook }
}

describe('setupBullMQBoard without both credentials', () => {
    afterEach(() => {
        setEnv(Object.fromEntries(original.map(({ name, value }) => [name, value])))
    })

    it.each([
        { title: 'neither credential', env: {} },
        { title: 'only a username', env: { AP_QUEUE_UI_USERNAME: 'admin' } },
        { title: 'only a password', env: { AP_QUEUE_UI_PASSWORD: 'secret' } },
        { title: 'the retired AP_QUEUE_UI_ENABLED=true and no credentials', env: { AP_QUEUE_UI_ENABLED: 'true' } },
        { title: 'the retired AP_QUEUE_UI_ENABLED=true and only a username', env: { AP_QUEUE_UI_ENABLED: 'true', AP_QUEUE_UI_USERNAME: 'admin' } },
    ])('starts without serving the queue UI with $title', async ({ env }) => {
        setEnv(env)
        const { app, register, addHook } = buildApp()

        await expect(setupBullMQBoard(app)).resolves.toBeUndefined()

        expect(register).not.toHaveBeenCalled()
        expect(addHook).not.toHaveBeenCalled()
    })
})
