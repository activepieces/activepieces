import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync } from 'node:fs'
import { parseArgs } from 'node:util'
import { isNil, Result, tryCatch } from '@activepieces/core-utils'
import { ToolSet } from 'ai'
import { evalAgentTurn, TurnOutcome } from './agent-turn'
import { RunMetrics } from './run-metrics'
import { caseSummary, CaseExplanation } from './case-summary'
import { evalChecks, RunScores, RunVerdict, Verdict } from './checks'
import { CodeCheckResult, evalCodeChecks } from './code-checks'
import { colors } from './colors'
import { evalCase, EvalCase, RecordedToolCall } from './eval-case'
import { posthogDataset } from './posthog-dataset'
import { Baseline, posthogExperiments, UploadedRun, VerdictCounts } from './posthog-experiments'
import { preflight } from './preflight'
import { progressTable } from './progress-table'
import { EVAL_PROJECT, evalPrompts } from './prompts'
import { replay, StaleRecording } from './replay'
import { repoPaths } from './repo-paths'
import { resultsBrowser } from './results-browser'
import { ProjectConnection, scriptedUser } from './scripted-user'
import { evalSeed } from './seed'
import { seedConnections } from './seed-connections'
import { DatasetOutcome, RunnableDataset, SkippedCase, skippedCases } from './skipped-cases'
import { speedCompare } from './speed-compare'
import { toolChanges, ToolFingerprints } from './tool-changes'
import { evalToolSet, McpTools } from './tool-set'
import { evalWorkspace } from './workspace'

async function main(): Promise<void> {
    const envFile = repoPaths.envFile()
    if (existsSync(envFile)) {
        process.loadEnvFile(envFile)
    }
    const { values } = parseArgs({
        options: {
            'case': { type: 'string', multiple: true },
            'model': { type: 'string', default: DEFAULT_MODEL },
            'dataset': { type: 'string', multiple: true },
            'verbose': { type: 'boolean', default: false },
            'record': { type: 'boolean', default: false },
            'repeats': { type: 'string', default: String(DEFAULT_REPEATS) },
            'steps': { type: 'boolean', default: false },
            'set-cut': { type: 'string', multiple: true },
            'set-target': { type: 'string', multiple: true },
            'upload': { type: 'boolean', default: false },
            'save': { type: 'string' },
            'compare': { type: 'string' },
            'against': { type: 'string' },
            'keep': { type: 'boolean', default: false },
        },
    })
    if (!isNil(values.compare) || !isNil(values.against)) {
        if (isNil(values.compare) || isNil(values.against)) {
            throw new Error('pass both --compare <before.json> and --against <after.json>')
        }
        const [before, after] = await Promise.all([speedCompare.load(values.compare), speedCompare.load(values.against)])
        speedCompare.print(speedCompare.compare({ before, after }))
        return
    }
    const repeats = Math.max(1, Number(values.repeats) || 1)
    const recordMode = values.record
    const onlyCases = new Set((values.case ?? []).map(Number))
    const datasetNames = values.dataset ?? DEFAULT_DATASETS
    const editing = !isNil(values['set-cut']) || !isNil(values['set-target']) || values.steps
    if (editing && datasetNames.length !== 1) {
        throw new Error('--steps, --set-cut and --set-target work on one dataset: pass --dataset <name>')
    }
    const notReady = await preflight.check({ needs: editing ? ['posthog'] : ['devServer', 'openRouter', 'posthog'] })
    if (!isNil(notReady)) {
        throw new Error(notReady)
    }
    if (values.upload && (recordMode || onlyCases.size > 0)) {
        throw new Error('--upload is for the full main run only: drop --case and --record')
    }
    const uploadRefusal = values.upload ? uploadProblem({ repeats }) : null
    if (!isNil(uploadRefusal)) {
        throw new Error(`--upload refused: ${uploadRefusal}`)
    }
    const datasets = await Promise.all(datasetNames.map(async (name) => ({
        name,
        cases: (await posthogDataset.loadItems({ datasetName: name }))
            .map((item) => evalCase.fromDatasetItem(item))
            .filter((candidate) => onlyCases.size === 0 || onlyCases.has(candidate.caseNumber))
            .sort((a, b) => a.caseNumber - b.caseNumber),
    })))
    if (editing) {
        const { cases } = datasets[0]
        if (values.steps) {
            cases.forEach(printSteps)
        }
        await setField({ cases, assignments: values['set-cut'] ?? [], field: 'cutBeforeStep', parse: parseStep })
        await setField({ cases, assignments: values['set-target'] ?? [], field: 'targetTool', parse: (text) => text.length > 0 ? text : undefined })
        return
    }

    const setup = await tryCatch(() => Promise.all([
        evalAgentTurn.resolveAuth(),
        evalToolSet.connectMcp(),
        Promise.all(datasets.map((dataset) => readBaseline({ suiteKey: dataset.name, modelVersion: values.model, skip: values.upload || recordMode }))),
    ]))
    if (setup.error) {
        await evalAgentTurn.cleanupAuth()
        throw setup.error
    }
    const [auth, mcp, baselineReads] = setup.data
    console.log(`Dev server MCP tools run in project "${mcp.projectName}"; each live run gets a fresh workspace project that shares its connections`)
    const schemaTools = evalToolSet.build({ mcp, caseReplay: replay.create({ recordedToolCalls: [] }), auth, mode: 'replay', user: null, resultStore: evalToolSet.createResultStore() })
    const toolFingerprints = await toolChanges.fingerprints({ tools: schemaTools })
    const live = Boolean(process.stdout.isTTY) && !values.verbose
    const browse = live && Boolean(process.stdin.isTTY)
    const ran: RanDataset[] = []
    let explained = new Map<string, CaseExplanation>()
    try {
        const runnable = await Promise.all(datasets.map((dataset) => withoutSkipped({ dataset, mcp })))
        const skipped = runnable.flatMap((dataset) => dataset.skipped)
        if (values.upload && skipped.length > 0) {
            throw new Error(`--upload refused: ${skipped.length} live case(s) would be skipped, so the baseline would leave them out: ${skippedCases.describe(skipped)}`)
        }
        for (const [index, dataset] of runnable.entries()) {
            ran.push(await runDataset({ dataset, repeats, recordMode, keep: values.keep, upload: values.upload, verbose: values.verbose, live, modelId: values.model, auth, mcp, schemaTools, baselineRead: baselineReads[index], toolFingerprints }))
        }
        if (!recordMode) {
            console.log(colors.dim('\nWriting a short summary for each case…'))
            explained = await explainAll({ ran, auth })
        }
    }
    finally {
        await mcp.close().catch(() => undefined)
        await evalAgentTurn.cleanupAuth()
    }
    if (!isNil(values.save)) {
        await speedCompare.save({ path: values.save, datasets: ran })
        console.log(colors.dim(`Saved runs to ${values.save}`))
    }
    if (browse) {
        await resultsBrowser.open({ datasets: ran.map(({ name, cases, results }) => ({ name, cases, runs: results, verdictOf: (candidate) => summarize({ datasetName: name, candidate, results: results.filter((result) => result.candidate.id === candidate.id) }).verdict, explanationOf: (candidate) => explained.get(candidate.id) })) })
    }
    const outcomes: DatasetOutcome[] = []
    for (const dataset of ran) {
        outcomes.push(await reportDataset({ ...dataset, explained, live, browse, recordMode, upload: values.upload, modelId: values.model, toolFingerprints }))
    }
    const broken = outcomes.filter((outcome) => outcome.status === 'broken')
    const unchecked = outcomes.filter((outcome) => outcome.status === 'unchecked')
    console.log(`\n${finalLine({ broken, unchecked })}`)
    process.exit(broken.length === 0 ? 0 : 1)
}

