import { afterEach, describe, expect, it, vi } from 'vitest'
import { CodeAction, FlowAction, FlowActionType, FlowOperationType, flowOperations, flowStructureUtil, FlowTriggerType, FlowVersion, FlowVersionState, LoopOnItemsAction } from '../../src'

describe('operations on a large flow', () => {
    afterEach(() => {
        vi.restoreAllMocks()
    })

    it('imports a flow without re-serializing the whole flow for every step', () => {
        const source = flowWith(codeChain({ prefix: 'step', count: STEP_COUNT }))
        const sourceBytes = JSON.stringify(source).length
        const stringify = vi.spyOn(JSON, 'stringify')

        const imported = flowOperations.apply(flowWith(undefined), {
            type: FlowOperationType.IMPORT_FLOW,
            request: { displayName: 'Imported', trigger: source.trigger, schemaVersion: null, notes: [] },
        })

        const serializedBytes = stringify.mock.results.reduce((total, result) => total + String(result.value ?? '').length, 0)
        expect(serializedBytes).toBeLessThan(sourceBytes * 3)
        expect(stepNames(imported)).toEqual(stepNames(source))
    })

    it('imports nested steps in the same order and leaves the inputs untouched', () => {
        const loop: LoopOnItemsAction = {
            name: 'loop',
            type: FlowActionType.LOOP_ON_ITEMS,
            valid: true,
            displayName: 'loop',
            lastUpdatedDate: DATE,
            settings: { items: '' },
            firstLoopAction: codeChain({ prefix: 'inner', count: 3 }),
            nextAction: codeChain({ prefix: 'after', count: 2 }),
        }
        const source = flowWith(loop)
        const target = flowWith(codeChain({ prefix: 'old', count: 2 }))
        const sourceBefore = JSON.stringify(source)
        const targetBefore = JSON.stringify(target)

        const imported = flowOperations.apply(target, {
            type: FlowOperationType.IMPORT_FLOW,
            request: { displayName: 'Imported', trigger: source.trigger, schemaVersion: null, notes: [] },
        })

        expect(stepNames(imported)).toEqual(['trigger', 'loop', 'inner_1', 'inner_2', 'inner_3', 'after_1', 'after_2'])
        expect(JSON.stringify(source)).toBe(sourceBefore)
        expect(JSON.stringify(target)).toBe(targetBefore)
    })

    it('moves and duplicates steps without changing the input version', () => {
        const original = flowWith(codeChain({ prefix: 'step', count: 3 }))
        const before = JSON.stringify(original)

        const moved = flowOperations.apply(original, {
            type: FlowOperationType.MOVE_ACTION,
            request: { name: 'step_3', newParentStep: 'trigger' },
        })
        const duplicated = flowOperations.apply(moved, {
            type: FlowOperationType.DUPLICATE_ACTION,
            request: { stepName: 'step_1' },
        })

        expect(stepNames(moved)).toEqual(['trigger', 'step_3', 'step_1', 'step_2'])
        expect(stepNames(duplicated)).toEqual(['trigger', 'step_3', 'step_1', 'step_4', 'step_2'])
        expect(JSON.stringify(original)).toBe(before)
    })
})

function codeChain({ prefix, count }: { prefix: string, count: number }): FlowAction | undefined {
    return Array.from({ length: count }, (_, index) => count - index).reduce<FlowAction | undefined>((nextAction, position) => codeStep({ name: `${prefix}_${position}`, nextAction }), undefined)
}

function codeStep({ name, nextAction }: { name: string, nextAction?: FlowAction }): CodeAction {
    return {
        name,
        type: FlowActionType.CODE,
        valid: true,
        displayName: name,
        lastUpdatedDate: DATE,
        settings: {
            sourceCode: { code: CODE, packageJson: '{}' },
            input: {},
            errorHandlingOptions: {
                continueOnFailure: { value: false },
                retryOnFailure: { value: false },
            },
        },
        nextAction,
    }
}

function flowWith(head: FlowAction | undefined): FlowVersion {
    return {
        id: 'version',
        created: DATE,
        updated: DATE,
        flowId: 'flow',
        displayName: 'Flow',
        updatedBy: null,
        valid: false,
        schemaVersion: null,
        agentIds: [],
        state: FlowVersionState.DRAFT,
        connectionIds: [],
        backupFiles: null,
        notes: [],
        trigger: {
            name: 'trigger',
            type: FlowTriggerType.EMPTY,
            valid: true,
            displayName: 'Trigger',
            lastUpdatedDate: DATE,
            settings: {},
            nextAction: head,
        },
    }
}

function stepNames(flowVersion: FlowVersion): string[] {
    return flowStructureUtil.getAllSteps(flowVersion.trigger).map((step) => step.name)
}

const DATE = '2026-12-04T00:00:00.000Z'
const STEP_COUNT = 300
const CODE = 'x'.repeat(2000)
