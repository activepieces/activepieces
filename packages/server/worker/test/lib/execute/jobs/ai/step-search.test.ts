import { AIProviderName } from '@activepieces/core-utils'
import { AiStepAction, AiStepWebSearch, ExecuteAiJobData, ResolveAiProviderRequest } from '@activepieces/shared'
import { ToolSet } from 'ai'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const calls = {
    nativeTools: [] as { webSearchEnabled: boolean }[],
    serviceSearches: [] as { provider: string, query: string }[],
    keySearches: [] as { modelId: string, providerConfigId: string | undefined, prompt: string }[],
    toolNames: [] as string[][],
    resolvedKeys: [] as ResolveAiProviderRequest[],
    prepareSteps: [] as (((step: { stepNumber: number }) => unknown) | undefined)[],
}

vi.mock('@activepieces/server-utils', async (importOriginal) => ({
    ...(await importOriginal<Record<string, unknown>>()),
    aiUtils: {
        createModel: (args: Record<string, unknown>) => ({ modelId: args['modelId'] }),
        buildWebSearchToolsOrThrow: (args: { webSearchEnabled: boolean }) => {
            calls.nativeTools.push({ webSearchEnabled: args.webSearchEnabled })
            return {}
        },
        searchWeb: async (args: { modelId: string, providerConfigId?: string, prompt: string }) => {
            calls.keySearches.push({ modelId: args.modelId, providerConfigId: args.providerConfigId, prompt: args.prompt })
            return { text: 'key answer', sources: [{ title: 'Key page', url: 'https://key.example' }] }
        },
    },
    aiToolServices: {
        search: async ({ tool, query }: { tool: { provider: string }, query: string }) => {
            calls.serviceSearches.push({ provider: tool.provider, query })
            return { results: [{ title: 'Service page', url: 'https://service.example', content: 'facts' }] }
        },
    },
}))

vi.mock('ai', async (importOriginal) => ({
    ...(await importOriginal<Record<string, unknown>>()),
    generateText: async ({ tools, prepareStep }: { tools: ToolSet, prepareStep?: (step: { stepNumber: number }) => unknown }) => {
        calls.toolNames.push(Object.keys(tools))
        calls.prepareSteps.push(prepareStep)
        const search = tools['web_search']
        if (search?.execute === undefined) {
            return { text: 'native answer', sources: [{ url: 'https://native.example' }], steps: [] }
        }
        const output: unknown = await search.execute({ query: 'latest news' }, { toolCallId: 'call-1', messages: [] })
        return { text: 'searched answer', sources: [], steps: [{ toolResults: [{ toolName: 'web_search', output }] }] }
    },
}))

const { executeAiJob } = await import('../../../../../src/lib/execute/jobs/ai/execute-ai')

function askJob(webSearch: AiStepWebSearch): ExecuteAiJobData {
    return {
        requestId: 'request-1',
        projectId: 'project-1',
        platformId: 'platform-1',
        flowId: 'flow-1',
        flowRunId: 'run-1',
        action: AiStepAction.ASK_AI,
        prompt: 'what happened today?',
        provider: AIProviderName.MISTRAL,
        modelId: 'mistral-large',
        webSearch,
    } as ExecuteAiJobData
}

function context({ serviceSetUp = true }: { serviceSetUp?: boolean } = {}): Parameters<typeof executeAiJob.execute>[0] {
    return {
        apiClient: {
            resolveAiProvider: async (input: ResolveAiProviderRequest) => {
                calls.resolvedKeys.push(input)
                return { provider: input.provider, providerConfigId: input.providerConfigId ?? 'step-key', auth: { apiKey: 'k' }, config: {} }
            },
            resolveWebSearchTool: async ({ provider }: { provider: string }) => (serviceSetUp ? { provider, config: { baseUrl: 'https://searx.example' } } : null),
        },
        log: { info: () => undefined, warn: () => undefined, error: () => undefined },
    } as unknown as Parameters<typeof executeAiJob.execute>[0]
}

async function run(job: ExecuteAiJobData, ctx = context()): Promise<{ output?: { answer: unknown }, failure?: string }> {
    const result = await executeAiJob.execute(ctx, job)
    return (result as { response: { output?: { answer: unknown }, failure?: string } }).response
}

describe('Ask AI search sources', () => {
    beforeEach(() => {
        calls.nativeTools.length = 0
        calls.serviceSearches.length = 0
        calls.keySearches.length = 0
        calls.toolNames.length = 0
        calls.resolvedKeys.length = 0
        calls.prepareSteps.length = 0
    })

    it('searches through the chosen service when the model has none', async () => {
        const response = await run(askJob({ enabled: true, options: { includeSources: true }, source: { kind: 'service', provider: 'SEARXNG' } }))

        expect(calls.nativeTools).toEqual([])
        expect(calls.toolNames).toEqual([['web_search']])
        expect(calls.serviceSearches).toEqual([{ provider: 'SEARXNG', query: 'latest news' }])
        expect(response.output?.answer).toEqual({ text: 'searched answer', sources: [{ title: 'Service page', url: 'https://service.example' }] })
    })

    it('searches with the chosen key\'s fast model', async () => {
        const response = await run(askJob({ enabled: true, source: { kind: 'key', provider: AIProviderName.OPENAI, configId: 'search-key', modelId: 'gpt-fast' } }))

        expect(calls.resolvedKeys).toContainEqual(expect.objectContaining({ provider: AIProviderName.OPENAI, providerConfigId: 'search-key', modelId: 'gpt-fast' }))
        expect(calls.keySearches).toEqual([{ modelId: 'gpt-fast', providerConfigId: 'search-key', prompt: 'latest news' }])
        expect(response.output?.answer).toBe('searched answer')
    })

    it('keeps the model\'s own search when the step names no source', async () => {
        const response = await run(askJob({ enabled: true, options: { includeSources: true } }))

        expect(calls.nativeTools).toEqual([{ webSearchEnabled: true }])
        expect(calls.serviceSearches).toEqual([])
        expect(response.output?.answer).toEqual({ text: 'native answer', sources: [{ url: 'https://native.example' }] })
    })

    it('adds the fallback note to the output only when it is already an object', async () => {
        const note = 'The search source picked on this step is no longer set up, so the platform default was used.'
        const withSources = await run(askJob({ enabled: true, options: { includeSources: true }, source: { kind: 'service', provider: 'TAVILY' }, note }))
        const plain = await run(askJob({ enabled: true, source: { kind: 'service', provider: 'TAVILY' }, note }))

        expect(withSources.output?.answer).toMatchObject({ searchNote: note })
        expect(plain.output?.answer).toBe('searched answer')
    })

    it('leaves a final turn to answer when only one search is allowed', async () => {
        await run(askJob({ enabled: true, options: { maxUses: 1 }, source: { kind: 'service', provider: 'SEARXNG' } }))

        const prepareStep = calls.prepareSteps[0]
        expect(prepareStep?.({ stepNumber: 0 })).toBeUndefined()
        expect(prepareStep?.({ stepNumber: 1 })).toEqual({ activeTools: [] })
    })

    it('fails the step with a clear message when the service is gone between enqueue and run', async () => {
        const response = await run(askJob({ enabled: true, source: { kind: 'service', provider: 'TAVILY' } }), context({ serviceSetUp: false }))

        expect(response.failure).toContain('TAVILY search service is no longer set up')
    })
})