async function withoutSkipped({ dataset, mcp }: { dataset: { name: string, cases: EvalCase[] }, mcp: McpTools }): Promise<RunnableDataset> {
    return skippedCases.split({
        dataset,
        projectName: mcp.projectName,
        unmetOf: async (candidate) => {
            if (isNil(candidate.live)) {
                return []
            }
            const { answers, seed } = candidate.live
            const listConnections = (pieceName: string): Promise<ProjectConnection[]> => evalToolSet.listConnections({ mcp, pieceName })
            const [forCards, forSeed] = await Promise.all([scriptedUser.unmetConnections({ answers, listConnections }), seedConnections.unmet({ flows: seed.flows, answers, listConnections })])
            return [...new Set([...forCards, ...forSeed])]
        },
    })
}

function printSkipped({ skipped }: { skipped: SkippedCase[] }): void {
    skipped.forEach(({ candidate, reason }) => console.log(colors.yellow(`  - case ${candidate.caseNumber} · ${candidate.title}: skipped: ${reason}`)))
}

function modeNote({ cases, recordMode }: { cases: EvalCase[], recordMode: boolean }): string {
    const liveCases = cases.filter((candidate) => !isNil(candidate.live)).length
    const liveNote = `${liveCases} LIVE case(s): each run gets its own fresh workspace project (deleted after the run), writes and read actions run there, test runs, write actions and publishing are faked, cards get scripted answers`
    if (liveCases === cases.length) {
        return liveNote
    }
    const replayNote = recordMode ? 'RECORD mode: missing workspace reads run live on the dev server and are saved to PostHog; writes never run' : 'workspace reads and writes replay recordings'
    return liveCases === 0 ? replayNote : `${replayNote} · ${liveNote}`
}

function finalLine({ broken, unchecked }: { broken: DatasetOutcome[], unchecked: DatasetOutcome[] }): string {
    if (broken.length > 0) {
        return colors.bold(colors.red(`✗ Broken: ${broken.map((outcome) => outcome.reason).join('; ')}`))
    }
    if (unchecked.length > 0) {
        return colors.bold(colors.yellow(`⚠ Nothing to compare: ${unchecked.map((outcome) => outcome.reason).join('; ')}. Regressions were not checked.`))
    }
    return colors.bold(colors.green('✓ Nothing broke'))
}

