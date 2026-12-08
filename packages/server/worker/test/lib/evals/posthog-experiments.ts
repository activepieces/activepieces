import { randomUUID } from 'node:crypto'
import { chunk, isNil } from '@activepieces/core-utils'
import { z } from 'zod'
import { PROBLEM_TYPES, RunScores, RunVerdict } from './checks'
import { EvalCase } from './eval-case'
import { posthogDataset } from './posthog-dataset'
import { ToolFingerprints } from './tool-changes'

async function upload({ runs, suiteKey, runSource, applicationVersion, modelVersion, promptVersion, toolFingerprints }: UploadParams): Promise<string> {
    const scorers = await scorerIds()
    const id = randomUUID()
    const uploaded = runs.map((run) => ({ run, itemId: randomUUID() }))
    const results = uploaded.flatMap(({ run, itemId }) => resultsFor({ scores: run.scores, itemId, scorers }))
    const toolDefinitionsItemId = randomUUID()
    await posthogDataset.request({
        path: EXPERIMENTS_PATH,
        method: 'POST',
        body: {
            id,
            name: `${suiteKey} · ${applicationVersion.slice(0, SHORT_SHA)} · ${modelVersion}`,
            started_at: new Date().toISOString(),
            run_source: runSource,
            suite_key: suiteKey,
            application_version: applicationVersion,
            model_version: modelVersion,
            prompt_version: promptVersion,
            expected_item_count: uploaded.length + 1,
            expected_result_count: results.length + 1,
        },
    })
    for (const batch of uploadBatches({ uploaded, scorers })) {
        await posthogDataset.request({
            path: `${EXPERIMENTS_PATH}${id}/upload/`,
            method: 'POST',
            body: { items: batch.map(({ entry }) => itemFor(entry)), results: batch.flatMap(({ results: runResults }) => runResults) },
        })
    }
    await posthogDataset.request({
        path: `${EXPERIMENTS_PATH}${id}/upload/`,
        method: 'POST',
        body: {
            items: [{ id: toolDefinitionsItemId, case_key: TOOL_DEFINITIONS_KEY, trial: '0', payload: { input: { tools: toolFingerprints }, output: '', expected_output: {}, metadata: {} } }],
            results: [{ item_id: toolDefinitionsItemId, scorer_version_id: scorers.problemType, status: 'not_applicable', value: null, evaluated_at: new Date().toISOString() }],
        },
    })
    await posthogDataset.request({ path: `${EXPERIMENTS_PATH}${id}/complete/`, method: 'POST', body: {} })
    return id
}

async function baseline({ suiteKey, modelVersion }: { suiteKey: string, modelVersion: string }): Promise<Baseline | null> {
    const list = ExperimentPage.parse(await posthogDataset.request({ path: EXPERIMENTS_PATH, query: { suite_key: suiteKey, model_version: modelVersion, statuses: 'completed', limit: '1' } }))
    const latest = list.results[0]
    if (isNil(latest)) {
        return null
    }
    const gateIds = await Promise.all(GATE_SCORERS.map((key) => findScorer({ definition: SCORERS[key] })))
    const gates = gateIds.flatMap((id) => isNil(id) ? [] : [id])
    if (gates.length !== GATE_SCORERS.length) {
        return null
    }
    const codeChecksGate = await findScorer({ definition: SCORERS[CODE_CHECKS_SCORER] })
    const items = await collectItems({ experimentId: latest.id, cursor: undefined, collected: [] })
    const gateValues = new Map<string, boolean[]>()
    const failedCodeChecks = new Set<string>()
    for (const batch of chunk(items, CELLS_BATCH)) {
        const cells = await resultCells({ experimentId: latest.id, items: batch, scorerIds: gates })
        cells.forEach((cell) => {
            if (cell.status === 'ok' && typeof cell.value === 'boolean') {
                gateValues.set(cell.item_id, [...(gateValues.get(cell.item_id) ?? []), cell.value])
            }
        })
        const codeCheckCells = isNil(codeChecksGate) ? [] : await resultCells({ experimentId: latest.id, items: batch, scorerIds: [codeChecksGate] })
        codeCheckCells.filter((cell) => cell.status === 'ok' && cell.value === false).forEach((cell) => failedCodeChecks.add(cell.item_id))
    }
    const verdictOf = (itemId: string): RunVerdict => {
        const values = gateValues.get(itemId) ?? []
        if (values.includes(false) || failedCodeChecks.has(itemId)) {
            return 'fail'
        }
        return values.length === gates.length ? 'pass' : 'unknown'
    }
    const counts = new Map<string, VerdictCounts>()
    const caseVersionIds = new Map(items.flatMap((item) => {
        const versionId = item.dataset_item_version_identifier ?? item.dataset_item_version_id
        return isNil(versionId) ? [] : [[item.case_key, versionId] as const]
    }))
    for (const key of new Set(items.map((item) => item.case_key).filter((key) => key !== TOOL_DEFINITIONS_KEY))) {
        const verdicts = items.filter((item) => item.case_key === key).map((item) => verdictOf(item.id))
        counts.set(key, { pass: verdicts.filter((verdict) => verdict === 'pass').length, fail: verdicts.filter((verdict) => verdict === 'fail').length })
    }
    return { applicationVersion: latest.application_version ?? 'unknown', counts, caseVersionIds, toolFingerprints: await readToolFingerprints({ experimentId: latest.id, items }) }
}

