import {
    FlowActionType,
    flowStructureUtil,
    FlowTriggerType,
    FlowVersionState,
} from '@activepieces/shared'
import type { FlowAction, FlowTrigger, FlowVersion } from '@activepieces/shared'
import { describe, expect, it } from 'vitest'
import { migrateV28LinkedinPieceVersion } from '../../../../../src/app/flows/flow-version/migrations/migrate-v28-linkedin-piece-version'

function makeActionStep({ name, pieceName, pieceVersion, nextAction }: { name: string, pieceName: string, pieceVersion: string, nextAction?: FlowAction }): FlowAction {
    return {
        name,
        valid: true,
        displayName: name,
        lastUpdatedDate: '2024-01-01T00:00:00Z',
        type: FlowActionType.PIECE,
        settings: {
            pieceName,
            pieceVersion,
            actionName: 'create_company_update',
            input: { company: '12345', text: 'hello' },
            propertySettings: {},
        },
        nextAction,
    }
}

function makeTrigger({ pieceName, pieceVersion, nextAction }: { pieceName: string, pieceVersion: string, nextAction?: FlowAction }): FlowTrigger {
    return {
        name: 'trigger',
        valid: true,
        displayName: 'Trigger',
        lastUpdatedDate: '2024-01-01T00:00:00Z',
        type: FlowTriggerType.PIECE,
        settings: {
            pieceName,
            pieceVersion,
            triggerName: 'some_trigger',
            input: {},
            propertySettings: {},
        },
        nextAction,
    }
}

function makeFlowVersion({ trigger }: { trigger?: { pieceName: string, pieceVersion: string } } = {}): FlowVersion {
    const steps = [
        { name: 'linkedin_0_1_0', pieceName: LINKEDIN_PIECE_NAME, pieceVersion: '0.1.0' },
        { name: 'linkedin_0_1_20', pieceName: LINKEDIN_PIECE_NAME, pieceVersion: '0.1.20' },
        { name: 'linkedin_0_2_6', pieceName: LINKEDIN_PIECE_NAME, pieceVersion: '0.2.6' },
        { name: 'linkedin_0_2_9', pieceName: LINKEDIN_PIECE_NAME, pieceVersion: '0.2.9' },
        { name: 'linkedin_0_3_0', pieceName: LINKEDIN_PIECE_NAME, pieceVersion: '0.3.0' },
        { name: 'linkedin_0_4_0', pieceName: LINKEDIN_PIECE_NAME, pieceVersion: '0.4.0' },
        { name: 'linkedin_0_5_1', pieceName: LINKEDIN_PIECE_NAME, pieceVersion: '0.5.1' },
        { name: 'linkedin_0_6_3', pieceName: LINKEDIN_PIECE_NAME, pieceVersion: '0.6.3' },
        { name: 'linkedin_0_6_6', pieceName: LINKEDIN_PIECE_NAME, pieceVersion: '0.6.6' },
        { name: 'linkedin_0_0_2', pieceName: LINKEDIN_PIECE_NAME, pieceVersion: '0.0.2' },
        { name: 'linkedin_fixed', pieceName: LINKEDIN_PIECE_NAME, pieceVersion: '0.6.7' },
        { name: 'other_piece', pieceName: '@activepieces/piece-slack', pieceVersion: '0.6.3' },
    ]
    const chain = steps.reduceRight<FlowAction | undefined>((nextAction, step) => makeActionStep({ ...step, nextAction }), undefined)
    return {
        id: 'fv-1',
        created: '2024-01-01T00:00:00Z',
        updated: '2024-01-01T00:00:00Z',
        flowId: 'flow-1',
        displayName: 'Test Flow',
        trigger: makeTrigger({ ...(trigger ?? { pieceName: '@activepieces/piece-webhook', pieceVersion: '0.2.0' }), nextAction: chain }),
        updatedBy: null,
        valid: true,
        schemaVersion: '28',
        agentIds: [],
        state: FlowVersionState.LOCKED,
        connectionIds: [],
        backupFiles: null,
        notes: [],
    }
}

function findStep({ flowVersion, name }: { flowVersion: FlowVersion, name: string }): FlowAction | FlowTrigger | undefined {
    const step = flowStructureUtil.getAllSteps(flowVersion.trigger).find((s) => s.name === name)
    if (step?.type !== FlowActionType.PIECE && step?.type !== FlowTriggerType.PIECE) {
        return undefined
    }
    return step
}

describe('migrateV28LinkedinPieceVersion', () => {
    it.each([
        ['linkedin_0_1_0'],
        ['linkedin_0_1_20'],
        ['linkedin_0_2_6'],
        ['linkedin_0_2_9'],
        ['linkedin_0_3_0'],
        ['linkedin_0_4_0'],
        ['linkedin_0_5_1'],
        ['linkedin_0_6_3'],
        ['linkedin_0_6_6'],
    ])('moves a LinkedIn step pinned to a build with a missing or sunset LinkedIn-Version to 0.6.7 (%s)', async (stepName) => {
        const result = await migrateV28LinkedinPieceVersion.migrate(makeFlowVersion())
        expect(findStep({ flowVersion: result, name: stepName })?.settings.pieceVersion).toBe('0.6.7')
    })

    it('keeps the step input untouched when it moves the version', async () => {
        const result = await migrateV28LinkedinPieceVersion.migrate(makeFlowVersion())
        expect(findStep({ flowVersion: result, name: 'linkedin_0_6_3' })?.settings.input).toEqual({ company: '12345', text: 'hello' })
    })

    it('moves a LinkedIn trigger pinned to a broken build to 0.6.7', async () => {
        const result = await migrateV28LinkedinPieceVersion.migrate(makeFlowVersion({ trigger: { pieceName: LINKEDIN_PIECE_NAME, pieceVersion: '0.6.2' } }))
        expect(findStep({ flowVersion: result, name: 'trigger' })?.settings.pieceVersion).toBe('0.6.7')
    })

    it.each([
        ['linkedin_0_0_2', '0.0.2'],
        ['linkedin_fixed', '0.6.7'],
    ])('leaves LinkedIn steps outside the migrated range untouched (%s)', async (stepName, version) => {
        const result = await migrateV28LinkedinPieceVersion.migrate(makeFlowVersion())
        expect(findStep({ flowVersion: result, name: stepName })?.settings.pieceVersion).toBe(version)
    })

    it('leaves other pieces on the same version untouched', async () => {
        const result = await migrateV28LinkedinPieceVersion.migrate(makeFlowVersion())
        expect(findStep({ flowVersion: result, name: 'other_piece' })?.settings.pieceVersion).toBe('0.6.3')
    })

    it('bumps the schema version to 29', async () => {
        const result = await migrateV28LinkedinPieceVersion.migrate(makeFlowVersion())
        expect(result.schemaVersion).toBe('29')
    })
})

const LINKEDIN_PIECE_NAME = '@activepieces/piece-linkedin'