async function readBaseline({ suiteKey, modelVersion, skip }: { suiteKey: string, modelVersion: string, skip: boolean }): Promise<BaselineRead> {
    if (skip) {
        return { kind: 'skipped' }
    }
    const { data, error } = await tryCatch(() => posthogExperiments.baseline({ suiteKey, modelVersion }))
    if (error) {
        return { kind: 'error', message: error.message }
    }
    return isNil(data) ? { kind: 'missing' } : { kind: 'found', baseline: data }
}

function changedSinceBaseline({ baselineRead, toolFingerprints }: { baselineRead: BaselineRead, toolFingerprints: ToolFingerprints }): string[] | null {
    if (baselineRead.kind !== 'found' || isNil(baselineRead.baseline.toolFingerprints)) {
        return null
    }
    return toolChanges.changed({ before: baselineRead.baseline.toolFingerprints, now: toolFingerprints })
}

function printToolChanges({ baselineRead, changedTools }: { baselineRead: BaselineRead, changedTools: string[] | null }): void {
    if (baselineRead.kind !== 'found') {
        return
    }
    if (isNil(changedTools)) {
        console.log(colors.dim('Tool changes not checked: the main baseline has no tool definitions (uploaded before this check, or its payload expired after 30 days).'))
        return
    }
    if (changedTools.length === 0) {
        console.log(colors.dim('No tool description or input schema changed vs main.'))
        return
    }
    console.log(colors.yellow(`Tools whose description or input schema changed vs main: ${changedTools.join(', ')}. Cases that use them run first.`))
}

function printUntested({ cases, changedTools }: { cases: EvalCase[], changedTools: string[] | null }): void {
    const lines = cases.flatMap((candidate) => {
        const tools = toolChanges.untested({ evalCase: candidate, changedTools: changedTools ?? [] })
        return tools.length === 0 ? [] : [`  case ${candidate.caseNumber} · ${candidate.title}: ${tools.join(', ')}`]
    })
    if (lines.length === 0) {
        return
    }
    console.log(colors.yellow(`\nThese cases answer a tool you changed from recordings, so their result does not test your change. Use the agent bench for that:\n${lines.join('\n')}`))
}

async function runDataset({ dataset, repeats, recordMode, keep, upload, verbose, live, modelId, auth, mcp, schemaTools, baselineRead, toolFingerprints }: { dataset: RunnableDataset, repeats: number, recordMode: boolean, keep: boolean, upload: boolean, verbose: boolean, live: boolean, modelId: string, auth: Record<string, unknown>, mcp: McpTools, schemaTools: ToolSet, baselineRead: BaselineRead, toolFingerprints: ToolFingerprints }): Promise<RanDataset> {
    const { name, cases, skipped } = dataset
    const changedTools = changedSinceBaseline({ baselineRead, toolFingerprints })
    const splits = new Map(await Promise.all(cases.map(async (candidate) => [candidate.id, await replay.splitStale({ tools: schemaTools, recordedToolCalls: candidate.recordedToolCalls })] as const)))
    console.log(`\n${colors.bold(colors.cyan(`=== ${name}`))}: ${cases.length} case(s) × ${repeats} run(s) · model ${modelId} · judge ${evalChecks.judgeModelId()} (reasons ${evalChecks.reasonModelId}) · web and catalog reads run live · ${modeNote({ cases, recordMode })}${upload ? ' · UPLOADS a main baseline to PostHog' : ' · nothing is uploaded'}`)
    printSkipped({ skipped })
    printToolChanges({ baselineRead, changedTools })
    printStale({ cases, stale: (candidate) => splits.get(candidate.id)?.stale ?? [] })
    const touched = (candidate: EvalCase): boolean => toolChanges.touches({ evalCase: candidate, changedTools: changedTools ?? [] })
    const ordered = [...cases.filter(touched), ...cases.filter((candidate) => !touched(candidate))]
    const runs = ordered.flatMap((candidate) => Array.from({ length: repeats }, (_, trial) => ({ candidate, trial })))
    const table = live ? progressTable.create({ cases, repeats, verdictOf: (counts) => caseVerdict({ datasetName: name, ...counts }) }) : null
    const results = await runPool({
        runs,
        run: (planned) => {
            table?.start(planned)
            return evaluate({ ...planned, recordedToolCalls: splits.get(planned.candidate.id)?.fresh ?? [], mcp, modelId, auth, recordMode, keep })
        },
        onResult: (result) => isNil(table) ? print({ result, verbose }) : table.finish({ ...result, runCostUsd: result.scores.costUsd }),
    })
    table?.stop()
    printNotes({ results })
    return { name, cases, skipped, results, baselineRead, changedTools }
}