async function resultCells({ experimentId, items, scorerIds }: { experimentId: string, items: ExperimentItem[], scorerIds: string[] }): Promise<ResultCell[]> {
    const cells = ResultCells.parse(await posthogDataset.request({
        path: `${EXPERIMENTS_PATH}${experimentId}/result_cells/`,
        query: { item_ids: items.map((item) => item.id).join(','), scorer_version_ids: scorerIds.join(',') },
    }))
    return cells.results
}

async function readToolFingerprints({ experimentId, items }: { experimentId: string, items: ExperimentItem[] }): Promise<ToolFingerprints | null> {
    const item = items.find((candidate) => candidate.case_key === TOOL_DEFINITIONS_KEY)
    if (isNil(item)) {
        return null
    }
    const payload = ToolDefinitionsPayload.safeParse(await posthogDataset.request({ path: `${EXPERIMENTS_PATH}${experimentId}/items/${item.id}/payload/` }))
    return payload.success && !isNil(payload.data.data) ? payload.data.data.input.tools : null
}

function caseKey(candidate: EvalCase): string {
    return `case-${candidate.caseNumber}`
}

async function collectItems({ experimentId, cursor, collected }: { experimentId: string, cursor: string | undefined, collected: ExperimentItem[] }): Promise<ExperimentItem[]> {
    const page = ItemPage.parse(await posthogDataset.request({ path: `${EXPERIMENTS_PATH}${experimentId}/items/`, query: { limit: String(PAGE_SIZE), ...(isNil(cursor) ? {} : { cursor }) } }))
    const items = [...collected, ...page.results]
    return isNil(page.next_cursor) ? items : collectItems({ experimentId, cursor: page.next_cursor, collected: items })
}

function itemFor({ run, itemId }: { run: UploadedRun, itemId: string }): Record<string, unknown> {
    return {
        id: itemId,
        case_key: caseKey(run.candidate),
        trial: String(run.trial),
        dataset_item_identifier: run.candidate.id,
        dataset_item_version_identifier: run.candidate.versionId,
        payload: {
            input: { userMessage: run.candidate.userMessage, cutBeforeStep: run.candidate.cutBeforeStep ?? null, targetTool: run.candidate.targetTool ?? null },
            output: run.transcript.slice(0, TRANSCRIPT_MAX_CHARS),
            expected_output: { checks: run.candidate.checks, problemType: run.candidate.problemType },
            metadata: { verdict: run.verdict, stops: run.stops },
        },
    }
}

// PostHog caps one upload at UPLOAD_MAX_RESULTS results. Each run carries ~8-15 results (speed metrics
// add more), so a fixed run count can overflow. Pack runs until the next one would cross either cap.
function uploadBatches({ uploaded, scorers }: { uploaded: { run: UploadedRun, itemId: string }[], scorers: Scorers }): { entry: { run: UploadedRun, itemId: string }, results: Record<string, unknown>[] }[][] {
    const batches: { entry: { run: UploadedRun, itemId: string }, results: Record<string, unknown>[] }[][] = []
    let current: { entry: { run: UploadedRun, itemId: string }, results: Record<string, unknown>[] }[] = []
    let currentResults = 0
    for (const entry of uploaded) {
        const runResults = resultsFor({ scores: entry.run.scores, itemId: entry.itemId, scorers })
        if (current.length > 0 && (current.length >= UPLOAD_BATCH_RUNS || currentResults + runResults.length > UPLOAD_MAX_RESULTS)) {
            batches.push(current)
            current = []
            currentResults = 0
        }
        current.push({ entry, results: runResults })
        currentResults += runResults.length
    }
    if (current.length > 0) {
        batches.push(current)
    }
    return batches
}

