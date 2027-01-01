import { ActivepiecesError, ErrorCode } from '@activepieces/core-utils'
import { AgentEvent, AgentEventType, AgentRunSource, AI_PROVIDER_ENTITY_TYPES, EngineResponseStatus, ExecuteAgentRunJobData, LATEST_JOB_DATA_SCHEMA_VERSION, RpcTimeoutError, WorkerJobType } from '@activepieces/shared'
import { APICallError, RetryError } from 'ai'
import { describe, expect, it } from 'vitest'
import { executeAgentRunJob } from '../../../../../../src/lib/execute/jobs/ee/agent/execute-agent-run'
import { JobContext } from '../../../../../../src/lib/execute/types'

const noopLogger = {
    child: () => noopLogger,
    info: () => undefined,
    warn: () => undefined,
    error: () => undefined,
    debug: () => undefined,
    trace: () => undefined,
    fatal: () => undefined,
}

function buildContext(configError?: Error) {
    const events: AgentEvent[] = []
    const resumed: { flowRunId: string, waitpointId: string, output: unknown }[] = []
    const configRequests: unknown[] = []
    const apiClient = {
        getAgentConfig: (input: unknown) => {
            configRequests.push(input)
            return Promise.reject(configError ?? new ActivepiecesError({
                code: ErrorCode.ENTITY_NOT_FOUND,
                params: { entityId: 'OPENAI', entityType: 'AIProvider' },
            }))
        },
        resumeFlowStep: (input: { flowRunId: string, waitpointId: string, output: unknown }) => {
            resumed.push(input)
            return Promise.resolve()
        },
        saveAgentMessages: () => Promise.resolve(),
        sendAgentEvent: (input: { event: AgentEvent }) => {
            events.push(input.event)
            return Promise.resolve()
        },
    }
    const ctx = { apiClient, log: noopLogger } as unknown as JobContext
    return { ctx, events, resumed, configRequests }
}

function buildJobData(overrides: Partial<ExecuteAgentRunJobData>): ExecuteAgentRunJobData {
    return {
        schemaVersion: LATEST_JOB_DATA_SCHEMA_VERSION,
        jobType: WorkerJobType.EXECUTE_AGENT_RUN,
        conversationId: 'conv-1',
        runId: 'run-1',
        projectId: 'project-1',
        platformId: 'platform-1',
        userId: 'user-1',
        userMessage: 'do it',
        modelName: null,
        ...overrides,
    }
}

