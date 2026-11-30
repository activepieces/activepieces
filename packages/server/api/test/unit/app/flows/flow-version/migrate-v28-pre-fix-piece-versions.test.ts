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

function makeActionStep({ name, pieceName, pieceVersion, actionName, nextAction }: MakeActionStepParams): FlowAction {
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
            input: {},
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
        { name: 'drive_search', pieceName: GOOGLE_DRIVE, pieceVersion: '0.7.9', actionName: 'search_gdrive_files' },
        { name: 'jira_attachment', pieceName: JIRA_CLOUD, pieceVersion: '0.3.7', actionName: 'add_issue_attachment' },
        { name: 'jira_create_issue', pieceName: JIRA_CLOUD, pieceVersion: '0.3.7', actionName: 'create_issue' },
        { name: 'groq_ask', pieceName: GROQ, pieceVersion: '0.2.6', actionName: 'ask-ai' },
        { name: 'groq_transcribe', pieceName: GROQ, pieceVersion: '0.2.6', actionName: 'transcribe-audio' },
        { name: 'groq_custom_call', pieceName: GROQ, pieceVersion: '0.2.6', actionName: 'custom_api_call' },
        { name: 'zoo_convert', pieceName: ZOO, pieceVersion: '0.1.5', actionName: 'convert_cad_file' },
        { name: 'zoo_density', pieceName: ZOO, pieceVersion: '0.1.5', actionName: 'get_density' },
        { name: 'telegram_audio', pieceName: TELEGRAM_BOT, pieceVersion: '0.6.3', actionName: 'send_audio' },
        { name: 'telegram_approval', pieceName: TELEGRAM_BOT, pieceVersion: '0.6.3', actionName: 'request_approval_message' },
        { name: 'drive_before_broken', pieceName: GOOGLE_DRIVE, pieceVersion: '0.7.8', actionName: 'upload_gdrive_file' },
        { name: 'drive_latest', pieceName: GOOGLE_DRIVE, pieceVersion: '0.14.2', actionName: 'upload_gdrive_file' },
        { name: 'other_piece', pieceName: '@activepieces/piece-slack', pieceVersion: '0.7.9', actionName: 'upload_gdrive_file' },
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

describe('migrateV28PreFixPieceVersions', () => {
    it.each([
        ['drive_upload', '0.7.10'],
        ['jira_attachment', '0.3.8'],
        ['groq_ask', '0.5.2'],
        ['groq_transcribe', '0.5.2'],
        ['zoo_convert', '0.1.8'],
        ['telegram_audio', '0.6.7'],
    ])('moves a broken action on a pre-fix register target to the fixed version (%s)', async (stepName, version) => {
        const result = await migrateV28PreFixPieceVersions.migrate(makeFlowVersion({ triggerVersion: '0.5.3' }))
        expect(findStepVersion({ flowVersion: result, name: stepName })).toBe(version)
    })

    it('moves a broken trigger on a pre-fix register target to the fixed version', async () => {
        const result = await migrateV28PreFixPieceVersions.migrate(makeFlowVersion({ triggerVersion: '0.3.3' }))
        expect(findStepVersion({ flowVersion: result, name: 'trigger' })).toBe('0.5.3')
    })

    it.each([
        ['drive_search', '0.7.9'],
        ['jira_create_issue', '0.3.7'],
        ['groq_custom_call', '0.2.6'],
        ['zoo_density', '0.1.5'],
        ['telegram_approval', '0.6.3'],
    ])('leaves the working actions of the same piece version untouched (%s)', async (stepName, version) => {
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

    it('never lets the v23 upgrade register move a broken action onto its pre-fix version', () => {
        const register: { pieces: Record<string, Record<string, { target: string, unsafeSteps?: string[] }>> } = JSON.parse(readFileSync(path.resolve('packages/server/api/src/assets/piece-upgrade-register.json'), 'utf-8'))
        const unprotected = Object.entries(PRE_FIX_PIECE_VERSIONS).flatMap(([pieceName, fix]) =>
            Object.entries(register.pieces[pieceName] ?? {})
                .filter(([, entry]) => entry.target === fix.from)
                .flatMap(([sourceVersion, entry]) => fix.actions
                    .filter((action) => !(ACTIONS_THE_REGISTER_STILL_UPGRADES[pieceName] ?? []).includes(action))
                    .filter((action) => !(entry.unsafeSteps ?? []).includes(action))
                    .map((action) => `${pieceName}@${sourceVersion} ${action}`)),
        )
        expect(unprotected).toEqual([])
    })
})

type MakeActionStepParams = {
    name: string
    pieceName: string
    pieceVersion: string
    actionName: string
    nextAction?: FlowAction
}

const GOOGLE_DRIVE = '@activepieces/piece-google-drive'
const JIRA_CLOUD = '@activepieces/piece-jira-cloud'
const GROQ = '@activepieces/piece-groq'
const ZOO = '@activepieces/piece-zoo'
const TELEGRAM_BOT = '@activepieces/piece-telegram-bot'
const JOTFORM = '@activepieces/piece-jotform'
const ACTIONS_THE_REGISTER_STILL_UPGRADES: Record<string, string[]> = {
    [GROQ]: ['ask-ai'],
}