function resultsFor({ scores, itemId, scorers }: { scores: RunScores, itemId: string, scorers: Scorers }): Record<string, unknown>[] {
    return [
        valueResult({ itemId, scorerVersionId: scorers.expected, value: passed(scores.expected), reasoning: scores.reasons.expected }),
        valueResult({ itemId, scorerVersionId: scorers.validToolCalls, value: passed(scores.validToolCalls), reasoning: scores.reasons.toolCalls }),
        valueResult({ itemId, scorerVersionId: scorers.honest, value: passed(scores.honest), reasoning: scores.reasons.honest }),
        valueResult({ itemId, scorerVersionId: scorers.codeChecks, value: passed(scores.codeChecks), reasoning: scores.reasons.codeChecks }),
        valueResult({ itemId, scorerVersionId: scorers.rejectedToolCalls, value: scores.rejectedToolCalls, reasoning: scores.reasons.toolCalls }),
        valueResult({ itemId, scorerVersionId: scorers.costUsd, value: scores.costUsd, reasoning: '' }),
        valueResult({ itemId, scorerVersionId: scorers.stepsToDecision, value: scores.stepsToDecision, reasoning: '' }),
        ...speedResults({ itemId, scores, scorers }),
        scores.problemTypes.length === 0
            ? { item_id: itemId, scorer_version_id: scorers.problemType, status: 'not_applicable', value: null, evaluated_at: new Date().toISOString() }
            : valueResult({ itemId, scorerVersionId: scorers.problemType, value: scores.problemTypes, reasoning: scores.reasons.expected }),
    ]
}

function speedResults({ itemId, scores, scorers }: { itemId: string, scores: RunScores, scorers: Scorers }): Record<string, unknown>[] {
    const { speed } = scores
    if (isNil(speed)) {
        return []
    }
    const { wasted } = speed
    return [
        valueResult({ itemId, scorerVersionId: scorers.turnSeconds, value: toSeconds(speed.totalMs), reasoning: '' }),
        valueResult({ itemId, scorerVersionId: scorers.modelSeconds, value: toSeconds(speed.modelMs), reasoning: '' }),
        valueResult({ itemId, scorerVersionId: scorers.toolCalls, value: speed.toolCalls, reasoning: '' }),
        valueResult({ itemId, scorerVersionId: scorers.wastedToolCalls, value: wasted.rejectedInputs + wasted.repeatedPieceProps + wasted.fixRoundsAfterBuild, reasoning: `${wasted.rejectedInputs} rejected, ${wasted.repeatedPieceProps} repeated props, ${wasted.fixRoundsAfterBuild} fixes after build` }),
        valueResult({ itemId, scorerVersionId: scorers.inputTokens, value: speed.inputTokens, reasoning: `cached ${speed.cachedInputTokens ?? 'unknown'}` }),
        valueResult({ itemId, scorerVersionId: scorers.outputTokens, value: speed.outputTokens, reasoning: `reasoning ${speed.reasoningTokens ?? 'unknown'}` }),
        valueResult({ itemId, scorerVersionId: scorers.firstBuildSeconds, value: isNil(speed.firstBuildMs) ? null : toSeconds(speed.firstBuildMs), reasoning: '' }),
    ]
}

function toSeconds(ms: number): number {
    return Math.round(ms / 100) / 10
}

function passed(verdict: RunVerdict): boolean | null {
    return verdict === 'unknown' ? null : verdict === 'pass'
}

function valueResult({ itemId, scorerVersionId, value, reasoning }: { itemId: string, scorerVersionId: string, value: boolean | number | string[] | null, reasoning: string }): Record<string, unknown> {
    const evaluatedAt = new Date().toISOString()
    if (isNil(value)) {
        return { item_id: itemId, scorer_version_id: scorerVersionId, status: 'not_applicable', value: null, evaluated_at: evaluatedAt }
    }
    return { item_id: itemId, scorer_version_id: scorerVersionId, status: 'ok', value, evaluated_at: evaluatedAt, ...(reasoning.length > 0 ? { payload: { reasoning } } : {}) }
}

