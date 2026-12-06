import { existsSync } from 'node:fs'
import { realpath } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { deno, DenoPermission, DenoSession, isNil, tryCatch } from '@activepieces/core-utils'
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
                body: `
    const stepPath = ${JSON.stringify(realCodePath)};
    const stepModuleUrl = ${JSON.stringify(entryUrl)};
    const asyncModuleRetryUrl = ${JSON.stringify(asyncModuleRetryUrl)};
    const source = Deno.readTextFileSync(stepPath);
    let nodeRequire;
    const resolveNodeRequire = () => {
        nodeRequire ??= process.getBuiltinModule('node:module').createRequire(stepModuleUrl);
        return nodeRequire;
    };
    const lazyRequire = new Proxy(function () {}, {
        apply: (target, thisArg, args) => resolveNodeRequire()(...args),
        get: (target, key) => resolveNodeRequire()[key],
    });
    globalThis.require = lazyRequire;
    const commonJsPrefix = '(function (exports, require, module, __filename, __dirname) {';
    const compileCommonJs = () => (0, eval)(commonJsPrefix + source + '\\n})\\n//# sourceURL=' + stepModuleUrl);
    const evalFrameMarker = stepModuleUrl + ', <anonymous>:';
    const restoreStepFrames = (error) => {
        if (!(error instanceof Error) || typeof error.stack !== 'string') {
            return error;
        }
        error.stack = error.stack.split(evalFrameMarker).map((part, index) => index === 0
            ? part
            : part.replace(/^(\\d+):(\\d+)/, (match, line, column) => line + ':' + (line === '1' ? Number(column) - commonJsPrefix.length : column))).join(stepModuleUrl + ':');
        return error;
    };
    const loadCommonJs = () => {
        let compiled;
        try {
            compiled = compileCommonJs();
        }
        catch (error) {
            if (!(error instanceof SyntaxError)) {
                throw error;
            }
            return lazyRequire(stepPath);
        }
        const module = { exports: {} };
        compiled.call(module.exports, module.exports, lazyRequire, module, stepPath, ${JSON.stringify(stepDir)});
        return module.exports;
    };
    let result;
    try {
        const hasEsmSyntax = /^[ \\t]*(import|export)\\s/m.test(source);
        const hasCjsExports = /\\b(module\\.exports|exports\\.[$A-Za-z_]|exports\\[)/.test(source);
        let mod;
        if (!hasEsmSyntax && hasCjsExports) {
            try {
                mod = loadCommonJs();
            }
            catch (error) {
                if (error?.code !== 'ERR_REQUIRE_ASYNC_MODULE') {
                    throw error;
                }
                mod = await import(asyncModuleRetryUrl);
            }
        }
        else {
            try {
                mod = await import(stepModuleUrl);
            }
            catch (error) {
                const isCommonJsSignature = error instanceof ReferenceError && /\\b(exports|module) is not defined\\b/.test(String(error));
                if (!isCommonJsSignature) {
                    throw error;
                }
                mod = loadCommonJs();
            }
        }
        if (typeof mod.code !== 'function') {
            throw new Error('Code step must export a "code" function');
        }
        result = await mod.code(data);
    }
    catch (error) {
        throw restoreStepFrames(error);
    }
`,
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

type DenoCodeSandboxParams = {
    permissions: DenoPermission[]
    codeStepMemoryLimitMb: number | null
}