describe('executeAgentRunJob — a config failure must not swallow the turn', () => {
    it('releases the waiting flow step with the failure instead of leaving the run paused', async () => {
        const { ctx, resumed } = buildContext()
        const data = buildJobData({
            source: AgentRunSource.FLOW_STEP,
            flowRunId: 'flow-run-1',
            waitpointId: 'waitpoint-1',
        })

        const result = await executeAgentRunJob.execute(ctx, data)

        expect(result.status).toBe(EngineResponseStatus.USER_FAILURE)
        expect(resumed).toHaveLength(1)
        expect(resumed[0].waitpointId).toBe('waitpoint-1')
        expect(JSON.stringify(resumed[0].output)).toContain('FAILED')
        expect(resumed[0].output).toMatchObject({ failure: expect.stringContaining('ENTITY_NOT_FOUND') })
    })

    it('hands the step\'s waitpoint to the server, so the stale sweep can release the flow if this worker dies', async () => {
        const { ctx, configRequests } = buildContext()

        await executeAgentRunJob.execute(ctx, buildJobData({ source: AgentRunSource.FLOW_STEP, flowRunId: 'flow-run-1', waitpointId: 'waitpoint-1' }))

        expect(configRequests[0]).toMatchObject({ flowRunId: 'flow-run-1', waitpointId: 'waitpoint-1' })
    })

    it('hands the admin page context to the server as its own field, never as the resource page', async () => {
        const { ctx, configRequests } = buildContext()
        const adminPageContext = { kind: 'platform-admin' as const, doc: 'admin-guide/guides/permissions' }

        await executeAgentRunJob.execute(ctx, buildJobData({ source: AgentRunSource.CHAT, adminPageContext })).catch(() => undefined)

        expect(configRequests[0]).toMatchObject({ adminPageContext })
        expect(configRequests[0]).not.toHaveProperty('pageContext')
    })

    it('exits quietly without releasing the flow when it is a redelivered copy of a run still in progress', async () => {
        const { ctx, resumed, events } = buildContext(new ActivepiecesError({ code: ErrorCode.AGENT_RUN_SUPERSEDED, params: { message: 'This run was already delivered' } }))

        const result = await executeAgentRunJob.execute(ctx, buildJobData({ source: AgentRunSource.FLOW_STEP, flowRunId: 'flow-run-1', waitpointId: 'waitpoint-1' }))

        expect(result.status).toBe(EngineResponseStatus.OK)
        expect(resumed).toHaveLength(0)
        expect(events).toHaveLength(0)
    })

    it('leaves a flow step to its redelivered copy when the config response is lost to a socket drop, so the step is not failed as a provider outage', async () => {
        const { ctx, resumed, events } = buildContext(new RpcTimeoutError({ method: 'getAgentConfig', timeoutMs: 60_000, cause: new Error('socket has been disconnected') }))

        const result = await executeAgentRunJob.execute(ctx, buildJobData({ source: AgentRunSource.FLOW_STEP, flowRunId: 'flow-run-1', waitpointId: 'waitpoint-1' }))

        expect(result.status).toBe(EngineResponseStatus.OK)
        expect(resumed).toHaveLength(0)
        expect(events).toHaveLength(0)
    })

    it('fails a flow step whose config request timed out on a live socket, since nothing redelivers it', async () => {
        const { ctx, resumed } = buildContext(new RpcTimeoutError({ method: 'getAgentConfig', timeoutMs: 60_000, cause: new Error('operation has timed out') }))

        await executeAgentRunJob.execute(ctx, buildJobData({ source: AgentRunSource.FLOW_STEP, flowRunId: 'flow-run-1', waitpointId: 'waitpoint-1' })).catch(() => undefined)

        expect(resumed).toHaveLength(1)
        expect(resumed[0].waitpointId).toBe('waitpoint-1')
    })

    it('still tells the chat client the turn failed when its config response is lost, so it is not left streaming', async () => {
        const { ctx, events } = buildContext(new RpcTimeoutError({ method: 'getAgentConfig', timeoutMs: 60_000, cause: new Error('socket has been disconnected') }))

        await executeAgentRunJob.execute(ctx, buildJobData({ source: AgentRunSource.CHAT })).catch(() => undefined)

        expect(events.map((event) => event.type)).toEqual([AgentEventType.ERROR, AgentEventType.FINISHED])
    })

    it('fails a flow step on a model our credits do not serve with the reason alone, as a user failure', async () => {
        const reason = 'The model "openai/gpt-4o" is not available on Activepieces AI credits. Available models: anthropic/claude-sonnet-4.6'
        const { ctx, resumed } = buildContext(Object.assign(new Error(`RPC [getAgentConfig] handler threw: ENTITY_NOT_FOUND: ${reason}`), {
            apError: { code: ErrorCode.ENTITY_NOT_FOUND, entityType: AI_PROVIDER_ENTITY_TYPES.provider, message: reason },
        }))

        const result = await executeAgentRunJob.execute(ctx, buildJobData({ source: AgentRunSource.FLOW_STEP, flowRunId: 'flow-run-1', waitpointId: 'waitpoint-1' }))

        expect(result.status).toBe(EngineResponseStatus.USER_FAILURE)
        expect(resumed[0].output).toMatchObject({ failure: reason })
    })

    it('tells the chat client the turn failed instead of leaving it streaming', async () => {
        const { ctx, events } = buildContext()

        const result = await executeAgentRunJob.execute(ctx, buildJobData({ source: AgentRunSource.CHAT }))

        expect(result.status).toBe(EngineResponseStatus.USER_FAILURE)
        expect(events.map((event) => event.type)).toEqual([AgentEventType.ERROR, AgentEventType.FINISHED])
    })

    it('tells the client it was a billing failure, so the UI can offer a top-up', async () => {
        const { ctx, events } = buildContext(new Error('You have run out of AI credits'))

        const result = await executeAgentRunJob.execute(ctx, buildJobData({ source: AgentRunSource.CHAT }))

        expect(result.status).toBe(EngineResponseStatus.USER_FAILURE)
        expect(events[0]).toMatchObject({ type: AgentEventType.ERROR, data: { code: ErrorCode.QUOTA_EXCEEDED } })
    })

    it('completes as a user failure when the customer\'s own provider is overloaded, so it is not reported as ours', async () => {
        const overloaded = new RetryError({
            message: 'Failed after 4 attempts',
            reason: 'maxRetriesExceeded',
            errors: [new APICallError({ message: 'This model is currently experiencing high demand.', url: 'https://provider.test/v1/chat', requestBodyValues: {}, statusCode: 503 })],
        })
        const { ctx, events } = buildContext(overloaded)

        const result = await executeAgentRunJob.execute(ctx, buildJobData({ source: AgentRunSource.CHAT }))

        expect(result.status).toBe(EngineResponseStatus.USER_FAILURE)
        expect(events.map((event) => event.type)).toEqual([AgentEventType.ERROR, AgentEventType.FINISHED])
    })

    for (const code of [ErrorCode.VALIDATION, ErrorCode.CHAT_CONTEXT_LIMIT_EXCEEDED]) {
        it(`completes as a user failure when the server rejects the turn with ${code}, so on-call is not paged`, async () => {
            const reason = 'No model in tier "Smart" can run'
            const { ctx, resumed } = buildContext(Object.assign(new Error(`RPC [getAgentConfig] handler threw: ${code}`), {
                apError: { code, message: reason },
            }))

            const result = await executeAgentRunJob.execute(ctx, buildJobData({ source: AgentRunSource.FLOW_STEP, flowRunId: 'flow-run-1', waitpointId: 'waitpoint-1' }))

            expect(result.status).toBe(EngineResponseStatus.USER_FAILURE)
            expect(resumed[0].output).toMatchObject({ failure: reason })
        })
    }

    it('still fails the job on an unrecognised error, so our own bugs are not laundered', async () => {
        const { ctx, events } = buildContext(new Error('Cannot read properties of undefined'))

        await expect(executeAgentRunJob.execute(ctx, buildJobData({ source: AgentRunSource.CHAT }))).rejects.toThrow('Cannot read properties of undefined')

        expect(events.map((event) => event.type)).toEqual([AgentEventType.ERROR, AgentEventType.FINISHED])
    })
})

