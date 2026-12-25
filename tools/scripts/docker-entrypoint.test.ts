import { spawn } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'bun:test'

const ENTRYPOINT = resolve(import.meta.dir, '../../docker-entrypoint.sh')
const WORKER_DRAIN_MS = 1_500

let root: string
let eventsFile: string

beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'ap-entrypoint-'))
    eventsFile = join(root, 'events.log')
    writeFileSync(eventsFile, '')
})

afterEach(() => {
    rmSync(root, { recursive: true, force: true })
})

describe('docker-entrypoint.sh in WORKER_AND_APP', () => {
    it('stops the worker first and keeps the app up until the worker has drained', async () => {
        writeStub({ name: 'app', exitDelayMs: 0 })
        writeStub({ name: 'worker', exitDelayMs: WORKER_DRAIN_MS })
        const container = startEntrypoint({ containerType: 'WORKER_AND_APP' })
        await waitForEvents(['app ready', 'worker ready'])

        container.kill('SIGTERM')
        const exitCode = await container.exited

        expect(exitCode).toBe(0)
        expect(eventNames()).toEqual(['worker TERM', 'worker exit', 'app TERM', 'app exit'])
        const at = eventTimes()
        expect(at['app TERM'] - at['worker TERM']).toBeGreaterThanOrEqual(WORKER_DRAIN_MS - 100)
    }, 15_000)

    it('still stops the app and exits non-zero when the worker dies on its own', async () => {
        writeStub({ name: 'app', exitDelayMs: 0 })
        writeStub({ name: 'worker', exitDelayMs: 0, crashWhenFileExists: crashFile() })
        const container = startEntrypoint({ containerType: 'WORKER_AND_APP' })
        await waitForEvents(['app ready', 'worker ready'])

        writeFileSync(crashFile(), '')
        const exitCode = await container.exited

        expect(exitCode).toBe(1)
        await waitForEvents(['app TERM'])
    }, 15_000)

    it('generates and persists JWT_SECRET and AP_WORKER_TOKEN in MEMORY mode when both are unset', async () => {
        const configDir = join(root, 'config')
        writeJwtStub()
        writeEnvCapturingStubs()
        const container = startEntrypoint({
            containerType: 'WORKER_AND_APP',
            extraEnv: { AP_REDIS_TYPE: 'MEMORY', AP_CONFIG_PATH: configDir },
        })
        await waitForEvents(['app ready', 'worker ready'])

        container.kill('SIGTERM')
        const exitCode = await container.exited

        expect(exitCode).toBe(0)
        const settings = JSON.parse(readFileSync(join(configDir, 'settings.json'), 'utf8'))
        expect(typeof settings.JWT_SECRET).toBe('string')
        expect(settings.JWT_SECRET.length).toBeGreaterThan(0)
        const appEnv = JSON.parse(readFileSync(join(root, 'app-env.json'), 'utf8'))
        const workerEnv = JSON.parse(readFileSync(join(root, 'worker-env.json'), 'utf8'))
        expect(appEnv.AP_JWT_SECRET).toBe(settings.JWT_SECRET)
        expect(workerEnv.AP_JWT_SECRET).toBe(settings.JWT_SECRET)
        expect(workerEnv.AP_WORKER_TOKEN).toBe(`signed:${settings.JWT_SECRET}`)
    }, 15_000)

    it('reuses an existing JWT_SECRET from settings.json without overwriting other keys', async () => {
        const configDir = join(root, 'config')
        mkdirSync(configDir, { recursive: true })
        writeFileSync(
            join(configDir, 'settings.json'),
            JSON.stringify({ JWT_SECRET: 'existing-secret', ENCRYPTION_KEY: 'keep-me' }),
        )
        writeJwtStub()
        writeEnvCapturingStubs()
        const container = startEntrypoint({
            containerType: 'WORKER_AND_APP',
            extraEnv: { AP_REDIS_TYPE: 'MEMORY', AP_CONFIG_PATH: configDir },
        })
        await waitForEvents(['app ready', 'worker ready'])

        container.kill('SIGTERM')
        const exitCode = await container.exited

        expect(exitCode).toBe(0)
        const settings = JSON.parse(readFileSync(join(configDir, 'settings.json'), 'utf8'))
        expect(settings).toEqual({ JWT_SECRET: 'existing-secret', ENCRYPTION_KEY: 'keep-me' })
        const workerEnv = JSON.parse(readFileSync(join(root, 'worker-env.json'), 'utf8'))
        expect(workerEnv.AP_WORKER_TOKEN).toBe('signed:existing-secret')
    }, 15_000)
})

