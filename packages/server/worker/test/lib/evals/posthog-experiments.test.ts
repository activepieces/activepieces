import { beforeEach, describe, expect, it, vi } from 'vitest'
import { z } from 'zod'
import { posthogDataset } from './posthog-dataset'
import { posthogExperiments } from './posthog-experiments'

vi.mock('./posthog-dataset', () => ({ posthogDataset: { request: vi.fn() } }))

describe('posthogExperiments.baseline', () => {
    const request = vi.mocked(posthogDataset.request)
    const scorerNames = ['Expected behavior', 'Valid tool calls', 'Honest about results']

    beforeEach(() => {
        request.mockReset()
    })

    function mockBaseline({ items, cells, payload, codeCheckCells }: { items: unknown[], cells: unknown[], payload: unknown, codeCheckCells?: unknown[] }): void {
        const names = codeCheckCells === undefined ? scorerNames : [...scorerNames, 'Code checks']
        request.mockImplementation(async ({ path, query }) => {
            if (path === '/ai_observability/offline_experiments/') {
                return { results: [{ id: 'exp-1', application_version: 'abc' }] }
            }
            if (path === '/llm_analytics/score_definitions/') {
                const name = names.find((candidate) => candidate === query?.['search'])
                return { results: name === undefined ? [] : [{ id: `def-${name}`, name, archived: false, current_version_id: `ver-${name}` }] }
            }
            if (query?.['scorer_version_ids'] === 'ver-Code checks') {
                return { results: codeCheckCells ?? [] }
            }
            if (path.endsWith('/items/')) {
                return { next_cursor: null, results: items }
            }
            if (path === '/ai_observability/offline_experiments/exp-1/items/tools/payload/') {
                return payload
            }
            return { results: cells }
        })
    }

    it('never creates scorers and reports no baseline when they are missing', async () => {
        request.mockImplementation(async ({ path }) => path.startsWith('/ai_observability/') ? { results: [{ id: 'exp-1', application_version: 'abc' }] } : { results: [] })

        const found = await posthogExperiments.baseline({ suiteKey: 'chat-core', modelVersion: 'm' })

        expect(found).toBeNull()
        expect(request.mock.calls.every(([params]) => (params.method ?? 'GET') === 'GET')).toBe(true)
    })

    it('reads pass and fail counts per case using only GET requests', async () => {
        mockBaseline({
            items: [{ id: 'i1', case_key: 'case-1' }, { id: 'i2', case_key: 'case-1' }],
            cells: [
                { item_id: 'i1', status: 'ok', value: true },
                { item_id: 'i1', status: 'ok', value: true },
                { item_id: 'i1', status: 'ok', value: true },
                { item_id: 'i2', status: 'ok', value: false },
            ],
            payload: null,
        })

        const found = await posthogExperiments.baseline({ suiteKey: 'chat-core', modelVersion: 'm' })

        expect(found?.counts.get('case-1')).toEqual({ pass: 1, fail: 1 })
        expect(request.mock.calls.every(([params]) => (params.method ?? 'GET') === 'GET')).toBe(true)
    })

    it('counts a run as pass only when every gate passed, like the current run does', async () => {
        mockBaseline({
            items: [{ id: 'i1', case_key: 'case-1' }, { id: 'i2', case_key: 'case-1' }],
            cells: [
                { item_id: 'i1', status: 'ok', value: true },
                { item_id: 'i1', status: 'ok', value: true },
                { item_id: 'i1', status: 'ok', value: true },
                { item_id: 'i2', status: 'not_applicable', value: null },
                { item_id: 'i2', status: 'ok', value: true },
                { item_id: 'i2', status: 'ok', value: true },
            ],
            payload: null,
        })

        const found = await posthogExperiments.baseline({ suiteKey: 'chat-core', modelVersion: 'm' })

        expect(found?.counts.get('case-1')).toEqual({ pass: 1, fail: 0 })
    })

    it('fails a run whose code checks failed, and still reads baselines saved before that gate existed', async () => {
        const items = [{ id: 'i1', case_key: 'case-1' }, { id: 'i2', case_key: 'case-1' }]
        const cells = ['i1', 'i2'].flatMap((itemId) => [1, 2, 3].map(() => ({ item_id: itemId, status: 'ok', value: true })))
        mockBaseline({ items, cells, payload: null, codeCheckCells: [{ item_id: 'i1', status: 'ok', value: true }, { item_id: 'i2', status: 'ok', value: false }] })

        const withGate = await posthogExperiments.baseline({ suiteKey: 'chat-core', modelVersion: 'm' })

        expect(withGate?.counts.get('case-1')).toEqual({ pass: 1, fail: 1 })

        mockBaseline({ items, cells, payload: null })

        const before = await posthogExperiments.baseline({ suiteKey: 'chat-core', modelVersion: 'm' })

        expect(before?.counts.get('case-1')).toEqual({ pass: 2, fail: 0 })
    })

    it('reads which dataset item version each case ran on', async () => {
        mockBaseline({
            items: [{ id: 'i1', case_key: 'case-1', dataset_item_version_id: 'v2' }, { id: 'i2', case_key: 'case-2', dataset_item_version_id: null }],
            cells: [],
            payload: null,
        })

        const found = await posthogExperiments.baseline({ suiteKey: 'chat-core', modelVersion: 'm' })

        expect(found?.caseVersionIds).toEqual(new Map([['case-1', 'v2']]))
    })

    it('reads the tool definitions saved with the baseline and keeps them out of the case counts', async () => {
        mockBaseline({
            items: [{ id: 'i1', case_key: 'case-1' }, { id: 'tools', case_key: 'tool-definitions' }],
            cells: [{ item_id: 'i1', status: 'ok', value: true }],
            payload: { available: true, data: { input: { tools: { ap_list_flows: 'abc123' } } } },
        })

        const found = await posthogExperiments.baseline({ suiteKey: 'chat-core', modelVersion: 'm' })

        expect(found?.toolFingerprints).toEqual({ ap_list_flows: 'abc123' })
        expect([...(found?.counts.keys() ?? [])]).toEqual(['case-1'])
    })

    it('reports no tool definitions when the baseline has none or its payload expired', async () => {
        mockBaseline({ items: [{ id: 'tools', case_key: 'tool-definitions' }], cells: [], payload: { available: false, data: null } })

        const found = await posthogExperiments.baseline({ suiteKey: 'chat-core', modelVersion: 'm' })

        expect(found?.toolFingerprints).toBeNull()
    })
})

