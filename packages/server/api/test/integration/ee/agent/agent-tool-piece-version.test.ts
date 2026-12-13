import { apId, spreadIfDefined } from '@activepieces/core-utils'
import { PropertyType } from '@activepieces/pieces-framework'
import { FlowRunStatus, PackageType, PieceType } from '@activepieces/shared'
import { MockLanguageModelV3 } from 'ai/test'
import { FastifyInstance } from 'fastify'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import * as actionRunModule from '../../../../src/app/action-run/action-run.service'
import { pieceInputFiller } from '../../../../src/app/ee/agent/tools/piece-input-filler'
import { pieceToolRunner } from '../../../../src/app/ee/agent/tools/piece-tool-runner'
import { db } from '../../../helpers/db'
import { createMockPieceMetadata } from '../../../helpers/mocks'
import { createTestContext, TestContext } from '../../../helpers/test-context'
import { setupTestEnvironment, teardownTestEnvironment } from '../../../helpers/test-setup'

const CASES: { title: string, pieceVersion: string | undefined, filledOutput: Record<string, unknown>, expectedProperties: string[], expectedRunVersion: string }[] = [
    {
        title: 'a tool saved on 0.14.1 against 0.14.2, not the newer minor that renamed the field',
        pieceVersion: '0.14.1',
        filledOutput: { model: 'gpt-4o' },
        expectedProperties: ['model', 'temperature'],
        expectedRunVersion: '0.14.2',
    },
    {
        title: 'a tool saved with no version against the newest version',
        pieceVersion: undefined,
        filledOutput: { modelId: 'gpt-4o' },
        expectedProperties: ['modelId', 'temperature'],
        expectedRunVersion: '0.15.0',
    },
]

let app: FastifyInstance

beforeAll(async () => {
    app = await setupTestEnvironment()
    await Promise.all([
        seedVersion({ version: '0.14.1', modelProp: 'model', withTemperature: false }),
        seedVersion({ version: '0.14.2', modelProp: 'model', withTemperature: true }),
        seedVersion({ version: '0.15.0', modelProp: 'modelId', withTemperature: true }),
    ])
})

afterAll(async () => {
    await teardownTestEnvironment()
})

afterEach(() => {
    vi.restoreAllMocks()
})

describe('an agent piece tool runs on the newest patch of the version it was saved on', () => {
    it.each(CASES)('resolves $title', async ({ pieceVersion, filledOutput, expectedProperties }) => {
        const ctx = await context()
        const fillInput = captureFilledProperties(filledOutput)

        await pieceToolRunner.resolveInput({
            piece: { pieceName: PIECE_NAME, actionName: ACTION_NAME, ...spreadIfDefined('pieceVersion', pieceVersion) },
            instruction: 'ask the model',
            model: new MockLanguageModelV3(),
            projectId: ctx.project.id,
            platformId: ctx.platform.id,
            log: app.log,
        })

        expect(Object.keys(fillInput.mock.calls[0][0].action.properties)).toStrictEqual(expectedProperties)
    })

    it.each(CASES)('runs $title', async ({ pieceVersion, filledOutput, expectedRunVersion }) => {
        const ctx = await context()
        const run = stubActionRun()

        const { result } = await pieceToolRunner.runResolved({
            piece: { pieceName: PIECE_NAME, actionName: ACTION_NAME, ...spreadIfDefined('pieceVersion', pieceVersion) },
            resolvedInput: filledOutput,
            projectId: ctx.project.id,
            log: app.log,
        })

        expect(JSON.stringify(result.content)).not.toContain('nknown')
        expect(result.isError).not.toBe(true)
        expect(run).toHaveBeenCalledTimes(1)
        expect(run.mock.calls[0][0].step.settings).toMatchObject({ pieceVersion: expectedRunVersion, input: filledOutput })
    })
})

async function context(): Promise<TestContext> {
    return createTestContext(app, { plan: { agentsEnabled: true } })
}

async function seedVersion({ version, modelProp, withTemperature }: { version: string, modelProp: string, withTemperature: boolean }): Promise<void> {
    await db.save('piece_metadata', createMockPieceMetadata({
        name: PIECE_NAME,
        displayName: 'Version Probe',
        version,
        pieceType: PieceType.OFFICIAL,
        packageType: PackageType.REGISTRY,
        platformId: undefined,
        actions: {
            [ACTION_NAME]: {
                name: ACTION_NAME,
                displayName: 'Ask Model',
                description: 'Ask a model',
                requireAuth: false,
                props: {
                    [modelProp]: { type: PropertyType.SHORT_TEXT, displayName: 'Model', required: true },
                    ...(withTemperature ? { temperature: { type: PropertyType.NUMBER, displayName: 'Temperature', required: false } } : {}),
                },
            },
        },
    }))
}

function captureFilledProperties(output: Record<string, unknown>) {
    return vi.spyOn(pieceInputFiller, 'fillInput').mockResolvedValue(output)
}

function stubActionRun() {
    const realService = actionRunModule.actionRunService
    const run = vi.fn<ReturnType<typeof realService>['run']>().mockResolvedValue({
        id: apId(),
        status: FlowRunStatus.SUCCEEDED,
        output: { answer: 'ok' },
        logs: null,
        errorMessage: null,
        neverStarted: false,
    })
    vi.spyOn(actionRunModule, 'actionRunService').mockImplementation((log) => ({ ...realService(log), run }))
    return run
}

const PIECE_NAME = `@activepieces/piece-version-probe-${apId().toLowerCase()}`
const ACTION_NAME = 'ask_model'
