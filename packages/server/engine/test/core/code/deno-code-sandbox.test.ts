import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, readdir, realpath, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

// Resolve the deno binary shipped by the `deno` npm devDependency so the test
// does not depend on a system-wide install / PATH.
process.env.AP_DENO_PATH = path.join(path.dirname(require.resolve('deno/bin.cjs')), 'deno')

let flowDir: string
let stepDir: string
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let denoModule: any
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let denoCodeSandbox: any
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let coreDeno: any

beforeAll(async () => {
    // Dynamic import so AP_DENO_PATH is set before the module reads it.
    denoModule = await import('../../../src/lib/core/code/deno-code-sandbox')
    coreDeno = (await import('@activepieces/core-utils')).deno
    // The boundary suite asserts the locked profile (the code-only modes) — an
    // empty permission set, so beyond the step-dir read grant every syscall
    // (fs/net/env/run) is denied.
    denoCodeSandbox = denoModule.denoCodeSandbox({ permissions: [], codeStepMemoryLimitMb: 128 })
    flowDir = await mkdtemp(path.join(tmpdir(), 'ap-deno-test-'))
    stepDir = path.join(flowDir, 'step')
    await mkdir(stepDir)
})

afterAll(async () => {
    if (flowDir) {
        await rm(flowDir, { recursive: true, force: true })
    }
})

async function runModule(source: string, inputs: Record<string, unknown> = {}): Promise<unknown> {
    const codeFilePath = path.join(stepDir, 'index.ts')
    await writeFile(codeFilePath, source)
    return denoCodeSandbox.runCodeModule({ codeFilePath, inputs })
}

const PERMISSION_DENIED = /NotCapable|PermissionDenied/

async function expectRejection(run: Promise<unknown>, pattern: RegExp): Promise<void> {
    const thrown = await run.then(() => null, (error: Error) => error)
    expect(thrown).toBeInstanceOf(Error)
    expect(String(thrown)).toMatch(pattern)
}

async function withEnv(overrides: Record<string, string | undefined>, fn: () => Promise<void>): Promise<void> {
    const originals: Record<string, string | undefined> = {}
    for (const key of Object.keys(overrides)) {
        originals[key] = process.env[key]
    }
    try {
        for (const [key, value] of Object.entries(overrides)) {
            if (value === undefined) {
                delete process.env[key]
            }
            else {
                process.env[key] = value
            }
        }
        await fn()
    }
    finally {
        for (const [key, value] of Object.entries(originals)) {
            if (value === undefined) {
                delete process.env[key]
            }
            else {
                process.env[key] = value
            }
        }
    }
}

