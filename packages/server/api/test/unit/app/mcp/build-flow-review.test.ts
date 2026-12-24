import { PropertyType } from '@activepieces/pieces-framework'
import { FlowActionType, FlowTrigger, FlowTriggerType, PropertyExecutionType } from '@activepieces/shared'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const { getOrThrow, executePropertyResolution } = vi.hoisted(() => ({ getOrThrow: vi.fn(), executePropertyResolution: vi.fn() }))

vi.mock('../../../../src/app/pieces/metadata/piece-metadata-service', () => ({
    pieceMetadataService: (): { getOrThrow: typeof getOrThrow } => ({ getOrThrow }),
}))

vi.mock('../../../../src/app/mcp/tools/mcp-utils', async (importOriginal) => {
    const actual = await importOriginal<typeof import('../../../../src/app/mcp/tools/mcp-utils')>()
    return { mcpUtils: { ...actual.mcpUtils, executePropertyResolution } }
})

import { system } from '../../../../src/app/helper/system/system'
import { buildFlowReview, FlowProblem, FlowStepState } from '../../../../src/app/mcp/tools/build-flow-review'

const log = system.globalLogger()

const COLUMNS = {
    A: { type: PropertyType.SHORT_TEXT, displayName: 'Email', required: false },
    B: { type: PropertyType.SHORT_TEXT, displayName: 'Name', required: false },
}

function resolve(values: Record<string, unknown>): ReturnType<typeof buildFlowReview.resolveDropdownLabels> {
    return buildFlowReview.resolveDropdownLabels({
        pieceName: '@activepieces/piece-google-sheets',
        pieceVersion: '1.0.0',
        componentName: 'insert_row',
        componentType: 'action',
        stepName: 'step_1',
        input: { values },
        projectId: 'project-1',
        platformId: 'platform-1',
        log,
    })
}

describe('buildFlowReview.resolveDropdownLabels on a dynamic field', () => {
    beforeEach(() => {
        executePropertyResolution.mockClear()
        getOrThrow.mockResolvedValue({ actions: { insert_row: { props: { values: { type: PropertyType.DYNAMIC, displayName: 'Values', required: true } } } }, triggers: {} })
        executePropertyResolution.mockResolvedValue({ status: 'dynamic', props: COLUMNS })
    })

    it('maps keys written as column names to their real keys', async () => {
        const result = await resolve({ email: '{{trigger.email}}', Name: 'Ada' })

        expect(result.input).toEqual({ values: { A: '{{trigger.email}}', B: 'Ada' } })
        expect(result.resolved).toEqual(['step_1.values: key "email" → "A"', 'step_1.values: key "Name" → "B"'])
        expect(result.problems).toEqual([])
        expect(result.propertySettings).toEqual({ values: { type: PropertyExecutionType.MANUAL, schema: COLUMNS } })
        expect(executePropertyResolution).toHaveBeenCalledTimes(1)
    })

    it('keeps real keys and reports a key that matches no field', async () => {
        const result = await resolve({ A: 'x', Phone: '123' })

        expect(result.input).toEqual({ values: { A: 'x', Phone: '123' } })
        expect(result.resolved).toEqual([])
        expect(result.problems).toEqual([{ step: 'step_1', field: 'values', message: 'unknown key "Phone", valid keys: A (Email), B (Name)' }])
    })

    it('reports two keys that map to the same field', async () => {
        const result = await resolve({ Email: 'first', A: 'second' })

        expect(result.problems).toEqual([{ step: 'step_1', field: 'values', message: 'several keys map to the same field "A"; pick one value' }])
    })

    it('leaves the value untouched when the schema cannot be resolved', async () => {
        executePropertyResolution.mockResolvedValue({ status: 'failed', message: 'no auth' })

        const result = await resolve({ Email: 'x' })

        expect(result.input).toEqual({ values: { Email: 'x' } })
        expect(result.problems).toEqual([])
    })
})

describe('buildFlowReview.findProblems', () => {
    beforeEach(mockPieces)

    it.each([
        { title: 'whose action is not on the piece', actionName: 'does_not_exist', message: 'invalid configuration: action not found on this piece' },
        { title: 'with no action selected', actionName: undefined, message: 'invalid configuration: no action selected' },
    ])('reports an invalid piece step $title', async ({ actionName, message }) => {
        const problems = await buildFlowReview.findProblems({ trigger: flowWithAction({ actionName, valid: false }), invalidReasons: new Map(), labelProblems: [], platformId: 'platform', log })

        expect(problems).toEqual([{ step: 'step_1', message }])
    })

    it('reports a plain invalid configuration when the piece metadata cannot be loaded', async () => {
        const problems = await buildFlowReview.findProblems({ trigger: flowWithAction({ actionName: 'send_email', valid: false, pieceName: MISSING_PIECE }), invalidReasons: new Map(), labelProblems: [], platformId: 'platform', log })

        expect(problems).toEqual([{ step: 'step_1', message: 'invalid configuration' }])
    })

    it('reports nothing for a valid piece step', async () => {
        const problems = await buildFlowReview.findProblems({ trigger: flowWithAction({ actionName: 'send_email', valid: true }), invalidReasons: new Map(), labelProblems: [], platformId: 'platform', log })

        expect(problems).toEqual([])
    })
})

