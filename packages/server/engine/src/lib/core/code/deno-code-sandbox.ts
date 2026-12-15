import { existsSync } from 'node:fs'
import { realpath } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { codeStepSyntax, deno, DenoPermission, DenoSession, isNil, tryCatch } from '@activepieces/core-utils'
import { ExecutionMode } from '@activepieces/shared'
import { CodeSandbox } from './code-sandbox-common'

export { DenoPermission } from '@activepieces/core-utils'

export function denoCodeSandbox({ permissions, codeStepMemoryLimitMb }: DenoCodeSandboxParams): CodeSandbox {
    const sandbox: CodeSandbox = {
        async runCodeModule({ codeFilePath, inputs }) {
            // Deno compares permission paths after resolving symlinks (e.g. macOS
            // /var -> /private/var), so the grant must be on the real path.
            const realCodePath = await realpath(codeFilePath)
            const stepDir = dirname(realCodePath)
            const entryUrl = pathToFileURL(realCodePath).href
            const rawEsmSiblingPath = join(stepDir, 'index.ts')
            const asyncModuleRetryUrl = realCodePath.endsWith('.cjs') && existsSync(rawEsmSiblingPath)
                ? pathToFileURL(rawEsmSiblingPath).href
                : entryUrl

            return deno.run({
                body: buildStepLoaderBody({ realCodePath, entryUrl, asyncModuleRetryUrl }),
                data: inputs,
                permissions,
                cwd: stepDir,
                memoryLimitMb: codeStepMemoryLimitMb,
                allowReadPaths: [stepDir],
                resolveNodeModules: true,
                env: buildPropagatedEnv(permissions),
                denoDir: resolveWarmDenoDir(dirname(stepDir)),
            })
        },

        async runScript({ script, scriptContext, functions }) {
            const serializedFunctions = Object.entries(functions).map(([key, value]) => `const ${key} = ${value.toString()};`).join('\n')

            return deno.run({
                body: `
    Object.assign(globalThis, ${JSON.stringify(scriptContext)});
    const result = await (0, eval)(${JSON.stringify(`${serializedFunctions}\n(${script})`)});
`,
                permissions: [],
                cwd: tmpdir(),
            })
        },

        async createScriptSession({ scriptContext, functions, flowVersionDir }) {
            let context: Record<string, unknown> = { ...scriptContext }
            const bootstrapBody = Object.entries(functions).map(([key, value]) => `globalThis[${JSON.stringify(key)}] = ${value.toString()};`).join('\n')
            const sessionDenoDir = isNil(flowVersionDir) || !existsSync(flowVersionDir) ? undefined : resolveWarmDenoDir(flowVersionDir)
            let current: LiveScriptSession | null = null
            let spawnInFlight: Promise<LiveScriptSession> | null = null
            let disposed = false

            // Single-flight respawn: concurrent runs that find the child dead share one new
            // spawn instead of each starting (and leaking) their own. The liveness check and
            // the decision to spawn are synchronous, so no caller can clobber another's child.
            const ensureLive = (): Promise<LiveScriptSession> => {
                if (current !== null && current.session.isAlive()) {
                    return Promise.resolve(current)
                }
                if (spawnInFlight === null) {
                    current = null
                    spawnInFlight = deno.createSession({
                        bootstrapBody,
                        permissions: [],
                        cwd: tmpdir(),
                        denoDir: sessionDenoDir,
                    }).then((session) => {
                        const live = { session, sentGlobals: new Map<string, SentGlobal>() }
                        current = live
                        spawnInFlight = null
                        return live
                    }).catch((error) => {
                        spawnInFlight = null
                        throw error
                    })
                }
                return spawnInFlight
            }

            const syncGlobals = async ({ session, sentGlobals }: LiveScriptSession): Promise<void> => {
                await Promise.all(Object.entries(context).map(([key, value]) => {
                    const alreadySent = sentGlobals.get(key)
                    if (alreadySent !== undefined && alreadySent.value === value) {
                        return alreadySent.send
                    }
                    const send = session.setGlobal({ key, value })
                    sentGlobals.set(key, { value, send })
                    send.catch(() => {
                        if (sentGlobals.get(key)?.send === send) {
                            sentGlobals.delete(key)
                        }
                    })
                    return send
                }))
            }

            return {
                run: async (script: string) => {
                    if (disposed) {
                        throw new Error('Script session has been disposed')
                    }
                    const live = await ensureLive()
                    await syncGlobals(live)
                    return live.session.run({ script })
                },
                setGlobal: async (key: string, value: unknown, noOverwrite = true) => {
                    if (key in functions || (noOverwrite && key in context)) {
                        return
                    }
                    context[key] = value
                },
                reset: async () => {
                    context = { ...scriptContext }
                    const live = current
                    if (live === null || !live.session.isAlive()) {
                        return
                    }
                    const sentStepKeys = [...live.sentGlobals.keys()].filter((key) => !(key in scriptContext))
                    await tryCatch(() => Promise.all(sentStepKeys.map((key) => {
                        live.sentGlobals.delete(key)
                        return live.session.setGlobal({ key, value: undefined })
                    })))
                },
                dispose: () => {
                    disposed = true
                    current?.session.dispose()
                    spawnInFlight?.then(({ session }) => session.dispose()).catch(() => undefined)
                    current = null
                    spawnInFlight = null
                },
            }
        },
    }
    return sandbox
}