describe('denoCodeSandbox permission boundary', () => {
    describe('blocks unpermitted operations', () => {
        it('rejects outbound network access', async () => {
            await expectRejection(runModule(`export const code = async () => (await fetch('https://example.com')).status`), PERMISSION_DENIED)
        })

        it('rejects reading a file outside the step directory', async () => {
            await expectRejection(runModule(`export const code = async () => Deno.readTextFile('/etc/hosts')`), PERMISSION_DENIED)
        })

        it('rejects reading environment variables', async () => {
            await expectRejection(runModule(`export const code = async () => Deno.env.toObject()`), PERMISSION_DENIED)
        })

        it('reuses one warm DENO_DIR next to the step dir across runs and keeps it afterwards, in SANDBOX_CODE_ONLY and UNSANDBOXED modes', async () => {
            for (const mode of ['SANDBOX_CODE_ONLY', 'UNSANDBOXED']) {
                await withEnv({ AP_EXECUTION_MODE: mode, AP_DENO_CACHE_MOUNTED: undefined }, async () => {
                    const envSandbox = denoModule.denoCodeSandbox({ permissions: [denoModule.DenoPermission.ENV], codeStepMemoryLimitMb: 128 })
                    const codeFilePath = path.join(stepDir, 'index.ts')
                    await writeFile(codeFilePath, 'export const code = async () => Deno.env.get(\'DENO_DIR\')')

                    const firstDir = await envSandbox.runCodeModule({ codeFilePath, inputs: {} })
                    const secondDir = await envSandbox.runCodeModule({ codeFilePath, inputs: {} })

                    expect(firstDir).toBe(secondDir)
                    expect(firstDir).toBe(path.join(path.dirname(await realpath(stepDir)), '.deno-cache'))
                    expect(existsSync(firstDir)).toBe(true)
                })
            }
        })

        it('reuses the same warm DENO_DIR in SANDBOX_PROCESS and SANDBOX_CODE_AND_PROCESS only once the sandbox layer confirms the cache mount is writable (AP_DENO_CACHE_MOUNTED)', async () => {
            for (const mode of ['SANDBOX_PROCESS', 'SANDBOX_CODE_AND_PROCESS']) {
                await withEnv({ AP_EXECUTION_MODE: mode, AP_DENO_CACHE_MOUNTED: 'true' }, async () => {
                    const envSandbox = denoModule.denoCodeSandbox({ permissions: [denoModule.DenoPermission.ENV], codeStepMemoryLimitMb: 128 })
                    const codeFilePath = path.join(stepDir, 'index.ts')
                    await writeFile(codeFilePath, 'export const code = async () => Deno.env.get(\'DENO_DIR\')')

                    const firstDir = await envSandbox.runCodeModule({ codeFilePath, inputs: {} })
                    const secondDir = await envSandbox.runCodeModule({ codeFilePath, inputs: {} })

                    expect(firstDir).toBe(secondDir)
                    expect(firstDir).toBe(path.join(path.dirname(await realpath(stepDir)), '.deno-cache'))
                    expect(existsSync(firstDir)).toBe(true)
                })
            }
        })

        it('creates the mounted cache tree world-writable so every box UID can add its own entries', async () => {
            const previousUmask = process.umask(0o022)
            try {
                const freshFlowDir = await mkdtemp(path.join(tmpdir(), 'ap-deno-umask-'))
                const freshStepDir = path.join(freshFlowDir, 'step')
                await mkdir(freshStepDir)
                try {
                    await withEnv({ AP_EXECUTION_MODE: 'SANDBOX_PROCESS', AP_DENO_CACHE_MOUNTED: 'true' }, async () => {
                        const envSandbox = denoModule.denoCodeSandbox({ permissions: [denoModule.DenoPermission.ENV], codeStepMemoryLimitMb: 128 })
                        const codeFilePath = path.join(freshStepDir, 'index.ts')
                        await writeFile(codeFilePath, 'export const code = async () => Deno.env.get(\'DENO_DIR\')')
                        const denoDir = await envSandbox.runCodeModule({ codeFilePath, inputs: {} })

                        const genDir = await stat(path.join(denoDir, 'gen'))
                        expect(genDir.mode & 0o777).toBe(0o777)
                    })
                }
                finally {
                    await rm(freshFlowDir, { recursive: true, force: true })
                }
            }
            finally {
                process.umask(previousUmask)
            }
        })

        it('falls back to a fresh, removed-after-run DENO_DIR in SANDBOX_PROCESS, SANDBOX_CODE_AND_PROCESS and no mode set, when the sandbox layer has not mounted a writable cache (reusable sandbox)', async () => {
            for (const mode of ['SANDBOX_PROCESS', 'SANDBOX_CODE_AND_PROCESS', undefined]) {
                await withEnv({ AP_EXECUTION_MODE: mode, AP_DENO_CACHE_MOUNTED: undefined }, async () => {
                    const envSandbox = denoModule.denoCodeSandbox({ permissions: [denoModule.DenoPermission.ENV], codeStepMemoryLimitMb: 128 })
                    const codeFilePath = path.join(stepDir, 'index.ts')
                    await writeFile(codeFilePath, 'export const code = async () => Deno.env.get(\'DENO_DIR\')')

                    const firstDir = await envSandbox.runCodeModule({ codeFilePath, inputs: {} })
                    const secondDir = await envSandbox.runCodeModule({ codeFilePath, inputs: {} })

                    expect(firstDir).not.toBe(secondDir)
                    expect(path.dirname(firstDir)).toBe(tmpdir())
                    await expect.poll(() => existsSync(firstDir), { timeout: 5000 }).toBe(false)
                    await expect.poll(() => existsSync(secondDir), { timeout: 5000 }).toBe(false)
                })
            }
        })

        it('with the ENV permission exposes only PATH and TMPDIR, never the engine env', async () => {
            const envSandbox = denoModule.denoCodeSandbox({ permissions: [denoModule.DenoPermission.ENV], codeStepMemoryLimitMb: 128 })
            const codeFilePath = path.join(stepDir, 'index.ts')
            await writeFile(codeFilePath, `export const code = async () => ({ keys: Object.keys(Deno.env.toObject()).sort(), missing: process.env.AP_EXECUTION_MODE ?? null })`)
            const result = await envSandbox.runCodeModule({ codeFilePath, inputs: {} })
            expect(result).toEqual({ keys: ['DENO_DIR', 'PATH', 'TMPDIR'], missing: null })
        })

        it('forwards exactly the vars listed in AP_SANDBOX_PROPAGATED_ENV_VARS when ENV is granted, and none without it', async () => {
            try {
                process.env.AP_SANDBOX_PROPAGATED_ENV_VARS = 'MY_PROPAGATED_SECRET,MY_MISSING_VAR'
                process.env.MY_PROPAGATED_SECRET = 'propagated-value'
                process.env.MY_UNLISTED_SECRET = 'must-not-leak'
                const codeFilePath = path.join(stepDir, 'index.ts')
                await writeFile(codeFilePath, `export const code = async () => ({ secret: process.env.MY_PROPAGATED_SECRET ?? null, unlisted: process.env.MY_UNLISTED_SECRET ?? null, keys: Object.keys(Deno.env.toObject()).sort() })`)

                const envSandbox = denoModule.denoCodeSandbox({ permissions: [denoModule.DenoPermission.ENV], codeStepMemoryLimitMb: 128 })
                const result = await envSandbox.runCodeModule({ codeFilePath, inputs: {} })
                expect(result).toEqual({ secret: 'propagated-value', unlisted: null, keys: ['DENO_DIR', 'MY_PROPAGATED_SECRET', 'PATH', 'TMPDIR'] })

                await writeFile(codeFilePath, `export const code = async () => { try { Deno.env.toObject(); return 'readable' } catch { return 'blocked' } }`)
                const lockedResult = await denoCodeSandbox.runCodeModule({ codeFilePath, inputs: {} })
                expect(lockedResult).toBe('blocked')
            }
            finally {
                delete process.env.AP_SANDBOX_PROPAGATED_ENV_VARS
                delete process.env.MY_PROPAGATED_SECRET
                delete process.env.MY_UNLISTED_SECRET
            }
        })

        it('rejects the symlink escape (link inside dir -> outside, read through it)', async () => {
            await expectRejection(runModule(`export const code = async () => {
                await Deno.symlink('/etc/passwd', './escape')
                return Deno.readTextFile('./escape')
            }`), PERMISSION_DENIED)
        })

        it('rejects spawning a subprocess', async () => {
            await expectRejection(runModule(`export const code = async () => {
                const out = await new Deno.Command('sh', { args: ['-c', 'id'] }).output()
                return new TextDecoder().decode(out.stdout)
            }`), PERMISSION_DENIED)
        })

        it('rejects writing outside the step directory', async () => {
            await expectRejection(runModule(`export const code = async () => Deno.writeTextFile('/tmp/ap-pwned.txt', 'hi')`), PERMISSION_DENIED)
        })

        it('rejects writing inside the step directory (locked profile grants no write)', async () => {
            await expectRejection(runModule(`export const code = async () => Deno.writeTextFile('./data.json', 'x')`), PERMISSION_DENIED)
        })

        it('rejects path traversal out of the step directory', async () => {
            await expectRejection(runModule(`export const code = async () => Deno.readTextFile('../../../../etc/hosts')`), PERMISSION_DENIED)
        })

        it('rejects a static module import of a file outside the step directory', async () => {
            await expectRejection(runModule(`import hosts from 'file:///etc/hosts' with { type: 'text' };\nawait 0;\nexport const code = async () => hosts`), /Requires read access/)
        })

        it('rejects a static module import of a file outside the step directory on the async-module retry path', async () => {
            await writeFile(path.join(stepDir, 'index.ts'), `import hosts from 'file:///etc/hosts' with { type: 'text' };\nexport const code = async () => hosts`)
            const codeFilePath = path.join(stepDir, 'index.cjs')
            await writeFile(codeFilePath, `const error = new Error('async'); error.code = 'ERR_REQUIRE_ASYNC_MODULE'; throw error;\nexports.code = async () => 1`)
            await expectRejection(denoCodeSandbox.runCodeModule({ codeFilePath, inputs: {} }), /Requires read access/)
            await rm(codeFilePath, { force: true })
        })
    })

    describe('allows permitted operations', () => {
        it('runs pure compute over inputs', async () => {
            const result = await runModule(`export const code = async (inputs) => ({ doubled: inputs.n * 2 })`, { n: 21 })
            expect(result).toEqual({ doubled: 42 })
        })

        it('reads files inside its own step directory (needed for module loading)', async () => {
            await writeFile(path.join(stepDir, 'data.txt'), 'step-local')
            const result = await runModule(`export const code = async () => Deno.readTextFile('./data.txt')`)
            expect(result).toBe('step-local')
        })

        it('statically imports a file inside its own step directory', async () => {
            await writeFile(path.join(stepDir, 'local.txt'), 'step-local-import')
            const result = await runModule(`import local from './local.txt' with { type: 'text' };\nexport const code = async () => local`)
            expect(result).toBe('step-local-import')
        })

        it('surfaces user thrown errors', async () => {
            await expectRejection(runModule(`export const code = async () => { throw new Error('boom') }`), /boom/)
        })
    })

    describe('classifies a truncated result line', () => {
        it('cannot be truncated by a step overriding console.log, because emit is bound before the step loads', async () => {
            const result = await runModule(`
                console.log = () => { Deno.exit(7); };
                export const code = async () => ({ some: 'value' })
            `)
            expect(result).toEqual({ some: 'value' })
        })

        it('reports the exit code and signal when the process dies while writing its result', async () => {
            await expectRejection(coreDeno.run({
                body: 'log(marker + \'{"success":true\'); Deno.exit(7);',
                permissions: [],
            }), /exited with code 7 and signal null while writing its result/)
        })

        it('keeps the malformed-result error for an unparseable line after a clean exit', async () => {
            await expectRejection(coreDeno.run({
                body: 'log(marker + \'{"success":true\'); Deno.exit(0);',
                permissions: [],
            }), /returned a malformed result/)
        })
    })

    describe('cleans up the inputs file', () => {
        it('removes it when deno cannot be spawned', async () => {
            const isolatedTmp = await mkdtemp(path.join(tmpdir(), 'ap-deno-leak-'))
            await withEnv({ TMPDIR: isolatedTmp, AP_DENO_PATH: undefined }, async () => {
                await expectRejection(coreDeno.run({ body: 'const result = 1;', data: { a: 1 }, permissions: [] }), /AP_DENO_PATH is not set/)
            })
            expect(await readdir(isolatedTmp)).toEqual([])
            await rm(isolatedTmp, { recursive: true, force: true })
        })

        it('removes it when the inputs cannot be serialized', async () => {
            const isolatedTmp = await mkdtemp(path.join(tmpdir(), 'ap-deno-leak-'))
            await withEnv({ TMPDIR: isolatedTmp }, async () => {
                await expectRejection(coreDeno.run({ body: 'const result = 1;', data: { big: 1n }, permissions: [] }), /BigInt/)
            })
            expect(await readdir(isolatedTmp)).toEqual([])
            await rm(isolatedTmp, { recursive: true, force: true })
        })
    })

    describe('runs TypeScript natively', () => {
        it('type-strips TS syntax without a compile step', async () => {
            const result = await runModule(`
                type Point = { x: number, y: number }
                const scale = (p: Point, f: number): Point => ({ x: p.x * f, y: p.y * f })
                export const code = async (inputs: { f: number }) => scale({ x: 1, y: 2 }, inputs.f)
            `, { f: 3 })
            expect(result).toEqual({ x: 3, y: 6 })
        })

        it('surfaces a TS syntax error as a catchable user failure', async () => {
            await expectRejection(runModule(`export const code = async () => {`), /SyntaxError|Unexpected|expected/i)
        })

        it('rejects a module that does not export a code function', async () => {
            await expectRejection(runModule(`export const notCode = 1`), /must export a "code" function/)
        })
    })

    describe('runs legacy CommonJS code steps', () => {
        it('loads exports.code style modules through the require fallback', async () => {
            const result = await runModule(`exports.code = async (inputs: { a: number }) => inputs.a + 1`, { a: 41 })
            expect(result).toBe(42)
        })

        it('runs a transpiled index.cjs step with CommonJS module bindings and a require that keeps its properties', async () => {
            const codeFilePath = path.join(stepDir, 'index.cjs')
            await writeFile(codeFilePath, `const topLevelThis = this;\nexports.code = async (inputs) => ({ sum: inputs.a + 1, thisIsExports: topLevelThis === module.exports, file: __filename, dir: __dirname, resolved: require.resolve('node:path'), sep: typeof require('node:path').sep })`)
            const result = await denoCodeSandbox.runCodeModule({ codeFilePath, inputs: { a: 41 } })
            await rm(codeFilePath, { force: true })
            const realStepDir = await realpath(stepDir)
            expect(result).toEqual({ sum: 42, thisIsExports: true, file: path.join(realStepDir, 'index.cjs'), dir: realStepDir, resolved: 'node:path', sep: 'string' })
        })

        it('reports a throw from a transpiled index.cjs step with the step file and line in the stack', async () => {
            const codeFilePath = path.join(stepDir, 'index.cjs')
            await writeFile(codeFilePath, `exports.code = async () => {\n    throw new Error('boom');\n}`)
            const thrown = await denoCodeSandbox.runCodeModule({ codeFilePath, inputs: {} }).then(() => null, (error: Error) => error)
            await rm(codeFilePath, { force: true })
            expect(String(thrown)).toMatch(/boom/)
            expect(thrown?.stack).toMatch(/index\.cjs:2:11/)
        })

        it('reports the real column for a throw on the first line of a transpiled index.cjs step', async () => {
            const codeFilePath = path.join(stepDir, 'index.cjs')
            await writeFile(codeFilePath, `exports.code = async () => { throw new Error('first-line'); }`)
            const thrown = await denoCodeSandbox.runCodeModule({ codeFilePath, inputs: {} }).then(() => null, (error: Error) => error)
            await rm(codeFilePath, { force: true })
            expect(thrown?.stack).toMatch(/index\.cjs:1:36/)
        })

        it('loads module.exports = { code } style modules', async () => {
            const result = await runModule(`module.exports = { code: async () => 'cjs-object' }`)
            expect(result).toBe('cjs-object')
        })

        it('supports require of node builtins inside CJS modules', async () => {
            const result = await runModule(`const crypto = require('node:crypto');\nexports.code = async () => crypto.createHash('sha256').update('ap').digest('hex')`)
            expect(result).toMatch(/^[0-9a-f]{64}$/)
        })

        it('rejects a CJS module that does not export a code function', async () => {
            await expectRejection(runModule(`exports.notCode = 1`), /must export a "code" function/)
        })

        it('evaluates module-scope statements of a CJS step exactly once', async () => {
            const result = await runModule(`globalThis.__apRuns = (globalThis.__apRuns ?? 0) + 1;\nexports.code = async () => globalThis.__apRuns`)
            expect(result).toBe(1)
        })

        it('loads a top-level-await ESM step even when it looks like CJS to the source sniff', async () => {
            const result = await runModule(`const note = "module.exports is legacy"; export const code = async () => note + '-' + top;\nconst top = await Promise.resolve('tla');`)
            expect(result).toBe('module.exports is legacy-tla')
        })

        it('resolves an installed npm package via require inside a CJS step', async () => {
            const pkgDir = path.join(stepDir, 'node_modules', 'cjs-req-fixture')
            await mkdir(pkgDir, { recursive: true })
            await writeFile(path.join(pkgDir, 'package.json'), JSON.stringify({ name: 'cjs-req-fixture', version: '1.0.0', main: 'index.js' }))
            await writeFile(path.join(pkgDir, 'index.js'), `module.exports = { greet: (name) => 'hello ' + name }`)
            const result = await runModule(`const { greet } = require('cjs-req-fixture');\nexports.code = async () => greet('cjs')`)
            expect(result).toBe('hello cjs')
        })

        it('does not swallow genuine module-scope errors from ESM modules', async () => {
            await expectRejection(runModule(`throw new Error('boom at module scope');\nexport const code = async () => 1`), /boom at module scope/)
        })
    })

    describe('resolves imports', () => {
        it('supports bare require of node builtins (legacy user code)', async () => {
            const result = await runModule(`const crypto = require('node:crypto'); export const code = async () => crypto.createHash('sha256').update('ap').digest('hex')`)
            expect(result).toMatch(/^[0-9a-f]{64}$/)
        })

        it('imports node builtins via ESM', async () => {
            const result = await runModule(`import { createHash } from 'node:crypto'; export const code = async () => createHash('sha256').update('ap').digest('hex')`)
            expect(result).toMatch(/^[0-9a-f]{64}$/)
        })

        it('resolves a CJS npm package from the sibling node_modules', async () => {
            const pkgDir = path.join(stepDir, 'node_modules', 'cjs-fixture')
            await mkdir(pkgDir, { recursive: true })
            await writeFile(path.join(pkgDir, 'package.json'), JSON.stringify({ name: 'cjs-fixture', version: '1.0.0', main: 'index.js' }))
            await writeFile(path.join(pkgDir, 'index.js'), `module.exports = { greet: (name) => 'hello ' + name }`)
            const result = await runModule(`import { greet } from 'cjs-fixture'; export const code = async () => greet('ap')`)
            expect(result).toBe('hello ap')
        })

        it('resolves an ESM npm package from the sibling node_modules', async () => {
            const pkgDir = path.join(stepDir, 'node_modules', 'esm-fixture')
            await mkdir(pkgDir, { recursive: true })
            await writeFile(path.join(pkgDir, 'package.json'), JSON.stringify({ name: 'esm-fixture', version: '1.0.0', type: 'module', main: 'index.js' }))
            await writeFile(path.join(pkgDir, 'index.js'), `export const triple = (n) => n * 3`)
            const result = await runModule(`import { triple } from 'esm-fixture'; export const code = async () => triple(14)`)
            expect(result).toBe(42)
        })

        it('rejects remote imports', async () => {
            await expectRejection(runModule(`export const code = async () => (await import('https://example.com/mod.ts')).default`), /Requires import access|--no-remote/i)
        })
    })

    describe('runScript', () => {
        it('evaluates an expression with context', async () => {
            const result = await denoCodeSandbox.runScript({ script: '1 + a', scriptContext: { a: 41 }, functions: {} })
            expect(result).toBe(42)
        })

        it('resolves an async expression', async () => {
            const result = await denoCodeSandbox.runScript({ script: 'Promise.resolve(7)', scriptContext: {}, functions: {} })
            expect(result).toBe(7)
        })

        it('evaluates an object literal as an expression, not a block', async () => {
            const result = await denoCodeSandbox.runScript({ script: '{"where": "a"}', scriptContext: {}, functions: {} })
            expect(result).toEqual({ where: 'a' })
        })

        it('runs without any permissions (network blocked)', async () => {
            await expectRejection(denoCodeSandbox.runScript({ script: `fetch('https://example.com')`, scriptContext: {}, functions: {} }), PERMISSION_DENIED)
        })
    })

    describe('createScriptSession', () => {
        it('shares one context across runs, honors noOverwrite, survives a failed run, blocks network', async () => {
            const session = await denoCodeSandbox.createScriptSession({
                scriptContext: { base: 40 },
                functions: { double: (n: number) => n * 2 },
            })
            try {
                expect(await session.run('base + 2')).toBe(42)
                expect(await session.run('double(base)')).toBe(80)

                await session.setGlobal('step_1', { out: 5 })
                expect(await session.run('step_1.out + base')).toBe(45)

                await session.setGlobal('base', 100)
                expect(await session.run('base')).toBe(40)

                await expectRejection(session.run('missingVar.foo'), /missingVar/)
                expect(await session.run('Promise.resolve(base + step_1.out)')).toBe(45)

                await expectRejection(session.run(`fetch('https://example.com')`), PERMISSION_DENIED)
            }
            finally {
                session.dispose()
            }
        })

        it('keeps the session deno cache next to the flow version steps and reuses it across sessions', async () => {
            const sessionFlowDir = await mkdtemp(path.join(tmpdir(), 'ap-deno-session-'))
            const sessionCacheDir = path.join(sessionFlowDir, '.deno-cache')
            try {
                await withEnv({ AP_EXECUTION_MODE: 'UNSANDBOXED', AP_DENO_CACHE_MOUNTED: undefined }, async () => {
                    const first = await denoCodeSandbox.createScriptSession({ scriptContext: {}, functions: {}, flowVersionDir: sessionFlowDir })
                    try {
                        expect(await first.run('1 + 1')).toBe(2)
                    }
                    finally {
                        first.dispose()
                    }
                    expect(existsSync(path.join(sessionCacheDir, 'main.mjs'))).toBe(true)
                    expect(existsSync(path.join(sessionCacheDir, 'v8_code_cache_v2'))).toBe(true)

                    const second = await denoCodeSandbox.createScriptSession({ scriptContext: { base: 40 }, functions: {}, flowVersionDir: sessionFlowDir })
                    try {
                        expect(await second.run('base + 2')).toBe(42)
                    }
                    finally {
                        second.dispose()
                    }
                    await expect.poll(() => existsSync(sessionCacheDir), { timeout: 2000 }).toBe(true)
                })
            }
            finally {
                await rm(sessionFlowDir, { recursive: true, force: true })
            }
        })

        it('keeps the session deno cache ephemeral when the flow version dir does not exist', async () => {
            const missingFlowDir = path.join(tmpdir(), `ap-deno-missing-${Date.now()}`)
            await withEnv({ AP_EXECUTION_MODE: 'UNSANDBOXED', AP_DENO_CACHE_MOUNTED: undefined }, async () => {
                const session = await denoCodeSandbox.createScriptSession({ scriptContext: {}, functions: {}, flowVersionDir: missingFlowDir })
                try {
                    expect(await session.run('2 + 2')).toBe(4)
                }
                finally {
                    session.dispose()
                }
            })
            expect(existsSync(missingFlowDir)).toBe(false)
        })

        it('runs every script of a session in one Deno process', async () => {
            const session = await denoCodeSandbox.createScriptSession({
                scriptContext: {},
                functions: {},
            })
            try {
                expect(await session.run('globalThis.__runs = (globalThis.__runs ?? 0) + 1')).toBe(1)
                expect(await session.run('globalThis.__runs = (globalThis.__runs ?? 0) + 1')).toBe(2)
                expect(await session.run('__runs')).toBe(2)
            }
            finally {
                session.dispose()
            }
        })

        it('respawns after the process dies and replays the globals', async () => {
            const session = await denoCodeSandbox.createScriptSession({
                scriptContext: { base: 40 },
                functions: { double: (n: number) => n * 2 },
            })
            try {
                await session.setGlobal('step_1', { out: 5 })
                expect(await session.run('step_1.out + base')).toBe(45)

                await expectRejection(session.run('Deno.exit(1)'), /exited|not running/)

                expect(await session.run('double(step_1.out + base)')).toBe(90)
            }
            finally {
                session.dispose()
            }
        })

        it('respawns exactly one child when concurrent runs hit a dead session', async () => {
            const { deno } = await import('@activepieces/core-utils')
            const session = await denoCodeSandbox.createScriptSession({
                scriptContext: { base: 1 },
                functions: {},
            })
            try {
                await expectRejection(session.run('Deno.exit(1)'), /exited|not running|no progress/)
                const spawnSpy = vi.spyOn(deno, 'createSession')
                try {
                    const results = await Promise.all([
                        session.run('base + 1'),
                        session.run('base + 2'),
                        session.run('base + 3'),
                        session.run('base + 4'),
                    ])
                    expect(results).toEqual([2, 3, 4, 5])
                    expect(spawnSpy).toHaveBeenCalledTimes(1)
                }
                finally {
                    spawnSpy.mockRestore()
                }
            }
            finally {
                session.dispose()
            }
        })

        it('replaces a step view when overwrite is requested, and never replaces an injected function', async () => {
            const session = await denoCodeSandbox.createScriptSession({
                scriptContext: {},
                functions: { double: (n: number) => n * 2 },
            })
            try {
                await session.setGlobal('step_1', { out: 5 })
                expect(await session.run('step_1.out')).toBe(5)

                await session.setGlobal('step_1', { out: 6 }, false)
                expect(await session.run('step_1.out')).toBe(6)

                await session.setGlobal('double', 1, false)
                expect(await session.run('double(2)')).toBe(4)
            }
            finally {
                session.dispose()
            }
        })

        it('reset clears the step views that were set, and they can be set again', async () => {
            const session = await denoCodeSandbox.createScriptSession({
                scriptContext: { base: 1 },
                functions: { double: (n: number) => n * 2 },
            })
            try {
                await session.setGlobal('step_1', { out: 5 })
                expect(await session.run('step_1.out + base')).toBe(6)

                await session.reset()

                expect(await session.run('typeof step_1')).toBe('undefined')
                expect(await session.run('double(base)')).toBe(2)

                await session.setGlobal('step_1', { out: 7 })
                expect(await session.run('step_1.out')).toBe(7)
            }
            finally {
                session.dispose()
            }
        })

        it('rejects runs after dispose', async () => {
            const session = await denoCodeSandbox.createScriptSession({
                scriptContext: {},
                functions: {},
            })
            session.dispose()
            await expect(session.run('1 + 1')).rejects.toThrow()
        })
    })

    describe('deno.createSession idle watchdog', () => {
        it('kills the child when a script wedges the event loop with no reply', async () => {
            const { deno } = await import('@activepieces/core-utils')
            const session = await deno.createSession({ bootstrapBody: '', permissions: [], idleTimeoutMs: 500 })
            try {
                await expectRejection(session.run({ script: '(() => { while (true) {} })()' }), /no progress/)
                expect(session.isAlive()).toBe(false)
            }
            finally {
                session.dispose()
            }
        })

        it('does not trip when queued commands each make progress, even past the idle timeout total', async () => {
            const { deno } = await import('@activepieces/core-utils')
            // Four 300ms runs fired concurrently are serialized by the child (~1.2s total),
            // but each reply resets the 700ms idle timer, so none of them is killed.
            const session = await deno.createSession({ bootstrapBody: '', permissions: [], idleTimeoutMs: 700 })
            try {
                const runs = Array.from({ length: 4 }, (_, i) =>
                    session.run({ script: `new Promise((r) => setTimeout(() => r(${i}), 300))` }))
                expect(await Promise.all(runs)).toEqual([0, 1, 2, 3])
                expect(session.isAlive()).toBe(true)
            }
            finally {
                session.dispose()
            }
        })

        it('returns a large multibyte result intact across stdout chunk boundaries', async () => {
            const session = await denoCodeSandbox.createScriptSession({ scriptContext: {}, functions: {} })
            try {
                const expected = '😀🌍'.repeat(50_000)
                expect(await session.run(`'😀🌍'.repeat(50000)`)).toBe(expected)
            }
            finally {
                session.dispose()
            }
        })
    })
})