describe('buildFlowReview.flowStepStates', () => {
    const trigger = flowWithAction({ actionName: 'send_email', valid: false })
    const problemRow = async (problems: FlowProblem[]): Promise<FlowStepState | undefined> => {
        const setupTexts = await buildFlowReview.stepSetupTexts({ trigger, problems, platformId: 'platform', log })
        return buildFlowReview.flowStepStates({ trigger, problems, setupTexts }).find((step) => step.state === 'problem')
    }

    beforeEach(mockPieces)

    it('asks for a connection by the piece name when the connection is missing', async () => {
        const row = await problemRow([buildFlowReview.reasonToProblem({ stepName: 'step_1', reason: 'connection is missing' })])

        expect(row?.problem).toBe('Choose a Gmail connection for this step')
    })

    it('asks to fill in the field by its display name when a required field is missing', async () => {
        const row = await problemRow([buildFlowReview.reasonToProblem({ stepName: 'step_1', reason: 'to is missing' })])

        expect(row?.problem).toBe('Fill in Recipient')
    })

    it('keeps the text within 80 characters when the display name is long', async () => {
        getOrThrow.mockResolvedValue({ displayName: 'Gmail', actions: { send_email: { props: { to: { type: PropertyType.SHORT_TEXT, displayName: 'R'.repeat(200), required: true } } } }, triggers: {} })
        const row = await problemRow([buildFlowReview.reasonToProblem({ stepName: 'step_1', reason: 'to is missing' })])

        expect(Array.from(row?.problem ?? '').length).toBeLessThanOrEqual(80)
    })

    it('leaves the text out when the field has no display name', async () => {
        const row = await problemRow([buildFlowReview.reasonToProblem({ stepName: 'step_1', reason: 'unknown_field is missing' })])

        expect(row).not.toHaveProperty('problem')
    })

    it.each([
        'Send email is invalid (use ap_update_step to fix).',
        'to has an invalid value',
        'required',
    ])('never shows the tool message "%s"', async (message) => {
        const row = await problemRow([{ step: 'step_1', field: 'to', message }])

        expect(row).toBeDefined()
        expect(row).not.toHaveProperty('problem')
    })

    it('adds no text to a step that is fine', async () => {
        const problems = [buildFlowReview.reasonToProblem({ stepName: 'other_step', reason: 'connection is missing' })]
        const setupTexts = await buildFlowReview.stepSetupTexts({ trigger, problems, platformId: 'platform', log })

        expect(buildFlowReview.flowStepStates({ trigger, problems, setupTexts }).every((step) => step.state === 'ok')).toBe(true)
    })
})

describe('buildFlowReview.resolveDropdownLabels', () => {
    beforeEach(mockPieces)

    it('takes a numeric option value given as a string', async () => {
        const resolution = await buildFlowReview.resolveDropdownLabels({ pieceName: '@activepieces/piece-schedule', pieceVersion: '~0.1.0', componentName: 'every_day', componentType: 'action', stepName: 'step_1', input: { hour_of_the_day: '13' }, projectId: 'project', platformId: 'platform', log })

        expect(resolution.problems).toEqual([])
        expect(resolution.input).toEqual({ hour_of_the_day: 13 })
    })
})

function mockPieces(): void {
    getOrThrow.mockImplementation(async ({ name }: { name: string }) => {
        if (name === MISSING_PIECE) {
            throw new Error('piece not found')
        }
        return { displayName: 'Gmail', actions: { send_email: { props: { to: { type: PropertyType.SHORT_TEXT, displayName: 'Recipient', required: true } } }, every_day: { props: { hour_of_the_day: { type: PropertyType.STATIC_DROPDOWN, displayName: 'Hour', required: true, options: { options: [{ label: '1 pm', value: 13 }, { label: '2 pm', value: 14 }] } } } } }, triggers: { catch_webhook: { props: {} } } }
    })
}

function flowWithAction({ actionName, valid, pieceName = '@activepieces/piece-gmail' }: { actionName: string | undefined, valid: boolean, pieceName?: string }): FlowTrigger {
    return {
        name: 'trigger',
        valid: true,
        displayName: 'Catch Webhook',
        lastUpdatedDate: '2024-01-01T00:00:00Z',
        type: FlowTriggerType.PIECE,
        settings: { pieceName: '@activepieces/piece-webhook', pieceVersion: '~0.1.0', triggerName: 'catch_webhook', input: {}, propertySettings: {} },
        nextAction: {
            name: 'step_1',
            valid,
            displayName: 'Send Email',
            lastUpdatedDate: '2024-01-01T00:00:00Z',
            type: FlowActionType.PIECE,
            settings: { pieceName, pieceVersion: '~0.1.0', actionName, input: {}, propertySettings: {} },
        },
    }
}

const MISSING_PIECE = '@activepieces/piece-missing'