// The program deno runs to load a code step and call its code() function.
// It loads whatever the builder produced: index.cjs (a step with imports or CommonJS
// syntax, transpiled) goes through node require, the raw index.ts is imported as a
// native ES module. Importing node:module starts Deno's Node compatibility layer, which
// costs about 130 ms per step on a 0.5 CPU worker, so the ES module path loads it only
// when the source needs it or when the import fails because the step expected `exports`.
function buildStepLoaderBody({ realCodePath, entryUrl, asyncModuleRetryUrl }: StepLoaderBodyParams): string {
    return `
    const stepPath = ${JSON.stringify(realCodePath)};
    const stepModuleUrl = ${JSON.stringify(entryUrl)};
    const asyncModuleRetryUrl = ${JSON.stringify(asyncModuleRetryUrl)};
    const isTranspiledCommonJs = ${JSON.stringify(realCodePath.endsWith('.cjs'))};
    const loadNodeRequire = async () => {
        if (typeof globalThis.require !== 'function') {
            const { createRequire } = await import('node:module');
            globalThis.require = createRequire(stepModuleUrl);
        }
        return globalThis.require;
    };
    let mod;
    if (isTranspiledCommonJs) {
        const nodeRequire = await loadNodeRequire();
        try {
            mod = nodeRequire(stepPath);
        }
        catch (error) {
            if (error?.code !== 'ERR_REQUIRE_ASYNC_MODULE') {
                throw error;
            }
            mod = await import(asyncModuleRetryUrl);
        }
    }
    else {
        const source = Deno.readTextFileSync(stepPath);
        const needsNode = new RegExp(${JSON.stringify(codeStepSyntax.NEEDS_TRANSPILE_PATTERN.source)}, ${JSON.stringify(codeStepSyntax.NEEDS_TRANSPILE_PATTERN.flags)}).test(source);
        if (needsNode) {
            await loadNodeRequire();
        }
        try {
            mod = await import(stepModuleUrl);
        }
        catch (error) {
            const isCommonJsSignature = error instanceof ReferenceError && /\\b(exports|module) is not defined\\b/.test(String(error));
            if (!isCommonJsSignature) {
                throw error;
            }
            mod = (await loadNodeRequire())(stepPath);
        }
    }
    if (typeof mod.code !== 'function') {
        throw new Error('Code step must export a "code" function');
    }
    const result = await mod.code(data);
`
}

function resolveWarmDenoDir(flowVersionDir: string): string | undefined {
    const mode = process.env['AP_EXECUTION_MODE']
    const stepDirIsWritable = mode === ExecutionMode.SANDBOX_CODE_ONLY || mode === ExecutionMode.UNSANDBOXED
    const cacheIsMounted = process.env['AP_DENO_CACHE_MOUNTED'] === 'true'
    if (cacheIsMounted) {
        // See brain/knowledge/decisions/000049-every-isolate-box-can-write-the-shared-deno-cache-because-the-engine-clears-its-umask.md
        process.umask(0)
    }
    const cacheMountAvailable = stepDirIsWritable || cacheIsMounted
    return cacheMountAvailable ? join(flowVersionDir, DENO_CACHE_DIR_NAME) : undefined
}

function buildPropagatedEnv(permissions: DenoPermission[]): Record<string, string> {
    const envAllowed = permissions.includes(DenoPermission.ENV) || permissions.includes(DenoPermission.ALL)
    if (!envAllowed) {
        return {}
    }
    const propagatedNames = (process.env['AP_SANDBOX_PROPAGATED_ENV_VARS'] ?? '').split(',').map((name) => name.trim()).filter((name) => name.length > 0)
    const env: Record<string, string> = {}
    for (const name of propagatedNames) {
        const value = process.env[name]
        if (value !== undefined) {
            env[name] = value
        }
    }
    return env
}

const DENO_CACHE_DIR_NAME = '.deno-cache'

type SentGlobal = {
    value: unknown
    send: Promise<void>
}

type LiveScriptSession = {
    session: DenoSession
    sentGlobals: Map<string, SentGlobal>
}

type StepLoaderBodyParams = {
    realCodePath: string
    entryUrl: string
    asyncModuleRetryUrl: string
}

type DenoCodeSandboxParams = {
    permissions: DenoPermission[]
    codeStepMemoryLimitMb: number | null
}
