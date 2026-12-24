import { BuildPlanEvent } from '@activepieces/shared'
import { asSchema, jsonSchema } from 'ai'
import { describe, expect, it, vi } from 'vitest'
import { agentWorkerTools } from '../../../../../../src/lib/execute/jobs/ee/agent/agent-worker-tools'
import { buildPlanSync } from '../../../../../../src/lib/execute/jobs/ee/agent/tools/session-tools'

const CALL = { toolCallId: 'call_1', messages: [], abortSignal: new AbortController().signal, context: undefined }
const PLAN: BuildPlanEvent = { buildId: 'b1', phase: 'building', flowName: 'Sales', tagline: 'No more copy-paste', iconName: 'mail', updatedAt: '2026-12-08T00:00:00.000Z', steps: [] }
const flowResult = (flowId: string, name: string, ok = true) => ({ structuredContent: { flowId, displayName: name, flowSteps: [{ displayName: 'Step', state: ok ? 'ok' : 'problem' }] } })
const built = (flowId: string, name: string) => {
    const flow = buildPlanSync.builtFlowOf({ result: flowResult(flowId, name) })
    if (flow === null) throw new Error('no flow')
    return flow
}
const shown = (plan: BuildPlanEvent | undefined) => (plan?.steps ?? []).map((step) => `${step.label}=${step.status}=${step.flowId ?? '-'}`)
const LEADS = { id: 'leads', label: 'Leads table', status: 'pending' as const }
const DIGEST = { id: 'digest', label: 'Morning digest', status: 'pending' as const, flowName: 'Morning digest flow' }
const DEALS = { id: 'deals', label: 'Deals to Slack', status: 'pending' as const, flowName: 'Post new deals to Slack' }

function session(rows: { id: string, label: string, status: 'pending', flowName?: string }[] = [DIGEST, DEALS]) {
    const plans: BuildPlanEvent[] = []
    const buildPlan = agentWorkerTools.createBuildPlanTools({ eventEmitter: { emitBuildPlan: (plan: BuildPlanEvent) => plans.push(plan) } as never, getProjectId: () => null })
    const setPlan = (input: Record<string, unknown>) => buildPlan.tools['ap_set_build_plan'].execute?.(input, CALL)
    const build = (flowId: string, name: string, planStepId?: string, ok = true) => buildPlan.onFlowToolResult({ toolName: 'ap_build_flow', input: planStepId === undefined ? {} : { planStepId }, result: flowResult(flowId, name, ok) })
    return { ...buildPlan, plans, setPlan, build, start: () => setPlan({ phase: 'building', flowName: 'Sales', tagline: 't', iconName: 'mail', steps: rows }), last: () => plans.at(-1) }
}

describe('build card rows link to flows by plan step id', () => {
    it('links a renamed flow to its row by the plan step id, with no note to the model', async () => {
        const s = session()
        await s.start()
        expect(s.build('fDigest', 'Morning digest flow', 'digest')).toBeUndefined()
        expect(s.build('fDeals', 'Post new HubSpot deals to Slack', 'deals')).toBeUndefined()
        await s.setPlan({ phase: 'done' })

        expect(shown(s.last())).toEqual(['Morning digest flow=done=fDigest', 'Post new HubSpot deals to Slack=done=fDeals'])
    })

    it('drops a planned row with no flow on a successful build, and shows the unlinked flow as its own row (g2u3 A)', () => {
        const next = buildPlanSync.withBuiltRows({ plan: { ...PLAN, phase: 'done' }, builtFlows: [built('fDigest', 'Morning digest flow'), built('fDeals', 'Post new HubSpot deals to Slack')], plannedRows: [DIGEST, DEALS] })

        expect(shown(next)).toEqual(['Morning digest flow=done=fDigest', 'Post new HubSpot deals to Slack=done=fDeals'])
    })

    it('keeps every row when only some are linked, and never fails an unbuilt row on success', async () => {
        const s = session([LEADS, DIGEST, DEALS])
        await s.start()
        s.build('fDigest', 'Digest', 'digest')
        expect(shown(s.last())).toEqual(['Leads table=pending=-', 'Digest=done=fDigest', 'Deals to Slack=pending=-'])

        await s.setPlan({ phase: 'done' })
        expect(shown(s.last())).toEqual(['Leads table=done=-', 'Digest=done=fDigest'])
    })

    it('updates only the rows sent, so a later call never wipes the others (g2u3 B)', async () => {
        const s = session([LEADS, DIGEST, DEALS])
        await s.start()
        s.build('fDigest', 'Morning digest flow', 'digest')
        await s.setPlan({ steps: [{ id: 'deals', label: 'Deals to Slack', status: 'in_progress', flowName: 'Post new deals to Slack' }] })

        expect(shown(s.last())).toEqual(['Leads table=pending=-', 'Morning digest flow=done=fDigest', 'Deals to Slack=in_progress=-'])
    })

    it('moves the row to a rebuild under the same name and drops the replaced flow (g2u3 C)', async () => {
        const s = session()
        await s.start()
        expect(s.build('fDigest', 'Morning digest flow', 'digest', false)).toBeUndefined()
        expect(s.build('fDigest2', 'Morning digest flow', 'digest')).toBeUndefined()

        expect(shown(s.last())).toEqual(['Morning digest flow=done=fDigest2', 'Deals to Slack=pending=-'])
    })

    it('gives the newest flow the row when an unlinked rebuild has the exact planned name', () => {
        const next = buildPlanSync.withBuiltRows({ plan: PLAN, builtFlows: [built('fOld', 'Morning digest flow'), built('fNew', 'Morning digest flow')], plannedRows: [DIGEST] })

        expect(shown(next)).toEqual(['Morning digest flow=done=fNew', 'Morning digest flow=done=fOld'])
    })

    it('keeps an unbuilt row pending with its flow name when the build fails, so the card can say Not built', async () => {
        const s = session()
        await s.start()
        s.build('fDigest', 'Morning digest flow', 'digest')
        await s.setPlan({ phase: 'failed', steps: [{ ...DEALS, status: 'done' }] })

        expect(shown(s.last())).toEqual(['Morning digest flow=done=fDigest', 'Deals to Slack=pending=-'])
        expect(s.last()?.steps[1]).toMatchObject({ flowName: 'Post new deals to Slack' })
    })

    it('links by the exact name only for a flow built without a plan step id', () => {
        const rows = [DIGEST, { ...DEALS, flowName: 'Deals to Slack' }]
        const next = buildPlanSync.withBuiltRows({ plan: PLAN, builtFlows: [built('fDigest', 'Morning digest flow'), built('fDeals', 'deals to slack')], plannedRows: rows })

        expect(shown(next)).toEqual(['Morning digest flow=done=fDigest', 'Deals to Slack=pending=-', 'deals to slack=done=fDeals'])
    })

    it('does not name-match a flow the model said has no row', async () => {
        const s = session()
        await s.start()
        s.build('fHelper', 'Morning digest flow', 'none')

        expect(shown(s.last())).toEqual(['Morning digest=pending=-', 'Deals to Slack=pending=-', 'Morning digest flow=done=fHelper'])
    })

    it('shows two rows naming the same flow as two rows', () => {
        const rows = [DIGEST, { ...DEALS, flowName: DIGEST.flowName }]
        const next = buildPlanSync.withBuiltRows({ plan: PLAN, builtFlows: [built('fDigest', 'Morning digest flow')], plannedRows: rows })

        expect(next.steps).toHaveLength(2)
    })
})