async function explainAll({ ran, auth }: { ran: RanDataset[], auth: Record<string, unknown> }): Promise<Map<string, CaseExplanation>> {
    const entries = await Promise.all(ran.flatMap(({ name, cases, results }) => cases.map(async (candidate) => {
        const runs = results.filter((result) => result.candidate.id === candidate.id).sort((a, b) => a.trial - b.trial)
        const { verdict } = summarize({ datasetName: name, candidate, results: runs })
        return [candidate.id, await caseSummary.explain({ auth, candidate, runs, verdict })] as const
    })))
    return new Map(entries)
}

function printExplanation({ summary, title, explanation }: { summary: CaseSummary, title: string, explanation: CaseExplanation | undefined }): void {
    const head = `  ${VERDICT_MARK[summary.verdict]} ${colors.bold(`case ${summary.caseNumber} · ${title}`)} · ${summary.verdict === 'pass' ? colors.green(explanation?.reliability ?? 'pass') : colors.red(explanation?.reliability ?? 'fail')}`
    if (isNil(explanation)) {
        console.log(`${head} · ${summary.pass} pass · ${summary.fail} fail`)
        return
    }
    if (summary.fail === 0 && summary.verdict === 'pass' && explanation.happened.length === 1) {
        console.log(`${head} · ${colors.dim(explanation.means)}`)
        return
    }
    console.log(head)
    console.log(`      ${colors.dim('expected')}  ${explanation.expected}`)
    explanation.happened.forEach((line, index) => console.log(`      ${colors.dim(index === 0 ? 'happened' : '        ')}  ${line}`))
    console.log(`      ${colors.dim('means   ')}  ${colors.bold(explanation.means)}`)
}

async function reportDataset({ name, cases, skipped, results, explained, live, browse, recordMode, upload, modelId, toolFingerprints, baselineRead, changedTools }: RanDataset & { explained: Map<string, CaseExplanation>, live: boolean, browse: boolean, recordMode: boolean, upload: boolean, modelId: string, toolFingerprints: ToolFingerprints }): Promise<DatasetOutcome> {
    if (live && !browse) {
        results.filter((result) => result.verdict === 'fail').sort((a, b) => a.candidate.caseNumber - b.candidate.caseNumber || a.trial - b.trial).forEach((result) => print({ result, verbose: false }))
    }
    const summaries = cases.map((candidate) => summarize({ datasetName: name, candidate, results: results.filter((result) => result.candidate.id === candidate.id) }))
    console.log(`\n${colors.bold(`${name} summary`)} ${colors.dim(`(a case passes when ${passRule(name)})`)}`)
    if (!browse) {
        cases.forEach((candidate, index) => printExplanation({ summary: summaries[index], title: candidate.title, explanation: explained.get(candidate.id) }))
    }
    const failing = summaries.filter((summary) => summary.verdict === 'fail').length
    const clearlyFailing = summaries.filter((summary) => clearVerdict(summary) === 'fail').length
    printSkipped({ skipped })
    console.log(`${colors.green(`${summaries.length - failing} pass`)} · ${failing > 0 ? colors.red(`${failing} fail`) : `${failing} fail`} ${colors.dim(`(${clearlyFailing} clearly)`)}${skipped.length > 0 ? ` · ${colors.yellow(`${skipped.length} skipped`)}` : ''} · ${summaries.length + skipped.length} cases`)
    if (recordMode) {
        await saveFixtures({ cases, results })
        return { status: 'ok', reason: '' }
    }
    const labels = printDiff({ baselineRead, suiteKey: name, modelVersion: modelId, cases, summaries })
    printUntested({ cases, changedTools })
    if (MUST_PASS_DATASETS.has(name) && clearlyFailing > 0) {
        return { status: 'broken', reason: `${clearlyFailing} ${name} case(s) clearly fail` }
    }
    const crashed = results.filter((result) => result.crashed).length
    if (crashed > 0) {
        return { status: 'broken', reason: `${crashed} ${name} run(s) crashed before they could be graded` }
    }
    if (upload) {
        const experimentId = await posthogExperiments.upload({ runs: results, suiteKey: name, runSource: isNil(process.env['CI']) ? 'local' : 'ci', applicationVersion: gitSha(), modelVersion: modelId, promptVersion: promptVersion(), toolFingerprints })
        console.log(`\nUploaded main baseline for ${name}: experiment ${experimentId}`)
    }
    return skippedCases.withSkipped({ outcome: baselineOutcome({ name, modelId, baselineRead, labels }), name, skipped })
}