describe('denoCodeSandbox permission profiles', () => {
    let dir: string
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let DenoPermission: any

    beforeAll(async () => {
        ;({ DenoPermission } = denoModule)
        dir = await mkdtemp(path.join(tmpdir(), 'ap-deno-profile-'))
    })

    afterAll(async () => {
        await rm(dir, { recursive: true, force: true })
    })

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    async function runWith(permissions: any[], source: string): Promise<unknown> {
        const sandbox = denoModule.denoCodeSandbox({ permissions, codeStepMemoryLimitMb: 128 })
        const codeFilePath = path.join(dir, 'index.ts')
        await writeFile(codeFilePath, source)
        return sandbox.runCodeModule({ codeFilePath, inputs: {} })
    }

    // Assert the permission state without hitting the network/fs (hermetic for CI).
    // The path grant is queried against os.tmpdir() so it matches the WRITE_TMP/READ_TMP flags.
    const grants = (tmpPath: string): string => `export const code = async () => ({
        net: (await Deno.permissions.query({ name: 'net' })).state,
        env: (await Deno.permissions.query({ name: 'env' })).state,
        run: (await Deno.permissions.query({ name: 'run' })).state,
        sys: (await Deno.permissions.query({ name: 'sys' })).state,
        readEtc: (await Deno.permissions.query({ name: 'read', path: '/etc' })).state,
        readTmp: (await Deno.permissions.query({ name: 'read', path: ${JSON.stringify(tmpPath)} })).state,
        writeTmp: (await Deno.permissions.query({ name: 'write', path: ${JSON.stringify(tmpPath)} })).state,
    })`

    describe('SANDBOX_PROCESS profile (write-tmp, read-tmp, net, env, run, sys)', () => {
        const profile = () => [DenoPermission.WRITE_TMP, DenoPermission.READ_TMP, DenoPermission.NET, DenoPermission.ENV, DenoPermission.RUN, DenoPermission.SYS]

        it('grants net, env, run, sys and tmp read/write; does not grant read outside tmp', async () => {
            const out = await runWith(profile(), grants(tmpdir()))
            // readEtc 'prompt' (not 'granted') = read outside tmp is absent from the flags;
            // --no-prompt turns any such read into a hard NotCapable failure at use time.
            expect(out).toEqual({ net: 'granted', env: 'granted', run: 'granted', sys: 'granted', readEtc: 'prompt', readTmp: 'granted', writeTmp: 'granted' })
        })

        it('lets a step write a file under its own os.tmpdir() when TMPDIR is not the default', async () => {
            const customTmp = await mkdtemp(path.join(tmpdir(), 'ap-deno-tmpdir-'))
            const previousTmpDir = process.env.TMPDIR
            process.env.TMPDIR = customTmp
            try {
                const out = await runWith(profile(), `import os from 'node:os'
import fs from 'node:fs'
import path from 'node:path'
export const code = async () => {
    const file = path.join(os.tmpdir(), 'probe.txt')
    fs.writeFileSync(file, 'ok')
    return { tmp: os.tmpdir(), content: fs.readFileSync(file, 'utf8') }
}`)
                expect(out).toEqual({ tmp: customTmp, content: 'ok' })
            }
            finally {
                if (previousTmpDir === undefined) {
                    delete process.env.TMPDIR
                }
                else {
                    process.env.TMPDIR = previousTmpDir
                }
                await rm(customTmp, { recursive: true, force: true })
            }
        })
    })

    describe('ALL profile (full trust)', () => {
        it('grants all permissions', async () => {
            const out = await runWith([DenoPermission.ALL], grants(tmpdir()))
            expect(out).toEqual({ net: 'granted', env: 'granted', run: 'granted', sys: 'granted', readEtc: 'granted', readTmp: 'granted', writeTmp: 'granted' })
        })
    })
})