describe('flow-creating tools take a plan step id', () => {
    const toolSet = () => {
        const execute = vi.fn(async () => flowResult('f1', 'Morning digest flow'))
        return { execute, mcpTools: { ap_build_flow: { inputSchema: jsonSchema({ type: 'object', properties: { flowName: { type: 'string' } } }), execute }, ap_create_flow: { inputSchema: jsonSchema({ type: 'object', properties: {} }), execute }, ap_list_flows: { execute } } }
    }
    const text = (value: unknown) => (value as { content: { text: string }[] }).content[0].text

    it('adds planStepId to the build and create tools only', async () => {
        const s = session()
        const { mcpTools } = toolSet()
        const wrapped = s.withPlanStepIds(mcpTools) as Record<string, { inputSchema?: unknown }>
        const properties = async (name: string) => Object.keys(((await asSchema(wrapped[name].inputSchema as never).jsonSchema) as { properties: object }).properties)

        expect(await properties('ap_build_flow')).toEqual(['flowName', 'planStepId'])
        expect(await properties('ap_create_flow')).toEqual(['planStepId'])
        expect(wrapped['ap_list_flows']).toBe(mcpTools.ap_list_flows)
    })

    it('refuses to build without a plan step id while the card has flow rows, naming the ids', async () => {
        const s = session()
        await s.start()
        const { execute, mcpTools } = toolSet()
        const wrapped = s.withPlanStepIds(mcpTools) as Record<string, { execute: (args: unknown, options?: unknown) => Promise<unknown> }>

        const refused = await wrapped['ap_build_flow'].execute({ flowName: 'x' }, CALL)
        expect(refused).toMatchObject({ isError: true })
        expect(text(refused)).toContain('"digest", "deals"')
        expect(await wrapped['ap_build_flow'].execute({ flowName: 'x', planStepId: 'dea1s' }, CALL)).toMatchObject({ isError: true })
        expect(execute).not.toHaveBeenCalled()

        await wrapped['ap_build_flow'].execute({ flowName: 'x', planStepId: 'deals' }, CALL)
        await wrapped['ap_create_flow'].execute({ flowName: 'y', planStepId: 'none' }, CALL)
        expect(execute).toHaveBeenCalledTimes(2)
    })

    it('does not ask for a plan step id when there is no card or the card is one flow', async () => {
        const noCard = session()
        const single = session([{ id: 'trigger', label: 'New email', status: 'pending' }])
        await single.start()
        for (const s of [noCard, single]) {
            const { execute, mcpTools } = toolSet()
            const wrapped = s.withPlanStepIds(mcpTools) as Record<string, { execute: (args: unknown, options?: unknown) => Promise<unknown> }>
            await wrapped['ap_build_flow'].execute({ flowName: 'x' }, CALL)
            expect(execute).toHaveBeenCalledTimes(1)
        }
    })

    it('links a flow made with ap_create_flow once its steps are built', async () => {
        const s = session()
        await s.start()
        s.onFlowToolResult({ toolName: 'ap_create_flow', input: { planStepId: 'deals' }, result: { structuredContent: { flowId: 'fDeals' } } })
        s.onFlowToolResult({ toolName: 'ap_add_step', input: {}, result: flowResult('fDeals', 'HubSpot deals') })

        expect(shown(s.last())).toEqual(['Morning digest=pending=-', 'HubSpot deals=done=fDeals'])
    })
})
