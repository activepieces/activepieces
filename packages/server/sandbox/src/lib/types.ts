import { type ApLogger } from '@activepieces/server-utils'
import { EngineOperation, EngineOperationType, EngineResponse, FailedStep, FlowVersion, FlowVersionState, NetworkMode, PiecePackage, SandboxMemoryUsage, SourceCode, WorkerToApiContract } from '@activepieces/shared'

// Two roles:
//   - Resolver (worker-side, owns the only apiClient): turns a job into a fully-materialized
//     `ProvisionInput` — resolve the flowVersion, piece metadata, and the flow bundle,
//     disabling the flow on a missing piece. Always runs before `execute`.
//   - Runtime: the in-process single sandbox box. It never reaches the app; it materializes the passed
//     ProvisionInput, runs one engine operation, and releases (or invalidates on throw).

export type Resolver = {
    resolve(input: ResolveInput): Promise<ResolveResult>
}

export type ResolveInput = {
    platformId: string
    internalApiUrl: string
    engineToken: string
    flow?: { id: string, versionId: string, projectId: string }
    pieces?: PiecePackage[]
    codes?: CodeArtifact[]
}

export type ResolveResult =
    | { kind: 'ready', provision: ProvisionInput, flowVersion?: FlowVersion }
    | { kind: 'flow-not-found' }
    | { kind: 'disabled', failedStep?: FailedStep }

export type Runtime = {
    // Materialize provision, run one engine operation, return its result. Owns the box lifecycle
    // internally: acquire -> run -> release on success / invalidate on throw. Re-raises the sandbox
    // ActivepiecesError codes (timeout / memory / log-size) that handlers already catch.
    execute(params: ExecuteParams): Promise<RuntimeExecutionResult>
    getActiveExecutors(): RuntimeExecutorInfo[]
    prewarm(params: PreWarmSandboxParams): Promise<void>
    shutdown(log: ApLogger): Promise<void>
}

export type ExecuteParams = {
    workerIndex: number
    log: ApLogger
    operationType: EngineOperationType
    operation: EngineOperation
    timeoutInSeconds: number
    expiresAt?: number
    provision: ProvisionInput
}

export type PreWarmSandboxParams = {
    log: ApLogger
    apiClient?: WorkerToApiContract
    internalApiUrl?: string
    // Warm just this flow (e.g. on publish) instead of the platform's whole active set.
    flow?: { id: string, versionId: string, projectId: string }
}

// The Resolver's output and the pool's input. The pool fetches each piece from
// `${internalApiUrl}v1/engine/pieces/bundle` (engine token as a Bearer header), following the redirect
// to npm / signed-S3 (or the streamed custom archive), saves it as a local .tgz, and `bun install`s
// that file. No bytes cross the worker socket and the pool never imports WorkerToApiContract; the URL
// is the worker's own app URL (ends in `/api/`), the one it already reaches the app on. See ADR 0002.
export type ProvisionInput = {
    platformId: string
    flowVersionId?: string
    pieces: PiecePackage[]
    codes: CodeArtifact[]
    internalApiUrl: string
    engineToken: string
}

export type RuntimeExecutionResult = EngineResponse<unknown> & {
    logs: string | undefined
    timings: RuntimePhaseTimings
}

export type RuntimePhaseTimings = {
    provisionMs: number
    bootMs: number
    runMs: number
}

export type RuntimeExecutorInfo = {
    sandboxId: string
    boxId: number
    pid: number
    busy: boolean
    getMemoryUsage: () => Promise<SandboxMemoryUsage | null>
}

// A code step to provision. Part of the generic provision contract (ProvisionInput.codes), so it
// lives here rather than in the local-pool code-builder that consumes it.
export type CodeArtifact = {
    name: string
    sourceCode: SourceCode
    flowVersionId: string
    flowVersionState: FlowVersionState
    useDeno: boolean
}

// Structural subset of WorkerSettingsResponse used by the local-pool runtime tree.
// Field names intentionally match WorkerSettingsResponse so workerSettings.getSettings is
// directly assignable to () => SandboxSettings without wrapping.
// ENVIRONMENT and EXECUTION_MODE are strings (matching the Zod schema) — comparisons
// against ApEnvironment / ExecutionMode enum values still work because enum values are strings.
export type SandboxSettings = {
    EXECUTION_MODE: string
    DEV_PIECES: string[]
    ENVIRONMENT: string
    REUSE_SANDBOX: string | undefined
    RECYCLE_SANDBOX_AT?: string | undefined
    FLOW_TIMEOUT_SECONDS: number
    MAX_FILE_SIZE_MB: number
    FILE_STORAGE_LOCATION: string
    S3_USE_SIGNED_URLS: string
    MAX_FLOW_RUN_LOG_SIZE_MB: number
    FLOW_RUN_LOG_INPUT_TRUNCATE_THRESHOLD_KB?: number | undefined
    FLOW_RUN_LOG_SLICE_THRESHOLD_KB?: number | undefined
    NETWORK_MODE: NetworkMode
    SANDBOX_MEMORY_LIMIT: string
    SANDBOX_PROPAGATED_ENV_VARS: string[]
    SSRF_ALLOW_LIST: string[]
    ENFORCE_CONNECTION_PIECE_BINDING: boolean
    WORKER_GROUP_ID?: string | undefined
    PROJECT_WORKER?: boolean | undefined
}

export type SandboxDeps = {
    basePath: string
    getSettings: () => SandboxSettings
    log: ApLogger
}