describe('deno code sandbox memory limit', () => {
    const ALLOCATE_240_MB = `export const code = async () => {
        const chunks = [];
        for (let i = 0; i < 30; i++) {
            chunks.push(new Array(1_000_000).fill(i));
        }
        return chunks.length;
    }`

    it('kills a step whose heap exceeds the configured cap', async () => {
        const capped = denoModule.denoCodeSandbox({ permissions: [], codeStepMemoryLimitMb: 128 })
        const codeFilePath = path.join(stepDir, 'index.ts')
        await writeFile(codeFilePath, ALLOCATE_240_MB)
        await expectRejection(capped.runCodeModule({ codeFilePath, inputs: {} }), /signal SIG/)
    })

    it('runs the same step when codeStepMemoryLimitMb is null', async () => {
        const uncapped = denoModule.denoCodeSandbox({ permissions: [], codeStepMemoryLimitMb: null })
        const codeFilePath = path.join(stepDir, 'index.ts')
        await writeFile(codeFilePath, ALLOCATE_240_MB)
        await expect(uncapped.runCodeModule({ codeFilePath, inputs: {} })).resolves.toBe(30)
    })
})

describe('post-result rejections', () => {
    it('does not fail the run when a promise the step left unawaited rejects after the result was already returned', async () => {
        const source = `export const code = async () => {
    setTimeout(() => {
        Promise.reject(new Error('late boom'));
    }, 50);
    return 'ok';
};`
        await expect(runModule(source)).resolves.toBe('ok')
    })
})

