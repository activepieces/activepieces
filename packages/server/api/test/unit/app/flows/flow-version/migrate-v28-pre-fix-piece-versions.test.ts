import { readFileSync } from 'node:fs'
import path from 'node:path'
import {
    FlowActionType,
    flowStructureUtil,
    FlowTriggerType,
    FlowVersionState,
} from '@activepieces/shared'
import type { FlowAction, FlowTrigger, FlowVersion } from '@activepieces/shared'
import semver from 'semver'
import { describe, expect, it } from 'vitest'
import { migrateV28PreFixPieceVersions, PRE_FIX_PIECE_VERSIONS } from '../../../../../src/app/flows/flow-version/migrations/migrate-v28-pre-fix-piece-versions'

function makeActionStep({ name, pieceName, pieceVersion, actionName, input = {}, nextAction }: MakeActionStepParams): FlowAction {
    return {
        name,
        valid: true,
        displayName: name,
        lastUpdatedDate: '2024-01-01T00:00:00Z',
        type: FlowActionType.PIECE,
        settings: {
            pieceName,
            pieceVersion,
            actionName,
            input,
            propertySettings: {},
        },
        nextAction,
    }
}

function makeTrigger({ pieceVersion, nextAction }: { pieceVersion: string, nextAction?: FlowAction }): FlowTrigger {
    return {
        name: 'trigger',
        valid: true,
        displayName: 'New Submission',
        lastUpdatedDate: '2024-01-01T00:00:00Z',
        type: FlowTriggerType.PIECE,
        settings: {
            pieceName: JOTFORM,
            pieceVersion,
            triggerName: 'new_submission',
            input: {},
            propertySettings: {},
        },
        nextAction,
    }
}

function makeFlowVersion({ triggerVersion }: { triggerVersion: string }): FlowVersion {
    const steps: Omit<MakeActionStepParams, 'nextAction'>[] = [
        { name: 'drive_upload', pieceName: GOOGLE_DRIVE, pieceVersion: '0.7.9', actionName: 'upload_gdrive_file' },
        { name: 'jira_attachment', pieceName: JIRA_CLOUD, pieceVersion: '0.3.7', actionName: 'add_issue_attachment' },
        { name: 'groq_ask', pieceName: GROQ, pieceVersion: '0.2.6', actionName: 'ask-ai' },
        { name: 'groq_post_with_body', pieceName: GROQ, pieceVersion: '0.2.6', actionName: 'custom_api_call', input: { method: 'POST', body: { data: { a: 1 } } } },
        { name: 'groq_get_with_body', pieceName: GROQ, pieceVersion: '0.2.6', actionName: 'custom_api_call', input: { method: 'GET', body: { data: { a: 1 } } } },
        { name: 'zoo_convert', pieceName: ZOO, pieceVersion: '0.1.5', actionName: 'convert_cad_file' },
        { name: 'zoo_density', pieceName: ZOO, pieceVersion: '0.1.5', actionName: 'get_density' },
        { name: 'telegram_message', pieceName: TELEGRAM_BOT, pieceVersion: '0.6.3', actionName: 'send_text_message' },
        { name: 'telegram_approval', pieceName: TELEGRAM_BOT, pieceVersion: '0.6.3', actionName: 'request_approval_message' },
        { name: 'drive_before_broken', pieceName: GOOGLE_DRIVE, pieceVersion: '0.7.8', actionName: 'upload_gdrive_file' },
        { name: 'drive_latest', pieceName: GOOGLE_DRIVE, pieceVersion: '0.14.2', actionName: 'upload_gdrive_file' },
        { name: 'other_piece', pieceName: '@activepieces/piece-slack', pieceVersion: '0.7.9', actionName: 'send_channel_message' },
    ]
    const chain = steps.reduceRight<FlowAction | undefined>((nextAction, step) => makeActionStep({ ...step, nextAction }), undefined)
    return {
        id: 'fv-1',
        created: '2024-01-01T00:00:00Z',
        updated: '2024-01-01T00:00:00Z',
        flowId: 'flow-1',
        displayName: 'Test Flow',
        trigger: makeTrigger({ pieceVersion: triggerVersion, nextAction: chain }),
        updatedBy: null,
        valid: true,
        schemaVersion: '28',
        agentIds: [],
        state: FlowVersionState.DRAFT,
        connectionIds: [],
        backupFiles: null,
        notes: [],
    }
}

function findStepVersion({ flowVersion, name }: { flowVersion: FlowVersion, name: string }): string | undefined {
    const step = flowStructureUtil.getAllSteps(flowVersion.trigger).find((s) => s.name === name)
    if (step?.type !== FlowActionType.PIECE && step?.type !== FlowTriggerType.PIECE) {
        return undefined
    }
    return step.settings.pieceVersion
}