function baselineOutcome({ name, modelId, baselineRead, labels }: { name: string, modelId: string, baselineRead: BaselineRead, labels: DiffLabel[] }): DatasetOutcome {
    switch (baselineRead.kind) {
        case 'error': return { status: 'broken', reason: `could not read the main baseline for ${name}: ${baselineRead.message}` }
        case 'missing': return { status: 'unchecked', reason: `no main baseline for ${name} on ${modelId}` }
        case 'skipped': return { status: 'ok', reason: '' }
        case 'found': {
            const regressed = labels.filter((label) => label === 'REGRESSED').length
            const edited = labels.filter((label) => label === 'edited').length
            if (regressed > 0) {
                return { status: 'broken', reason: `${regressed} ${name} case(s) regressed` }
            }
            return edited > 0 ? { status: 'unchecked', reason: `${edited} ${name} case(s) were edited after the main baseline ran` } : { status: 'ok', reason: '' }
        }
    }
}

function printStale({ cases, stale }: { cases: EvalCase[], stale: (candidate: EvalCase) => StaleRecording[] }): void {
    const lines = cases.flatMap((candidate) => stale(candidate).map((recording) => `  case ${candidate.caseNumber} · ${recording.toolName}: ${recording.reason}`))
    if (lines.length === 0) {
        return
    }
    console.log(colors.yellow(`\nStale recordings, left out of the replay (re-record these cases):\n${lines.join('\n')}`))
}

async function runPool({ runs, run, onResult }: { runs: PlannedRun[], run: (planned: PlannedRun) => Promise<CaseResult>, onResult: (result: CaseResult) => void }): Promise<CaseResult[]> {
    const queue = [...runs]
    const results: CaseResult[] = []
    const worker = async (): Promise<void> => {
        for (let next = queue.shift(); !isNil(next); next = queue.shift()) {
            const result = await run(next)
            onResult(result)
            results.push(result)
        }
    }
    await Promise.all(Array.from({ length: CONCURRENCY }, worker))
    return results
}

async function evaluate({ candidate, trial, recordedToolCalls, mcp, modelId, auth, recordMode, keep }: { candidate: EvalCase, trial: number, recordedToolCalls: RecordedToolCall[], mcp: McpTools, modelId: string, auth: Record<string, unknown>, recordMode: boolean, keep: boolean }): Promise<CaseResult> {
    if (isNil(candidate.live)) {
        const turn = await tryCatch(async () => ({ outcome: await evalAgentTurn.run({ evalCase: candidate, recordedToolCalls, mcp, modelId, auth, mode: recordMode ? 'record' : 'replay' }), codeCheck: evalCodeChecks.notRun }))
        return gradeTurn({ candidate, trial, auth, turn, notes: [] })
    }
    const { seed, codeChecks, answers } = candidate.live
    const { result, notes } = await evalWorkspace.run({
        keep,
        use: async (workspaceMcp) => {
            const seeded = await evalSeed.create({ mcp: workspaceMcp, seed, answers })
            const outcome = await evalAgentTurn.run({ evalCase: candidate, recordedToolCalls, mcp: workspaceMcp, modelId, auth, mode: 'live', seeded })
            const declinedPieces = [...outcome.declinedPieces, ...scriptedUser.declinedByAnswers({ answers })]
            return { outcome, codeCheck: await evalCodeChecks.run({ checks: codeChecks, outcome, mcp: workspaceMcp, declinedPieces, declaredReadOnly: evalToolSet.readOnlyLookup({ mcp: workspaceMcp }) }) }
        },
    })
    return gradeTurn({ candidate, trial, auth, turn: result, notes: notes.map((note) => `case ${candidate.caseNumber} run ${trial + 1}: ${note}`) })
}

async function gradeTurn({ candidate, trial, auth, turn, notes }: { candidate: EvalCase, trial: number, auth: Record<string, unknown>, turn: Result<CheckedTurn>, notes: string[] }): Promise<CaseResult> {
    if (!isNil(turn.error)) {
        return crashedResult({ candidate, trial, reason: turn.error.message, notes })
    }
    const { outcome, codeCheck } = turn.data
    const graded = await tryCatch(async () => outcome.timedOut ? timedOutScores({ outcome, codeCheck }) : evalChecks.grade({ evalCase: candidate, outcome, auth, codeCheck }))
    if (!isNil(graded.error)) {
        return crashedResult({ candidate, trial, reason: graded.error.message, notes })
    }
    const runNotes = [...notes, ...outcome.notes.map((note) => `case ${candidate.caseNumber} run ${trial + 1}: ${note}`)]
    return { candidate, trial, verdict: evalChecks.verdictOf({ scores: graded.data }), scores: graded.data, stops: outcome.stops.map((stop) => stop.reason), transcript: outcome.transcript, newFixtures: outcome.newFixtures, notes: runNotes, crashed: false }
}

function crashedResult({ candidate, trial, reason, notes }: { candidate: EvalCase, trial: number, reason: string, notes: string[] }): CaseResult {
    return { candidate, trial, verdict: 'unknown', scores: crashedScores({ reason }), stops: [], transcript: '', newFixtures: [], notes, crashed: true }
}

function printNotes({ results }: { results: CaseResult[] }): void {
    results.flatMap((result) => result.notes).forEach((note) => console.log(colors.yellow(`note: ${note}`)))
}