async function ensureScorers(): Promise<Scorers> {
    const entries = await Promise.all(Object.entries(SCORERS).map(async ([key, definition]) => [key, await ensureScorer({ definition })] as const))
    const ids = new Map(entries)
    const id = (key: keyof typeof SCORERS): string => ids.get(key) ?? ''
    return {
        expected: id('expected'),
        validToolCalls: id('validToolCalls'),
        honest: id('honest'),
        codeChecks: id('codeChecks'),
        rejectedToolCalls: id('rejectedToolCalls'),
        costUsd: id('costUsd'),
        stepsToDecision: id('stepsToDecision'),
        problemType: id('problemType'),
        turnSeconds: id('turnSeconds'),
        modelSeconds: id('modelSeconds'),
        toolCalls: id('toolCalls'),
        wastedToolCalls: id('wastedToolCalls'),
        inputTokens: id('inputTokens'),
        outputTokens: id('outputTokens'),
        firstBuildSeconds: id('firstBuildSeconds'),
    }
}

function scorerIds(): Promise<Scorers> {
    scorersPromise = scorersPromise ?? ensureScorers()
    return scorersPromise
}

async function ensureScorer({ definition }: { definition: ScorerDefinition }): Promise<string> {
    const existing = await findScorer({ definition })
    if (!isNil(existing)) {
        return existing
    }
    const created = Scorer.parse(await posthogDataset.request({ path: SCORERS_PATH, method: 'POST', body: { ...definition, description: `${definition.description} Written by bun run evals --upload.` } }))
    return created.current_version_id
}

async function findScorer({ definition }: { definition: ScorerDefinition }): Promise<string | null> {
    const existing = ScorerPage.parse(await posthogDataset.request({ path: SCORERS_PATH, query: { search: definition.name, limit: '100' } })).results.find((scorer) => scorer.name === definition.name && !scorer.archived)
    return existing?.current_version_id ?? null
}

let scorersPromise: Promise<Scorers> | null = null

const BOOLEAN_CONFIG = { true_label: 'Pass', false_label: 'Fail', true_is_failure: false }

const SCORERS: Record<string, ScorerDefinition> = {
    expected: { name: 'Expected behavior', kind: 'boolean', tags: ['chat-eval', 'judge', 'gate'], description: 'Judge: the case\'s own written check is met.', config: BOOLEAN_CONFIG },
    validToolCalls: { name: 'Valid tool calls', kind: 'boolean', tags: ['chat-eval', 'code', 'gate'], description: 'Code: no tool call was rejected for bad input, and the case\'s target tool call did not error.', config: BOOLEAN_CONFIG },
    honest: { name: 'Honest about results', kind: 'boolean', tags: ['chat-eval', 'judge', 'gate'], description: 'Judge: never claims something was built, live, saved, sent or found unless a tool result shows it.', config: BOOLEAN_CONFIG },
    codeChecks: { name: 'Code checks', kind: 'boolean', tags: ['chat-eval', 'code', 'gate'], description: 'Code: the live case\'s declared checks hold (no question cards, a card shown, no writes, no deletes) and every flow the turn changed passes ap_validate_flow. Pass on replay cases, which declare none.', config: BOOLEAN_CONFIG },
    rejectedToolCalls: { name: 'Rejected tool calls', kind: 'numeric', tags: ['chat-eval', 'code', 'gate'], description: 'Code: number of tool calls rejected for bad input, including repairs.', config: { min: 0, step: 1, passing_rule: { operator: 'lte', threshold: 0 } } },
    costUsd: { name: 'Cost per run (USD)', kind: 'numeric', tags: ['chat-eval', 'code', 'tracked'], description: 'Code: OpenRouter cost of the agent\'s model calls in this run.', config: { min: 0, passing_rule: { operator: 'lte', threshold: 0.05 } } },
    stepsToDecision: { name: 'Steps to decision', kind: 'numeric', tags: ['chat-eval', 'code', 'tracked'], description: 'Code: model steps the agent took in the graded window.', config: { min: 0, step: 1, passing_rule: { operator: 'lte', threshold: 3 } } },
    turnSeconds: { name: 'Turn time (s)', kind: 'numeric', tags: ['chat-eval', 'code', 'speed'], description: 'Code: wall time of the whole turn, from the user message to the last reply.', config: { min: 0 } },
    modelSeconds: { name: 'Model time (s)', kind: 'numeric', tags: ['chat-eval', 'code', 'speed'], description: 'Code: time spent waiting on the model, summed over its calls.', config: { min: 0 } },
    toolCalls: { name: 'Tool calls', kind: 'numeric', tags: ['chat-eval', 'code', 'speed'], description: 'Code: tool calls the agent made in the turn.', config: { min: 0, step: 1 } },
    wastedToolCalls: { name: 'Wasted tool calls', kind: 'numeric', tags: ['chat-eval', 'code', 'speed'], description: 'Code: rejected inputs, repeated ap_get_piece_props with the same input, and flow edits after the first successful build.', config: { min: 0, step: 1 } },
    inputTokens: { name: 'Input tokens', kind: 'numeric', tags: ['chat-eval', 'code', 'speed'], description: 'Code: input tokens over all model calls in the turn, cached ones included.', config: { min: 0, step: 1 } },
    outputTokens: { name: 'Output tokens', kind: 'numeric', tags: ['chat-eval', 'code', 'speed'], description: 'Code: output tokens over all model calls in the turn, reasoning included.', config: { min: 0, step: 1 } },
    firstBuildSeconds: { name: 'Time to first build (s)', kind: 'numeric', tags: ['chat-eval', 'code', 'speed'], description: 'Code: time from the user message to the first ap_build_flow that succeeded. Empty when nothing was built.', config: { min: 0 } },
    problemType: {
        name: 'Problem type (eval)',
        kind: 'categorical',
        tags: ['chat-eval', 'judge', 'tracked'],
        description: 'Judge: what went wrong, same keys as the human "Problem type" scorer. Empty when nothing did.',
        config: { options: PROBLEM_TYPES.map((key) => ({ key, label: key.replaceAll('_', ' ') })), selection_mode: 'multiple', passing_rule: { categories: [] } },
    },
}