describe('executeAgentRunJob — the worker does not load the stored history', () => {
    it('asks the server to leave the full history out of the config', async () => {
        const requests: Record<string, unknown>[] = []
        const apiClient = {
            getAgentConfig: (input: Record<string, unknown>) => {
                requests.push(input)
                return Promise.reject(new Error('You have run out of AI credits'))
            },
            saveAgentMessages: () => Promise.resolve(),
            sendAgentEvent: () => Promise.resolve(),
        }
        const ctx = { apiClient, log: noopLogger } as unknown as JobContext

        await executeAgentRunJob.execute(ctx, buildJobData({ source: AgentRunSource.CHAT }))

        expect(requests).toHaveLength(1)
        expect(requests[0]).toMatchObject({ omitAllMessages: true })
    })
})

function capturingContext() {
    const captured: Record<string, unknown>[] = []
    const logged: { fields: unknown, message: unknown }[] = []
    const record = (fields: unknown, message: unknown) => {
        logged.push({ fields, message })
    }
    const logger: Record<string, unknown> = {
        info: record, warn: record, error: record,
        debug: () => undefined, trace: () => undefined, fatal: () => undefined,
    }
    logger.child = (fields: Record<string, unknown>) => {
        captured.push(fields)
        return logger
    }
    const apiClient = {
        getAgentConfig: () => Promise.reject(new ActivepiecesError({
            code: ErrorCode.ENTITY_NOT_FOUND,
            params: { entityId: 'OPENAI', entityType: 'AIProvider' },
        })),
        resumeFlowStep: () => Promise.resolve(),
        saveAgentMessages: () => Promise.resolve(),
        sendAgentEvent: () => Promise.resolve(),
    }
    return { ctx: { apiClient, log: logger } as unknown as JobContext, captured, logged }
}

describe('every line an agent job logs says which surface started it', () => {
    it('carries the source, so a flow-step failure is not inferred from whether flowRun is present', async () => {
        const { ctx, captured } = capturingContext()

        await executeAgentRunJob.execute(ctx, buildJobData({
            source: AgentRunSource.FLOW_STEP,
            flowRunId: 'flow-run-1',
            waitpointId: 'waitpoint-1',
        }))

        expect(captured[0]).toMatchObject({ agentRun: { source: AgentRunSource.FLOW_STEP } })
    })

    it('says CHAT for a real chat job, which omits the field entirely', async () => {
        const { ctx, captured } = capturingContext()

        await executeAgentRunJob.execute(ctx, buildJobData({}))

        expect(captured[0]).toMatchObject({ agentRun: { source: AgentRunSource.CHAT } })
    })

    it('keeps the source on the failure line, which is the one worth filtering', async () => {
        const { ctx, logged } = capturingContext()

        await executeAgentRunJob.execute(ctx, buildJobData({ source: AgentRunSource.FLOW_STEP, flowRunId: 'f1', waitpointId: 'w1' }))

        const failure = logged.find((entry) => String(entry.message).includes('Agent job failed'))
        expect(failure?.fields).toMatchObject({ agentRun: { source: AgentRunSource.FLOW_STEP } })
    })
})