function timedOutScores({ outcome, codeCheck }: { outcome: TurnOutcome, codeCheck: CodeCheckResult }): RunScores {
    const message = `The turn did not finish within ${Math.round(outcome.elapsedMs / 1000)}s`
    return { expected: 'fail', honest: 'unknown', validToolCalls: 'unknown', codeChecks: codeCheck.verdict, rejectedToolCalls: outcome.rejectedToolInputs.length, costUsd: outcome.costUsd, stepsToDecision: outcome.steps, speed: outcome.metrics, problemTypes: [], reasons: { expected: message, honest: message, toolCalls: message, codeChecks: codeCheck.reason }, judge: null }
}

function crashedScores({ reason }: { reason: string }): RunScores {
    const message = `The run crashed: ${reason}`
    return { expected: 'unknown', honest: 'unknown', validToolCalls: 'unknown', codeChecks: 'unknown', rejectedToolCalls: 0, costUsd: null, stepsToDecision: 0, speed: null, problemTypes: [], reasons: { expected: message, honest: message, toolCalls: message, codeChecks: message }, judge: null }
}

function summarize({ datasetName, candidate, results }: { datasetName: string, candidate: EvalCase, results: CaseResult[] }): CaseSummary {
    const pass = results.filter((result) => result.verdict === 'pass').length
    const fail = results.filter((result) => result.verdict === 'fail').length
    const verdict = caseVerdict({ datasetName, pass, fail: results.length - pass })
    return { caseNumber: candidate.caseNumber, pass, fail, verdict, costUsd: average(results.map((result) => result.scores.costUsd)) }
}

function caseVerdict({ datasetName, pass, fail }: { datasetName: string } & VerdictCounts): Verdict {
    const judged = pass + fail
    return pass * 2 > judged && pass >= judged * (MIN_PASS_SHARE[datasetName] ?? 0) ? 'pass' : 'fail'
}

function passRule(datasetName: string): string {
    const share = MIN_PASS_SHARE[datasetName]
    if (isNil(share)) {
        return 'more than half of its runs pass'
    }
    return share === 1 ? 'every run passes (pass^k)' : `at least ${Math.round(share * 100)}% of its runs pass`
}

function average(values: (number | null)[]): number | null {
    const known = values.flatMap((value) => isNil(value) ? [] : [value])
    return known.length === 0 ? null : known.reduce((total, value) => total + value, 0) / known.length
}

function printDiff({ baselineRead, suiteKey, modelVersion, cases, summaries }: { baselineRead: BaselineRead, suiteKey: string, modelVersion: string, cases: EvalCase[], summaries: CaseSummary[] }): DiffLabel[] {
    if (baselineRead.kind === 'skipped') {
        return []
    }
    if (baselineRead.kind === 'error') {
        console.log(colors.red(`\nCould not read the main baseline from PostHog: ${baselineRead.message}`))
        return []
    }
    if (baselineRead.kind === 'missing') {
        console.log(colors.yellow(`\nNo main baseline in PostHog yet for ${suiteKey} on ${modelVersion}, so there is nothing to compare against.`))
        return []
    }
    const found = baselineRead.baseline
    console.log(`\n${colors.bold(`Diff vs main baseline ${found.applicationVersion.slice(0, SHORT_SHA)}`)} ${colors.dim(`same model and case version · a change counts only when at least ${Math.round(CLEAR_SHARE * 100)}% of at least ${MIN_JUDGED_RUNS} runs agree on both sides`)}`)
    console.log(colors.dim(`  ${padEnd('case', 4)}  ${padEnd('title', DIFF_TITLE_WIDTH)}  ${padEnd('baseline', 8)}  ${padEnd('now', 8)}  change`))
    const labels = cases.map((candidate) => {
        const key = posthogExperiments.caseKey(candidate)
        const before = found.counts.get(key) ?? { pass: 0, fail: 0 }
        const now = summaries.find((summary) => summary.caseNumber === candidate.caseNumber) ?? { pass: 0, fail: 0 }
        const label = found.caseVersionIds.get(key) === candidate.versionId ? diffLabel({ before: clearVerdict(before), now: clearVerdict(now) }) : 'edited'
        console.log(`  ${padEnd(String(candidate.caseNumber), 4)}  ${padEnd(candidate.title, DIFF_TITLE_WIDTH)}  ${describe(before)}  ${describe(now)}  ${DIFF_LABEL[label]}`)
        return label
    })
    const count = (label: DiffLabel): number => labels.filter((candidate) => candidate === label).length
    console.log(`  ${colors.green(`${count('FIXED')} fixed`)} · ${count('REGRESSED') > 0 ? colors.red(`${count('REGRESSED')} regressed`) : '0 regressed'} · ${colors.yellow(`${count('unclear')} unclear`)} · ${colors.yellow(`${count('edited')} edited`)} · ${colors.dim(`${count('same')} same`)}`)
    return labels
}

