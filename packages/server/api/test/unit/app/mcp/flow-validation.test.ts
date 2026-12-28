import { BranchExecutionType, BranchOperator, FlowActionType, FlowTrigger, FlowTriggerType, RouterExecutionType } from '@activepieces/shared'
import { describe, expect, it } from 'vitest'
import { flowValidation } from '../../../../src/app/mcp/tools/flow-validation'

describe('flowValidation.validateFlow — formulas', () => {
    it('does not read a formula function as a missing step', () => {
        const result = flowValidation.validateFlow({ trigger: flowWithInput({ text: 'ap-formula-v1::{count({{trigger[\'output\'].rows}})}::ap-formula-v1' }) })

        expect(result.issues).toEqual([])
    })

    it('names a formula function written inside {{ }} and shows the right syntax', () => {
        const result = flowValidation.validateFlow({ trigger: flowWithInput({ text: 'Total: {{length(trigger[\'output\'].rows)}}' }) })

        expect(result.issues).toHaveLength(1)
        expect(result.issues[0].message).toContain('length()')
        expect(result.issues[0].message).toContain('ap-formula-v1::{length(')
    })

    it('accepts a JavaScript helper the engine runs inside {{ }}', () => {
        const result = flowValidation.validateFlow({ trigger: flowWithInput({ text: "{{ flattenNestedKeys(trigger['output'], ['users', 'name']) }}" }) })

        expect(result.issues).toEqual([])
    })

    it('names a camelCase formula function written inside {{ }}', () => {
        const result = flowValidation.validateFlow({ trigger: flowWithInput({ text: '{{formatDate(now(); "YYYY")}}' }) })

        expect(result.issues.map((issue) => issue.message)).toEqual([expect.stringContaining('formatDate()')])
    })

    it('still flags a reference to a step that does not exist', () => {
        const result = flowValidation.validateFlow({ trigger: flowWithInput({ text: '{{step_9[\'output\'].id}}' }) })

        expect(result.issues.map((issue) => issue.message)).toEqual([expect.stringContaining('does not exist')])
    })
})

describe('flowValidation.validateFlow — router branches', () => {
    it.each([
        { title: 'whose only group is empty', conditions: [[]], reason: 'has a condition group with no condition, so it would match every run' },
        { title: 'with an empty group next to a filled one', conditions: [[CONDITION], []], reason: 'has a condition group with no condition, so it would match every run' },
        { title: 'with no group at all', conditions: [], reason: 'has no condition, so it never matches' },
    ])('reports a condition branch $title', ({ conditions, reason }) => {
        const result = flowValidation.validateFlow({ trigger: flowWithRouter(conditions) })

        expect(result.issues.filter((issue) => issue.severity === 'error')).toEqual([expect.objectContaining({ stepName: 'step_1', message: expect.stringContaining(`branch "Urgent" ${reason}. Set its conditions with ap_update_branch.`) })])
    })

    it('accepts a branch with a condition next to the fallback branch', () => {
        const result = flowValidation.validateFlow({ trigger: flowWithRouter([[CONDITION]]) })

        expect(result.issues.filter((issue) => issue.severity === 'error')).toEqual([])
    })
})

function flowWithRouter(conditions: Array<Array<typeof CONDITION>>): FlowTrigger {
    return {
        ...flowWithInput({}),
        nextAction: {
            name: 'step_1',
            valid: true,
            displayName: 'Route',
            lastUpdatedDate: '2024-01-01T00:00:00Z',
            type: FlowActionType.ROUTER,
            settings: {
                executionType: RouterExecutionType.EXECUTE_FIRST_MATCH,
                branches: [
                    { branchName: 'Urgent', branchType: BranchExecutionType.CONDITION, conditions },
                    { branchName: 'Otherwise', branchType: BranchExecutionType.FALLBACK },
                ],
            },
            children: [null, null],
        },
    }
}

function flowWithInput(input: Record<string, unknown>): FlowTrigger {
    return {
        name: 'trigger',
        valid: true,
        displayName: 'Catch Webhook',
        lastUpdatedDate: '2024-01-01T00:00:00Z',
        type: FlowTriggerType.PIECE,
        settings: { pieceName: '@activepieces/piece-webhook', pieceVersion: '~0.1.0', triggerName: 'catch_webhook', input: {}, propertySettings: {} },
        nextAction: {
            name: 'step_1',
            valid: true,
            displayName: 'Send Email',
            lastUpdatedDate: '2024-01-01T00:00:00Z',
            type: FlowActionType.PIECE,
            settings: { pieceName: '@activepieces/piece-gmail', pieceVersion: '~0.1.0', actionName: 'send_email', input, propertySettings: {} },
        },
    }
}

const CONDITION: { operator: BranchOperator.BOOLEAN_IS_TRUE, firstValue: string } = { operator: BranchOperator.BOOLEAN_IS_TRUE, firstValue: '{{trigger[\'output\'].urgent}}' }