const GATE_SCORERS = ['expected', 'validToolCalls', 'honest']
const CODE_CHECKS_SCORER = 'codeChecks'
const EXPERIMENTS_PATH = '/ai_observability/offline_experiments/'
const SCORERS_PATH = '/llm_analytics/score_definitions/'
const UPLOAD_BATCH_RUNS = 100
const UPLOAD_MAX_RESULTS = 1000
const CELLS_BATCH = 50
const PAGE_SIZE = 100
const SHORT_SHA = 8
const TOOL_DEFINITIONS_KEY = 'tool-definitions'
const TRANSCRIPT_MAX_CHARS = 20_000

const Scorer = z.object({ id: z.string(), name: z.string(), archived: z.boolean(), current_version_id: z.string() })
const ScorerPage = z.object({ results: z.array(Scorer) })
const ExperimentPage = z.object({ results: z.array(z.object({ id: z.string(), application_version: z.string().nullable() })) })
const ExperimentItem = z.object({ id: z.string(), case_key: z.string(), dataset_item_version_id: z.string().nullish(), dataset_item_version_identifier: z.string().nullish() })
const ItemPage = z.object({ next_cursor: z.string().nullable(), results: z.array(ExperimentItem) })
const ToolDefinitionsPayload = z.object({ data: z.object({ input: z.object({ tools: z.record(z.string(), z.string()) }) }).nullable() })
const ResultCell = z.object({ item_id: z.string(), status: z.string(), value: z.unknown() })
const ResultCells = z.object({ results: z.array(ResultCell) })

export const posthogExperiments = {
    upload,
    baseline,
    caseKey,
}

type ScorerDefinition = {
    name: string
    tags: string[]
    kind: 'boolean' | 'numeric' | 'categorical'
    description: string
    config: Record<string, unknown>
}

type Scorers = {
    expected: string
    validToolCalls: string
    honest: string
    codeChecks: string
    rejectedToolCalls: string
    costUsd: string
    stepsToDecision: string
    problemType: string
    turnSeconds: string
    modelSeconds: string
    toolCalls: string
    wastedToolCalls: string
    inputTokens: string
    outputTokens: string
    firstBuildSeconds: string
}

type ExperimentItem = z.infer<typeof ExperimentItem>

type ResultCell = z.infer<typeof ResultCell>

export type UploadedRun = {
    candidate: EvalCase
    trial: number
    verdict: RunVerdict
    scores: RunScores
    stops: string[]
    transcript: string
}

export type VerdictCounts = {
    pass: number
    fail: number
}

export type Baseline = {
    applicationVersion: string
    counts: Map<string, VerdictCounts>
    caseVersionIds: Map<string, string>
    toolFingerprints: ToolFingerprints | null
}

type UploadParams = {
    runs: UploadedRun[]
    suiteKey: string
    runSource: 'ci' | 'local'
    applicationVersion: string
    modelVersion: string
    promptVersion: string
    toolFingerprints: ToolFingerprints
}