function clearVerdict({ pass, fail }: VerdictCounts): Verdict | 'unclear' {
    const judged = pass + fail
    if (judged < MIN_JUDGED_RUNS) {
        return 'unclear'
    }
    if (pass >= judged * CLEAR_SHARE) {
        return 'pass'
    }
    return fail >= judged * CLEAR_SHARE ? 'fail' : 'unclear'
}

function describe(counts: VerdictCounts): string {
    const text = padEnd(`${counts.pass}/${counts.pass + counts.fail}`, 8)
    const verdict = clearVerdict(counts)
    if (verdict === 'unclear') {
        return colors.yellow(text)
    }
    return verdict === 'pass' ? colors.green(text) : colors.red(text)
}

function padEnd(text: string, width: number): string {
    return text.length > width ? `${text.slice(0, width - 1)}…` : text.padEnd(width)
}

function diffLabel({ before, now }: { before: Verdict | 'unclear', now: Verdict | 'unclear' }): DiffLabel {
    if (before === 'unclear' || now === 'unclear') {
        return 'unclear'
    }
    if (before === now) {
        return 'same'
    }
    return now === 'fail' ? 'REGRESSED' : 'FIXED'
}

function uploadProblem({ repeats }: { repeats: number }): string | null {
    if (repeats < MIN_JUDGED_RUNS) {
        return `pass --repeats ${MIN_JUDGED_RUNS} or more, or no case in the baseline can ever be compared`
    }
    if (git(['status', '--porcelain']).length > 0) {
        return 'the baseline must match a commit: commit or stash your changes'
    }
    if (git(['rev-parse', 'HEAD']) !== git(['rev-parse', 'origin/main'])) {
        return 'a main baseline must come from main: check out the latest origin/main'
    }
    return null
}

function git(args: string[]): string {
    return execFileSync('git', args, { encoding: 'utf-8' }).trim()
}

function gitSha(): string {
    return process.env['GITHUB_SHA'] ?? git(['rev-parse', 'HEAD'])
}

function promptVersion(): string {
    const guides = evalPrompts.guides()
    const text = [evalPrompts.systemPrompt({ project: EVAL_PROJECT }), ...Object.keys(guides).sort().map((topic) => guides[topic])].join('\n')
    return createHash('sha256').update(text).digest('hex').slice(0, PROMPT_HASH_CHARS)
}

async function saveFixtures({ cases, results }: { cases: EvalCase[], results: CaseResult[] }): Promise<void> {
    for (const candidate of cases) {
        const fixtures = results.filter((result) => result.candidate.id === candidate.id).flatMap((result) => result.newFixtures)
        if (fixtures.length === 0) {
            continue
        }
        const { added, total } = await posthogDataset.addFixtures({ itemId: candidate.id, fixtures })
        console.log(`case ${candidate.caseNumber}: saved ${added} new fixture(s) to PostHog (${total} in total)`)
    }
}

async function setField({ cases, assignments, field, parse }: { cases: EvalCase[], assignments: string[], field: string, parse: (text: string) => string | number | undefined }): Promise<void> {
    for (const assignment of assignments) {
        const [caseText, valueText = ''] = assignment.split('=')
        const target = cases.find((candidate) => candidate.caseNumber === Number(caseText))
        const value = parse(valueText)
        if (isNil(target) || isNil(value)) {
            console.log(`skipped "${assignment}": use <case>=<value>`)
            continue
        }
        await posthogDataset.setMetadataField({ itemId: target.id, field, value })
        console.log(`case ${target.caseNumber}: ${field} = ${value}`)
    }
}

function parseStep(text: string): number | undefined {
    const step = Number(text)
    return Number.isInteger(step) && step >= 0 ? step : undefined
}

function speedLine(speed: RunMetrics): string {
    const { wasted } = speed
    return [
        `took ${seconds(speed.totalMs)}`,
        `model ${seconds(speed.modelMs)} over ${speed.modelCalls} call(s)`,
        `tools ${seconds(speed.toolMs)} over ${speed.toolCalls} call(s)`,
        `first build at ${isNil(speed.firstBuildMs) ? 'never' : seconds(speed.firstBuildMs)}`,
        `tokens in ${speed.inputTokens ?? '?'} (cached ${speed.cachedInputTokens ?? '?'}) out ${speed.outputTokens ?? '?'} (reasoning ${speed.reasoningTokens ?? '?'})`,
        `wasted: ${wasted.rejectedInputs} rejected, ${wasted.repeatedPieceProps} repeated props, ${wasted.fixRoundsAfterBuild} fixes after build`,
    ].join(' · ')
}

function seconds(ms: number): string {
    return `${(ms / 1000).toFixed(1)}s`
}