describe('permission-denied error hints', () => {
    function tmpGrantedSandbox() {
        return denoModule.denoCodeSandbox({
            permissions: [denoModule.DenoPermission.WRITE_TMP, denoModule.DenoPermission.READ_TMP, denoModule.DenoPermission.ENV],
            codeStepMemoryLimitMb: 128,
        })
    }

    async function runInTmpGrantedSandbox(source: string): Promise<unknown> {
        const codeFilePath = path.join(stepDir, 'index.ts')
        await writeFile(codeFilePath, source)
        return tmpGrantedSandbox().runCodeModule({ codeFilePath, inputs: {} })
    }

    it('tells the step only os.tmpdir() is writable, when tmp access is granted but the written path is not', async () => {
        await expectRejection(
            runInTmpGrantedSandbox(`export const code = async () => Deno.writeTextFile('/not-allowed/x.txt', 'x')`),
            /Requires write access.*Only os\.tmpdir\(\) is writable from a code step\./,
        )
    })

    it('tells the step tmp and the step directory are readable, when tmp access is granted but the read path is not', async () => {
        await expectRejection(
            runInTmpGrantedSandbox(`export const code = async () => Deno.readTextFile('/etc/hosts')`),
            /Requires read access.*Only os\.tmpdir\(\) and the step's own directory are readable from a code step\./,
        )
    })

    it('tells the step writes are unavailable, in the locked (code-only) profile', async () => {
        await expectRejection(
            runModule(`export const code = async () => Deno.writeTextFile('/tmp/ap-pwned.txt', 'hi')`),
            /Requires write access.*Writes are not available to a code step in this execution mode\./,
        )
    })

    it('tells the step only its own directory is readable, in the locked (code-only) profile', async () => {
        await expectRejection(
            runModule(`export const code = async () => Deno.readTextFile('/etc/hosts')`),
            /Requires read access.*Only the step's own directory is readable by a code step in this execution mode\./,
        )
    })

    it('leaves non-filesystem permission errors unchanged', async () => {
        const thrown = await runModule(`export const code = async () => (await fetch('https://example.com')).status`)
            .then(() => null, (error: Error) => error)
        expect(thrown).toBeInstanceOf(Error)
        expect(String(thrown)).toMatch(/Requires net access/)
        expect(String(thrown)).not.toMatch(/os\.tmpdir\(\)|readable|writable|Writes are not available/)
    })
})
