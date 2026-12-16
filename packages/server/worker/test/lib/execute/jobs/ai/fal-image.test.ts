import { AiStepAction, ExecuteAiJobData } from '@activepieces/shared'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const calls = {
    generated: [] as { provider: string, apiKey?: string, modelId: string, prompt: string }[],
    saved: [] as { fileName: string, bytes: number }[],
    inputImages: [] as { base64: string, mimeType: string }[],
}

vi.mock('@activepieces/server-utils', async (importOriginal) => ({
    ...(await importOriginal<Record<string, unknown>>()),
    aiToolServices: {
        generateImage: async ({ tool, modelId, prompt }: { tool: { provider: string, apiKey?: string }, modelId: string, prompt: string }) => {
            calls.generated.push({ provider: tool.provider, apiKey: tool.apiKey, modelId, prompt })
            return { bytes: Buffer.from('png-bytes'), mediaType: 'image/png' }
        },
    },
}))

vi.mock('../../../../../src/lib/execute/jobs/ai/ai-files', () => ({
    resolveAiFiles: async () => calls.inputImages,
}))

const { executeAiJob } = await import('../../../../../src/lib/execute/jobs/ai/execute-ai')

function falJob(): ExecuteAiJobData {
    return {
        requestId: 'request-1',
        projectId: 'project-1',
        platformId: 'platform-1',
        flowId: 'flow-1',
        flowRunId: 'run-1',
        action: AiStepAction.GENERATE_IMAGE,
        prompt: 'a watercolor fox',
        modelId: 'fal-ai/recraft-v3',
        imageService: { provider: 'fal' },
    } as ExecuteAiJobData
}

function context({ falSetUp = true }: { falSetUp?: boolean } = {}): Parameters<typeof executeAiJob.execute>[0] {
    return {
        apiClient: {
            resolveAiToolService: async ({ provider }: { provider: string }) => (falSetUp ? { provider, apiKey: 'fal-key' } : null),
            saveFlowStepFile: async ({ fileName, data }: { fileName: string, data: Buffer }) => {
                calls.saved.push({ fileName, bytes: data.length })
                return { url: 'https://files.example/image.png' }
            },
            resolveAiProvider: async () => {
                throw new Error('a fal step must not resolve an AI key')
            },
        },
        log: { info: () => undefined, warn: () => undefined, error: () => undefined },
    } as unknown as Parameters<typeof executeAiJob.execute>[0]
}

async function run(ctx = context()): Promise<{ output?: { answer: unknown }, failure?: string }> {
    const result = await executeAiJob.execute(ctx, falJob())
    return (result as { response: { output?: { answer: unknown }, failure?: string } }).response
}

describe('Generate Image on fal.ai', () => {
    beforeEach(() => {
        calls.generated.length = 0
        calls.saved.length = 0
        calls.inputImages.length = 0
    })

    it('generates through fal', async () => {
        const response = await run()

        expect(calls.generated).toEqual([{ provider: 'fal', apiKey: 'fal-key', modelId: 'fal-ai/recraft-v3', prompt: 'a watercolor fox' }])
        expect(calls.saved).toEqual([{ fileName: 'image.png', bytes: 9 }])
        expect(response.output?.answer).toBe('https://files.example/image.png')
    })

    it('refuses input images on fal', async () => {
        calls.inputImages.push({ base64: 'aGk=', mimeType: 'image/png' })

        const response = await run()

        expect(response.failure).toContain('make new images only')
        expect(calls.generated).toEqual([])
    })

    it('fails clearly when fal is gone between enqueue and run', async () => {
        const response = await run(context({ falSetUp: false }))

        expect(response.failure).toContain('fal is no longer set up')
    })
})