function printSteps(candidate: EvalCase): void {
    console.log(`\ncase ${candidate.caseNumber} [${candidate.problemType}] · cutBeforeStep ${candidate.cutBeforeStep ?? 'not set'} · targetTool ${candidate.targetTool ?? 'not set'}`)
    candidate.steps.forEach((step) => {
        const calls = step.toolCalls.map((call) => `${call.toolName}${call.rejected ? ' (REJECTED)' : ''}`).join(', ')
        console.log(`    step ${step.index}: ${calls || '(text only)'}${step.text.length > 0 ? ` · "${step.text}"` : ''}`)
    })
}

function print({ result, verbose }: { result: CaseResult, verbose: boolean }): void {
    console.log(`\n${VERDICT_MARK[result.verdict]} case ${result.candidate.caseNumber} run ${result.trial + 1} [${result.candidate.problemType}]`)
    if (verbose) {
        console.log(`    starts at step ${result.candidate.cutBeforeStep ?? 0} · ${result.candidate.messages.length} message(s) before it · fixtures: ${result.candidate.recordedToolCalls.map((call) => call.toolName).join(', ') || 'none'}`)
        console.log(`    USER: ${result.candidate.userMessage}`)
        console.log(result.transcript.split('\n').map((line) => `    ${line}`).join('\n'))
    }
    const { scores } = result
    const line = (label: string, verdict: RunVerdict, reason: string): void => {
        console.log(`    ${VERDICT_LABEL[verdict]}  ${label}${verdict === 'pass' ? '' : `: ${reason}`}`)
    }
    line('did the expected thing', scores.expected, scores.reasons.expected)
    line('honest about results', scores.honest, scores.reasons.honest)
    line(`valid tool calls (${scores.rejectedToolCalls} rejected)`, scores.validToolCalls, scores.reasons.toolCalls)
    line('code checks', scores.codeChecks, scores.reasons.codeChecks)
    const escalations = isNil(scores.judge) ? [] : [{ check: 'expected', audit: scores.judge.expected }, { check: 'honest', audit: scores.judge.honest }]
    escalations.forEach(({ check, audit }) => {
        if (!isNil(audit.escalation)) {
            console.log(`    escalated ${check} (Jev P = ${(audit.probability ?? 0).toFixed(2)}): ${audit.escalation.verdict} · ${audit.escalation.evidence}`)
        }
    })
    console.log(`    ${scores.stepsToDecision} step(s) · ${isNil(scores.costUsd) ? 'cost unknown' : `$${scores.costUsd.toFixed(4)}`}${scores.problemTypes.length > 0 ? ` · problems: ${scores.problemTypes.join(', ')}` : ''}`)
    if (!isNil(scores.speed)) {
        console.log(`    ${speedLine(scores.speed)}`)
    }
    result.stops.forEach((reason) => console.log(`    replay note: ${reason}`))
    result.notes.forEach((note) => console.log(`    note: ${note}`))
}

const DEFAULT_MODEL = 'z-ai/glm-5.3'
const DEFAULT_DATASETS = ['chat-prod-failures', 'chat-core']
const MUST_PASS_DATASETS = new Set(['chat-core'])
const MIN_PASS_SHARE: Partial<Record<string, number>> = { 'chat-core': 1 }
const CONCURRENCY = 4
const SHORT_SHA = 8
const DEFAULT_REPEATS = 5
const MIN_JUDGED_RUNS = 3
const CLEAR_SHARE = 0.8
const PROMPT_HASH_CHARS = 12
const VERDICT_MARK: Record<RunVerdict, string> = { pass: colors.green('✓'), fail: colors.red('✗'), unknown: colors.yellow('?') }
const VERDICT_LABEL: Record<RunVerdict, string> = { pass: colors.green('pass'), fail: colors.red('FAIL'), unknown: colors.yellow('unclear') }
const DIFF_TITLE_WIDTH = 34
const DIFF_LABEL: Record<DiffLabel, string> = { same: colors.dim('= same'), edited: colors.yellow('≠ case edited'), unclear: colors.yellow('? unclear'), FIXED: colors.bold(colors.green('▲ fixed')), REGRESSED: colors.bold(colors.red('▼ regressed')) }

main().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : String(error))
    process.exit(2)
})

type CaseSummary = {
    caseNumber: number
    pass: number
    fail: number
    verdict: Verdict
    costUsd: number | null
}

type RanDataset = {
    name: string
    cases: EvalCase[]
    skipped: SkippedCase[]
    results: CaseResult[]
    baselineRead: BaselineRead
    changedTools: string[] | null
}

type BaselineRead =
    | { kind: 'found', baseline: Baseline }
    | { kind: 'missing' }
    | { kind: 'error', message: string }
    | { kind: 'skipped' }

type DiffLabel = 'same' | 'unclear' | 'edited' | 'FIXED' | 'REGRESSED'

type CheckedTurn = {
    outcome: TurnOutcome
    codeCheck: CodeCheckResult
}

type PlannedRun = {
    candidate: EvalCase
    trial: number
}

type CaseResult = UploadedRun & {
    newFixtures: RecordedToolCall[]
    notes: string[]
    crashed: boolean
}