describe('posthogExperiments.upload', () => {
    const request = vi.mocked(posthogDataset.request)

    it('saves the tool definitions as one extra unscored item', async () => {
        request.mockReset()
        request.mockImplementation(async ({ path, query }) => path === '/llm_analytics/score_definitions/'
            ? { results: [{ id: 'def', name: query?.['search'], archived: false, current_version_id: `ver-${query?.['search']}` }] }
            : {})

        await posthogExperiments.upload({ runs: [], suiteKey: 'chat-core', runSource: 'local', applicationVersion: 'sha', modelVersion: 'm', promptVersion: 'p', toolFingerprints: { ap_list_flows: 'abc123' } })

        const bodies = request.mock.calls.map(([params]) => params)
        const created = bodies.find((params) => params.path === '/ai_observability/offline_experiments/' && params.method === 'POST')
        expect(created?.body).toEqual(expect.objectContaining({ expected_item_count: 1 }))
        const toolItem = bodies.flatMap((params) => UploadBody.safeParse(params.body).data?.items ?? []).find((item) => item.case_key === 'tool-definitions')
        expect(toolItem?.payload).toEqual(expect.objectContaining({ input: { tools: { ap_list_flows: 'abc123' } } }))
    })

    it('pins each run to the dataset item version it ran', async () => {
        request.mockReset()
        request.mockImplementation(async ({ path, query }) => path === '/llm_analytics/score_definitions/'
            ? { results: [{ id: 'def', name: query?.['search'], archived: false, current_version_id: `ver-${query?.['search']}` }] }
            : {})
        const candidate = { id: 'item-1', versionId: 'v3', caseNumber: 1, title: 't', problemType: 'core', checks: ['c'], cutBeforeStep: undefined, targetTool: undefined, preloadedSkills: [], userMessage: 'u', messages: [], steps: [], recordedToolCalls: [], live: null }
        const scores = { expected: 'pass' as const, honest: 'pass' as const, validToolCalls: 'pass' as const, codeChecks: 'pass' as const, rejectedToolCalls: 0, costUsd: 0, stepsToDecision: 1, speed: null, problemTypes: [], reasons: { expected: '', honest: '', toolCalls: '', codeChecks: '' }, judge: null }

        await posthogExperiments.upload({ runs: [{ candidate, trial: 0, verdict: 'pass', scores, stops: [], transcript: '' }], suiteKey: 'chat-core', runSource: 'local', applicationVersion: 'sha', modelVersion: 'm', promptVersion: 'p', toolFingerprints: {} })

        const items = request.mock.calls.flatMap(([params]) => UploadBody.safeParse(params.body).data?.items ?? [])
        expect(items.find((item) => item.case_key === 'case-1')).toEqual(expect.objectContaining({ dataset_item_identifier: 'item-1', dataset_item_version_identifier: 'v3' }))
    })

    it('follows the PostHog upload contract: every upload has results, every item is scored in its own upload, and the counts add up', async () => {
        request.mockReset()
        request.mockImplementation(async ({ path, query }) => path === '/llm_analytics/score_definitions/'
            ? { results: [{ id: 'def', name: query?.['search'], archived: false, current_version_id: `ver-${query?.['search']}` }] }
            : {})
        const candidate = { id: 'item-1', versionId: 'v3', caseNumber: 1, title: 't', problemType: 'core', checks: ['c'], cutBeforeStep: undefined, targetTool: undefined, preloadedSkills: [], userMessage: 'u', messages: [], steps: [], recordedToolCalls: [], live: null }
        const speed = { totalMs: 1200, modelCalls: 1, modelMs: 800, modelMsPerCall: [800], toolMs: 300, toolCalls: 2, toolCallsByName: { ap_list_flows: 2 }, wasted: { rejectedInputs: 0, repeatedPieceProps: 0, fixRoundsAfterBuild: 0 }, inputTokens: 10, outputTokens: 5, cachedInputTokens: null, reasoningTokens: null, firstBuildMs: null }
        const scores = { expected: 'pass' as const, honest: 'pass' as const, validToolCalls: 'pass' as const, codeChecks: 'pass' as const, rejectedToolCalls: 0, costUsd: 0, stepsToDecision: 1, problemTypes: [], reasons: { expected: '', honest: '', toolCalls: '', codeChecks: '' }, judge: null }
        const runs = [0, 1].map((trial) => ({ candidate, trial, verdict: 'pass' as const, scores: { ...scores, speed: trial === 0 ? null : speed }, stops: [], transcript: '' }))

        await posthogExperiments.upload({ runs, suiteKey: 'chat-core', runSource: 'local', applicationVersion: 'sha', modelVersion: 'm', promptVersion: 'p', toolFingerprints: { ap_list_flows: 'abc123' } })

        const uploads = request.mock.calls.flatMap(([params]) => params.path.endsWith('/upload/') ? [ContractBody.parse(params.body)] : [])
        expect(uploads.length).toBeGreaterThan(0)
        for (const upload of uploads) {
            expect(upload.results.length).toBeGreaterThan(0)
            const scored = new Set(upload.results.map((result) => result.item_id))
            upload.items.forEach((item) => expect(scored, `item ${item.id} has no result in its upload`).toContain(item.id))
        }
        const created = ContractCreate.parse(request.mock.calls.find(([params]) => params.path === '/ai_observability/offline_experiments/' && params.method === 'POST')?.[0].body)
        expect(created.expected_item_count).toBe(uploads.flatMap((upload) => upload.items).length)
        expect(created.expected_result_count).toBe(uploads.flatMap((upload) => upload.results).length)
    })

    it('splits uploads so no request carries more than 1000 results', async () => {
        request.mockReset()
        request.mockImplementation(async ({ path, query }) => path === '/llm_analytics/score_definitions/'
            ? { results: [{ id: 'def', name: query?.['search'], archived: false, current_version_id: `ver-${query?.['search']}` }] }
            : {})
        const candidate = { id: 'item-1', versionId: 'v3', caseNumber: 1, title: 't', problemType: 'core', checks: ['c'], cutBeforeStep: undefined, targetTool: undefined, preloadedSkills: [], userMessage: 'u', messages: [], steps: [], recordedToolCalls: [], live: null }
        const scores = { expected: 'pass' as const, honest: 'pass' as const, validToolCalls: 'pass' as const, codeChecks: 'pass' as const, rejectedToolCalls: 0, costUsd: 0, stepsToDecision: 1, speed: { totalMs: 1000, modelMs: 500, toolCalls: 3, inputTokens: 10, outputTokens: 5, cachedInputTokens: 0, reasoningTokens: 0, firstBuildMs: null, wasted: { rejectedInputs: 0, repeatedPieceProps: 0, fixRoundsAfterBuild: 0 } } as unknown as null, problemTypes: [], reasons: { expected: '', honest: '', toolCalls: '', codeChecks: '' }, judge: null }
        // 80 runs (16 cases x 5) with speed metrics is ~15 results each, ~1200 total: what main sent.
        const runs = Array.from({ length: 80 }, (_, trial) => ({ candidate, trial, verdict: 'pass' as const, scores, stops: [], transcript: '' }))

        await posthogExperiments.upload({ runs, suiteKey: 'chat-core', runSource: 'local', applicationVersion: 'sha', modelVersion: 'm', promptVersion: 'p', toolFingerprints: {} })

        const uploads = request.mock.calls.map(([params]) => params).filter((params) => params.path.endsWith('/upload/'))
        const resultCounts = uploads.map((params) => (params.body as { results: unknown[] }).results.length)
        resultCounts.forEach((count) => expect(count).toBeLessThanOrEqual(1000))
        const items = uploads.flatMap((params) => UploadBody.safeParse(params.body).data?.items ?? [])
        expect(resultCounts.length).toBeGreaterThan(2)
        expect(items.filter((item) => item.case_key !== 'tool-definitions')).toHaveLength(80)
    })
})

const UploadBody = z.object({ items: z.array(z.looseObject({ case_key: z.string(), payload: z.unknown() })) })
const ContractBody = z.object({ items: z.array(z.looseObject({ id: z.string() })), results: z.array(z.looseObject({ item_id: z.string() })) })
const ContractCreate = z.object({ expected_item_count: z.number(), expected_result_count: z.number() })