function readRegister(): Record<string, Record<string, { target: string, unsafeSteps?: string[] }>> {
    const register: { pieces: Record<string, Record<string, { target: string, unsafeSteps?: string[] }>> } = JSON.parse(readFileSync(path.resolve('packages/server/api/src/assets/piece-upgrade-register.json'), 'utf-8'))
    return register.pieces
}

describe('migrateV28PreFixPieceVersions', () => {
    it.each([
        ['drive_upload', '0.7.10'],
        ['jira_attachment', '0.3.8'],
        ['groq_ask', '0.5.2'],
        ['groq_post_with_body', '0.5.2'],
        ['zoo_convert', '0.1.8'],
        ['telegram_message', '0.6.7'],
    ])('moves a step on a pre-fix register target to the fixed version (%s)', async (stepName, version) => {
        const result = await migrateV28PreFixPieceVersions.migrate(makeFlowVersion({ triggerVersion: '0.5.3' }))
        expect(findStepVersion({ flowVersion: result, name: stepName })).toBe(version)
    })

    it('moves a trigger on a pre-fix register target to the fixed version', async () => {
        const result = await migrateV28PreFixPieceVersions.migrate(makeFlowVersion({ triggerVersion: '0.3.3' }))
        expect(findStepVersion({ flowVersion: result, name: 'trigger' })).toBe('0.5.3')
    })

    it.each([
        ['zoo_density', '0.1.5'],
        ['telegram_approval', '0.6.3'],
        ['groq_get_with_body', '0.2.6'],
    ])('keeps a step whose props or GET body would change (%s)', async (stepName, version) => {
        const result = await migrateV28PreFixPieceVersions.migrate(makeFlowVersion({ triggerVersion: '0.5.3' }))
        expect(findStepVersion({ flowVersion: result, name: stepName })).toBe(version)
    })

    it.each([
        ['drive_before_broken', '0.7.8'],
        ['drive_latest', '0.14.2'],
        ['other_piece', '0.7.9'],
    ])('leaves other versions and other pieces untouched (%s)', async (stepName, version) => {
        const result = await migrateV28PreFixPieceVersions.migrate(makeFlowVersion({ triggerVersion: '0.5.3' }))
        expect(findStepVersion({ flowVersion: result, name: stepName })).toBe(version)
    })

    it('bumps the schema version to 29', async () => {
        const result = await migrateV28PreFixPieceVersions.migrate(makeFlowVersion({ triggerVersion: '0.5.3' }))
        expect(result.schemaVersion).toBe('29')
    })

    it('only moves pieces forward', () => {
        const backwards = Object.entries(PRE_FIX_PIECE_VERSIONS).filter(([, fix]) => !semver.gt(fix.to, fix.from))
        expect(backwards).toEqual([])
    })

    it('never lets the v23 upgrade register target a pre-fix version', () => {
        const register = readRegister()
        const preFixTargets = Object.entries(PRE_FIX_PIECE_VERSIONS).flatMap(([pieceName, fix]) =>
            Object.entries(register[pieceName] ?? {})
                .filter(([, entry]) => entry.target === fix.from)
                .map(([sourceVersion]) => `${pieceName}@${sourceVersion}`),
        )
        expect(preFixTargets).toEqual([])
    })

    it('keeps the same actions in the register that the migration keeps', () => {
        const register = readRegister()
        const missingUnsafeSteps = Object.entries(PRE_FIX_PIECE_VERSIONS).flatMap(([pieceName, fix]) =>
            Object.entries(register[pieceName] ?? {})
                .filter(([, entry]) => entry.target === fix.to && !(fix.keep ?? []).every((action) => (entry.unsafeSteps ?? []).includes(action)))
                .map(([sourceVersion]) => `${pieceName}@${sourceVersion}`),
        )
        expect(missingUnsafeSteps).toEqual([])
    })
})

type MakeActionStepParams = {
    name: string
    pieceName: string
    pieceVersion: string
    actionName: string
    input?: Record<string, unknown>
    nextAction?: FlowAction
}

const GOOGLE_DRIVE = '@activepieces/piece-google-drive'
const JIRA_CLOUD = '@activepieces/piece-jira-cloud'
const GROQ = '@activepieces/piece-groq'
const ZOO = '@activepieces/piece-zoo'
const TELEGRAM_BOT = '@activepieces/piece-telegram-bot'
const JOTFORM = '@activepieces/piece-jotform'