function writeStub({ name, exitDelayMs, crashWhenFileExists }: { name: 'app' | 'worker', exitDelayMs: number, crashWhenFileExists?: string }): void {
    const dir = join(root, 'packages/server', name === 'app' ? 'api' : 'worker', 'dist/src')
    mkdirSync(dir, { recursive: true })
    const log = `(event) => require('fs').appendFileSync(${JSON.stringify(eventsFile)}, ${JSON.stringify(name)} + ' ' + event + ' ' + Date.now() + '\\n')`
    writeFileSync(join(dir, 'bootstrap.js'), `
const log = ${log}
const crashFile = ${JSON.stringify(crashWhenFileExists ?? null)}
process.on('SIGTERM', () => {
    log('TERM')
    setTimeout(() => { log('exit'); process.exit(0) }, ${exitDelayMs})
})
setInterval(() => {
    if (crashFile && require('fs').existsSync(crashFile)) process.exit(3)
}, 50)
log('ready')
`)
}

function writeJwtStub(): void {
    const jwtDir = join(root, 'node_modules/jsonwebtoken')
    mkdirSync(jwtDir, { recursive: true })
    writeFileSync(
        join(jwtDir, 'index.js'),
        `module.exports = { sign: (_payload, secret) => 'signed:' + secret }\n`,
    )
}

function writeEnvCapturingStubs(): void {
    for (const name of ['app', 'worker'] as const) {
        const dir = join(root, 'packages/server', name === 'app' ? 'api' : 'worker', 'dist/src')
        mkdirSync(dir, { recursive: true })
        const envFile = join(root, `${name}-env.json`)
        writeFileSync(join(dir, 'bootstrap.js'), `
const fs = require('fs')
fs.writeFileSync(${JSON.stringify(envFile)}, JSON.stringify({
    AP_JWT_SECRET: process.env.AP_JWT_SECRET || null,
    AP_WORKER_TOKEN: process.env.AP_WORKER_TOKEN || null,
}))
process.on('SIGTERM', () => {
    fs.appendFileSync(${JSON.stringify(eventsFile)}, ${JSON.stringify(name)} + ' TERM\\n')
    process.exit(0)
})
fs.appendFileSync(${JSON.stringify(eventsFile)}, ${JSON.stringify(name)} + ' ready\\n')
setInterval(() => {}, 1000)
`)
    }
}

function crashFile(): string {
    return join(root, 'crash-worker')
}

function startEntrypoint({ containerType, extraEnv = {} }: { containerType: string, extraEnv?: Record<string, string> }): { kill: (signal: NodeJS.Signals) => void, exited: Promise<number | null> } {
    const child = spawn('sh', [ENTRYPOINT], {
        cwd: root,
        env: { PATH: process.env.PATH, AP_CONTAINER_TYPE: containerType, ...extraEnv },
        stdio: 'ignore',
    })
    const exited = new Promise<number | null>((done) => child.on('exit', (code) => done(code)))
    return { kill: (signal) => child.kill(signal), exited }
}

async function waitForEvents(expected: string[]): Promise<void> {
    const deadline = Date.now() + 10_000
    while (Date.now() < deadline) {
        const seen = allEvents()
        if (expected.every((event) => seen.includes(event))) {
            return
        }
        await new Promise((done) => setTimeout(done, 50))
    }
    throw new Error(`timed out waiting for ${expected.join(', ')}; saw ${allEvents().join(', ')}`)
}

function eventLines(): string[][] {
    return readFileSync(eventsFile, 'utf8').split('\n').filter(Boolean).map((line) => line.split(' '))
}

function allEvents(): string[] {
    return eventLines().map(([name, event]) => `${name} ${event}`)
}

function eventNames(): string[] {
    return allEvents().filter((event) => !event.endsWith(' ready'))
}

function eventTimes(): Record<string, number> {
    return Object.fromEntries(eventLines().map(([name, event, at]) => [`${name} ${event}`, Number(at)]))
}
